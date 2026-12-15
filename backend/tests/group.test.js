// tests/group.test.js

process.env.NODE_ENV = 'test';

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/user.model');
const Group = require('../models/group.model');
const Message = require('../models/message.model');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), { dbName: 'test' });
});

afterEach(async () => {
  await User.deleteMany();
  await Group.deleteMany();
  await Message.deleteMany();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongoServer.stop();
});

// Crée un créateur et un second utilisateur, puis renvoie leurs sessions
const createOwnerAndMember = async () => {
  const ownerRes = await request(app).post('/api/auth/signup').send({
    username: 'owner',
    email: 'owner@example.com',
    password: 'password123',
  });
  const ownerCookie = ownerRes.headers['set-cookie'];

  const memberRes = await request(app).post('/api/auth/signup').send({
    username: 'member',
    email: 'member@example.com',
    password: 'password123',
  });

  return {
    ownerCookie,
    memberCookie: memberRes.headers['set-cookie'],
    memberId: memberRes.body._id,
  };
};

describe('GET /api/groups — résumé optimisé', () => {
  it('renvoie le dernier message et le compteur non lu du groupe', async () => {
    const { ownerCookie, memberCookie, memberId } = await createOwnerAndMember();
    const ownerRes = await request(app).post('/api/auth/signup').send({
      username: 'owner2',
      email: 'owner2@example.com',
      password: 'password123',
    });
    const ownerId = ownerRes.body._id;
    const group = await Group.create({
      name: 'Groupe résumé',
      members: [ownerId, memberId],
      createdBy: ownerId,
    });
    await Message.create({ sender: ownerId, group: group._id, text: 'Dernier message' });
    await Message.create({ sender: ownerId, group: group._id, text: 'Message non lu', status: 'sent' });

    const response = await request(app).get('/api/groups').set('Cookie', memberCookie);

    expect(response.statusCode).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].lastMessage.text).toBe('Message non lu');
    expect(response.body[0].unreadCount).toBe(2);
  });
});

describe('POST /api/groups', () => {
  it('refuse une requête sans authentification', async () => {
    const res = await request(app)
      .post('/api/groups')
      .send({ name: 'Mon groupe', members: [] });

    expect(res.statusCode).toBe(401);
  });

  it('crée un groupe et laisse les invités en attente de leur acceptation', async () => {
    const { ownerCookie, memberId } = await createOwnerAndMember();

    const res = await request(app)
      .post('/api/groups')
      .set('Cookie', ownerCookie)
      .send({ name: 'Les développeurs', members: [memberId] });

    expect(res.statusCode).toBe(201);
    expect(res.body.name).toBe('Les développeurs');
    expect(res.body.members).toHaveLength(1);
    expect(res.body.pendingInvites).toContain(memberId);
  });

  it('crée un groupe sans membres à inviter', async () => {
    const { ownerCookie } = await createOwnerAndMember();

    const res = await request(app)
      .post('/api/groups')
      .set('Cookie', ownerCookie)
      .send({ name: 'Groupe privé' });

    expect(res.statusCode).toBe(201);
    expect(res.body.members).toHaveLength(1);
    expect(res.body.pendingInvites).toHaveLength(0);
  });

  describe('invitations aux groupes', () => {
    it('permet de consulter puis accepter une invitation', async () => {
      const { ownerCookie, memberCookie, memberId } = await createOwnerAndMember();
      const created = await request(app)
        .post('/api/groups')
        .set('Cookie', ownerCookie)
        .send({ name: 'Groupe invité', members: [memberId] });

      const pending = await request(app)
        .get('/api/groups/invites/pending')
        .set('Cookie', memberCookie);

      expect(pending.statusCode).toBe(200);
      expect(pending.body.invites).toEqual([
        expect.objectContaining({
          groupId: created.body._id,
          groupName: 'Groupe invité',
          memberCount: 1,
        }),
      ]);

      const accepted = await request(app)
        .put(`/api/groups/invites/${created.body._id}/respond`)
        .set('Cookie', memberCookie)
        .send({ accept: true });

      expect(accepted.statusCode).toBe(200);
      expect(accepted.body.group.members).toHaveLength(2);
      expect(accepted.body.group.pendingInvites).toHaveLength(0);

      const groups = await request(app)
        .get('/api/groups')
        .set('Cookie', memberCookie);
      expect(groups.body).toHaveLength(1);
    });

    it('retire une invitation refusée sans ajouter le membre', async () => {
      const { ownerCookie, memberCookie, memberId } = await createOwnerAndMember();
      const created = await request(app)
        .post('/api/groups')
        .set('Cookie', ownerCookie)
        .send({ name: 'Groupe refusé', members: [memberId] });

      const declined = await request(app)
        .put(`/api/groups/invites/${created.body._id}/respond`)
        .set('Cookie', memberCookie)
        .send({ accept: false });

      expect(declined.statusCode).toBe(200);
      expect(declined.body.group).toBeNull();

      const [pending, groups] = await Promise.all([
        request(app).get('/api/groups/invites/pending').set('Cookie', memberCookie),
        request(app).get('/api/groups').set('Cookie', memberCookie),
      ]);
      expect(pending.body.invites).toHaveLength(0);
      expect(groups.body).toHaveLength(0);
    });
  });

  it('refuse un nom de groupe vide', async () => {
    const { ownerCookie, memberId } = await createOwnerAndMember();

    const res = await request(app)
      .post('/api/groups')
      .set('Cookie', ownerCookie)
      .send({ name: '', members: [memberId] });

    expect(res.statusCode).toBe(400);
  });

  it('refuse un nom de groupe trop long (plus de 50 caractères)', async () => {
    const { ownerCookie, memberId } = await createOwnerAndMember();

    const res = await request(app)
      .post('/api/groups')
      .set('Cookie', ownerCookie)
      .send({ name: 'a'.repeat(51), members: [memberId] });

    expect(res.statusCode).toBe(400);
  });

  it('refuse un identifiant de membre invalide dans la liste', async () => {
    const { ownerCookie } = await createOwnerAndMember();

    const res = await request(app)
      .post('/api/groups')
      .set('Cookie', ownerCookie)
      .send({ name: 'Groupe test', members: ['pas-un-id-valide'] });

    expect(res.statusCode).toBe(400);
  });
});
