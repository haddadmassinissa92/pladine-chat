// tests/message.test.js

process.env.NODE_ENV = 'test';

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/user.model');
const Message = require('../models/message.model');
const Group = require('../models/group.model');
const MobilePushToken = require('../models/mobilePushToken.model');
const UserReport = require('../models/userReport.model');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), { dbName: 'test' });
});

afterEach(async () => {
  await User.deleteMany();
  await Message.deleteMany();
  await Group.deleteMany();
  await MobilePushToken.deleteMany();
  await UserReport.deleteMany();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongoServer.stop();
});

// Crée un expéditeur et un destinataire, et renvoie le cookie de session de
// l'expéditeur (déjà connecté via l'inscription) ainsi que l'id du destinataire,
// pour pouvoir tester les routes protégées comme un vrai utilisateur connecté
const createSenderAndReceiver = async () => {
  const senderRes = await request(app).post('/api/auth/signup').send({
    username: 'sender',
    email: 'sender@example.com',
    password: 'password123',
  });
  const senderCookie = senderRes.headers['set-cookie'];

  const receiverRes = await request(app).post('/api/auth/signup').send({
    username: 'receiver',
    email: 'receiver@example.com',
    password: 'password123',
  });

  return {
    senderCookie,
    senderId: senderRes.body._id,
    receiverId: receiverRes.body._id,
  };
};

describe('GET /api/users/push-vapid-public-key', () => {
  it('renvoie uniquement la clé publique VAPID aux utilisateurs authentifiés', async () => {
    const { senderCookie } = await createSenderAndReceiver();
    const originalPublicKey = process.env.VAPID_PUBLIC_KEY;
    const originalPrivateKey = process.env.VAPID_PRIVATE_KEY;
    process.env.VAPID_PUBLIC_KEY = 'test-public-vapid-key';
    process.env.VAPID_PRIVATE_KEY = 'test-private-vapid-key';

    try {
      const res = await request(app)
        .get('/api/users/push-vapid-public-key')
        .set('Cookie', senderCookie);

      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ publicKey: 'test-public-vapid-key' });
    } finally {
      if (originalPublicKey === undefined) delete process.env.VAPID_PUBLIC_KEY;
      else process.env.VAPID_PUBLIC_KEY = originalPublicKey;
      if (originalPrivateKey === undefined) delete process.env.VAPID_PRIVATE_KEY;
      else process.env.VAPID_PRIVATE_KEY = originalPrivateKey;
    }
  });

  it('signale une configuration serveur incomplète', async () => {
    const { senderCookie } = await createSenderAndReceiver();
    const originalPrivateKey = process.env.VAPID_PRIVATE_KEY;
    delete process.env.VAPID_PRIVATE_KEY;

    try {
      const res = await request(app)
        .get('/api/users/push-vapid-public-key')
        .set('Cookie', senderCookie);

      expect(res.statusCode).toBe(503);
      expect(res.body.message).toMatch(/pas configurées/);
    } finally {
      if (originalPrivateKey === undefined) delete process.env.VAPID_PRIVATE_KEY;
      else process.env.VAPID_PRIVATE_KEY = originalPrivateKey;
    }
  });
});

describe('POST /api/messages/send/:id', () => {
  it('refuse une requête sans authentification', async () => {
    const res = await request(app)
      .post('/api/messages/send/507f1f77bcf86cd799439011')
      .send({ text: 'Salut' });

    expect(res.statusCode).toBe(401);
  });

  describe('Actions sur les messages de groupe', () => {
    it('supprime un message de groupe sans erreur lorsque le destinataire privé est absent', async () => {
      const { senderCookie, senderId, receiverId } = await createSenderAndReceiver();
      const group = await Group.create({
        name: 'Groupe de test',
        members: [senderId, receiverId],
        createdBy: senderId,
      });
      const message = await Message.create({
        sender: senderId,
        group: group._id,
        text: 'Message à supprimer',
      });

      const res = await request(app)
        .delete(`/api/messages/${message._id}`)
        .set('Cookie', senderCookie);

      expect(res.statusCode).toBe(200);
      expect(await Message.findById(message._id)).toBeNull();
    });

    it('refuse une réaction d’un utilisateur extérieur au groupe', async () => {
      const { senderId, receiverId } = await createSenderAndReceiver();
      const outsiderRes = await request(app).post('/api/auth/signup').send({
        username: 'outsider',
        email: 'outsider@example.com',
        password: 'password123',
      });
      const outsiderCookie = outsiderRes.headers['set-cookie'];
      const group = await Group.create({
        name: 'Groupe privé',
        members: [senderId, receiverId],
        createdBy: senderId,
      });
      const message = await Message.create({
        sender: senderId,
        group: group._id,
        text: 'Message privé',
      });

      const res = await request(app)
        .put(`/api/messages/react/${message._id}`)
        .set('Cookie', outsiderCookie)
        .send({ emoji: '👍' });

      expect(res.statusCode).toBe(403);
    });

    it('permet aux membres d’épingler un message et refuse les utilisateurs extérieurs', async () => {
      const { senderCookie, senderId, receiverId } = await createSenderAndReceiver();
      const outsiderRes = await request(app).post('/api/auth/signup').send({
        username: 'outsider',
        email: 'outsider@example.com',
        password: 'password123',
      });
      const group = await Group.create({
        name: 'Groupe privé',
        members: [senderId, receiverId],
        createdBy: senderId,
      });
      const message = await Message.create({
        sender: senderId,
        group: group._id,
        text: 'Message à épingler',
      });

      const pinned = await request(app)
        .put(`/api/messages/pin/${message._id}`)
        .set('Cookie', senderCookie);

      expect(pinned.statusCode).toBe(200);
      expect(pinned.body.pinnedAt).toBeTruthy();
      expect(pinned.body.pinnedBy._id).toBe(senderId);

      const unpinned = await request(app)
        .put(`/api/messages/pin/${message._id}`)
        .set('Cookie', senderCookie);

      expect(unpinned.statusCode).toBe(200);
      expect(unpinned.body.pinnedAt).toBeNull();

      const denied = await request(app)
        .put(`/api/messages/pin/${message._id}`)
        .set('Cookie', outsiderRes.headers['set-cookie']);

      expect(denied.statusCode).toBe(403);
    });
  });

  describe('Souscription aux notifications mobiles', () => {
    it('enregistre un jeton Expo pour le compte connecté', async () => {
      const { senderCookie, senderId } = await createSenderAndReceiver();
      const token = 'ExponentPushToken[test-device-token]';

      const res = await request(app)
        .post('/api/users/push-subscribe-native')
        .set('Cookie', senderCookie)
        .send({ token });

      expect(res.statusCode).toBe(200);
      await expect(MobilePushToken.findOne({ token, user: senderId })).resolves.not.toBeNull();
    });

    it('n’inclut pas le texte du message dans le contenu push', async () => {
      const { senderCookie, receiverId } = await createSenderAndReceiver();
      await MobilePushToken.create({
        user: receiverId,
        token: 'ExponentPushToken[test-device-token]',
      });
      let fetchSpy;
      const pushPayload = new Promise((resolve) => {
        fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (_url, options) => {
          resolve(JSON.parse(options.body));
          return { ok: true, json: async () => ({ data: [{ status: 'ok' }] }) };
        });
      });

      try {
        const response = await request(app)
          .post(`/api/messages/send/${receiverId}`)
          .set('Cookie', senderCookie)
          .send({ text: 'Contenu confidentiel du message' });
        expect(response.statusCode).toBe(201);
        const [sentMessage] = await pushPayload;
        expect(sentMessage.body).toBe('Nouveau message.');
        expect(JSON.stringify(sentMessage)).not.toContain('Contenu confidentiel du message');
      } finally {
        fetchSpy?.mockRestore();
      }
    });
  });

  describe('Signalements de contact', () => {
    it('enregistre un signalement en attente pour un autre utilisateur', async () => {
      const { senderCookie, receiverId } = await createSenderAndReceiver();

      const res = await request(app)
        .post(`/api/users/report/${receiverId}`)
        .set('Cookie', senderCookie)
        .send({ reason: 'spam', details: 'Messages répétés non sollicités.' });

      expect(res.statusCode).toBe(201);
      await expect(UserReport.findOne({ reportedUser: receiverId, reason: 'spam', status: 'pending' }))
        .resolves.toMatchObject({ details: 'Messages répétés non sollicités.' });
    });

    it('refuse un signalement de soi-même', async () => {
      const { senderCookie, senderId } = await createSenderAndReceiver();

      const res = await request(app)
        .post(`/api/users/report/${senderId}`)
        .set('Cookie', senderCookie)
        .send({ reason: 'other' });

      expect(res.statusCode).toBe(400);
    });
  });

  it('envoie un message texte valide', async () => {
    const { senderCookie, receiverId } = await createSenderAndReceiver();

    const res = await request(app)
      .post(`/api/messages/send/${receiverId}`)
      .set('Cookie', senderCookie)
      .send({ text: 'Salut, ça va ?' });

    expect(res.statusCode).toBe(201);
    expect(res.body.text).toBe('Salut, ça va ?');
    expect(res.body.pendingApproval).toBe(false);
  });

  it('refuse un message vide (ni texte, ni pièce jointe)', async () => {
    const { senderCookie, receiverId } = await createSenderAndReceiver();

    const res = await request(app)
      .post(`/api/messages/send/${receiverId}`)
      .set('Cookie', senderCookie)
      .send({ text: '' });

    expect(res.statusCode).toBe(400);
  });

  it('transfère une image Cloudinary sans texte', async () => {
    const { senderCookie, senderId, receiverId } = await createSenderAndReceiver();
    const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';

    try {
      const sourceMessage = await Message.create({
        sender: senderId,
        receiver: receiverId,
        image: 'https://res.cloudinary.com/test-cloud/image/upload/test.jpg',
      });
      const res = await request(app)
        .post(`/api/messages/send/${receiverId}`)
        .set('Cookie', senderCookie)
        .send({ forwardedImageMessageId: sourceMessage._id.toString() });

      expect(res.statusCode).toBe(201);
      expect(res.body.image).toBe('https://res.cloudinary.com/test-cloud/image/upload/test.jpg');
      expect(res.body.text).toBeFalsy();
    } finally {
      if (originalCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
      else process.env.CLOUDINARY_CLOUD_NAME = originalCloudName;
    }
  });

  it('refuse un texte trop long (plus de 2000 caractères)', async () => {
    const { senderCookie, receiverId } = await createSenderAndReceiver();

    const res = await request(app)
      .post(`/api/messages/send/${receiverId}`)
      .set('Cookie', senderCookie)
      .send({ text: 'a'.repeat(2001) });

    expect(res.statusCode).toBe(400);
  });

  it('refuse un identifiant de destinataire invalide', async () => {
    const { senderCookie } = await createSenderAndReceiver();

    const res = await request(app)
      .post('/api/messages/send/pas-un-id-valide')
      .set('Cookie', senderCookie)
      .send({ text: 'Salut' });

    expect(res.statusCode).toBe(400);
  });
});
