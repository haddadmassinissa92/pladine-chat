// tests/auth.test.js

// On force le mode test AVANT d'importer l'app, pour que app.js n'essaie
// pas de se connecter à la vraie base de données, et que les limiteurs de
// tentatives (rate limiting) soient désactivés sur les routes concernées
process.env.NODE_ENV = 'test';

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const app = require('../app');
const User = require('../models/user.model');

let mongoServer;

// Avant tous les tests : démarre une base MongoDB temporaire en mémoire,
// et connecte Mongoose dessus (jamais la vraie base de production)
beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), { dbName: 'test' });
});

// Après chaque test : on vide la collection des utilisateurs, pour que
// chaque test parte d'un état propre sans dépendre des tests précédents
afterEach(async () => {
  await User.deleteMany();
});

// Après tous les tests : ferme la connexion et arrête le serveur en mémoire
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongoServer.stop();
});

describe('POST /api/auth/signup', () => {
  it('crée un compte avec des données valides', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      username: 'testuser',
      email: 'test@example.com',
      password: 'password123',
    });

    expect(res.statusCode).toBe(201);
    expect(res.body.username).toBe('testuser');
    expect(res.body.email).toBe('test@example.com');
    expect(res.body.verificationRequired).toBe(true);
    expect(res.body.accessToken).toBeUndefined();
    const createdUser = await User.findOne({ email: 'test@example.com' });
    expect(createdUser.isVerified).toBe(false);
    expect(createdUser.verificationToken).toBeTruthy();
    // Le mot de passe (même haché) ne doit jamais être renvoyé au client
    expect(res.body.password).toBeUndefined();
  });

  it('accepte les espaces dans le nom et normalise les espaces répétés', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      username: '  Haddad   Massinissa ',
      email: 'haddad@example.com',
      password: 'password123',
    });

    expect(res.statusCode).toBe(201);
    expect(res.body.username).toBe('Haddad Massinissa');

    const duplicate = await request(app).post('/api/auth/signup').send({
      username: 'haddad massinissa',
      email: 'another@example.com',
      password: 'password123',
    });
    expect(duplicate.statusCode).toBe(400);
  });

  it("refuse un nom d'utilisateur trop court", async () => {
    const res = await request(app).post('/api/auth/signup').send({
      username: 'ab',
      email: 'test2@example.com',
      password: 'password123',
    });

    expect(res.statusCode).toBe(400);
  });

  it('refuse un email au format invalide', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      username: 'validuser',
      email: 'pas-un-email',
      password: 'password123',
    });

    expect(res.statusCode).toBe(400);
  });

  it('refuse un mot de passe trop court', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      username: 'validuser2',
      email: 'test3@example.com',
      password: '123',
    });

    expect(res.statusCode).toBe(400);
  });

  it('refuse un email déjà utilisé par un autre compte', async () => {
    await request(app).post('/api/auth/signup').send({
      username: 'premierCompte',
      email: 'doublon@example.com',
      password: 'password123',
    });

    const res = await request(app).post('/api/auth/signup').send({
      username: 'deuxiemeCompte',
      email: 'doublon@example.com',
      password: 'password123',
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('PUT /api/users/username', () => {
  it('accepte et normalise un nom avec espaces', async () => {
    const signup = await request(app)
      .post('/api/auth/signup')
      .set('X-Client-Platform', 'mobile')
      .send({
        username: 'oldname',
        email: 'rename@example.com',
        password: 'password123',
      });

    const createdUser = await User.findOne({ email: 'rename@example.com' });
    createdUser.isVerified = true;
    await createdUser.save();
    const login = await request(app).post('/api/auth/login')
      .set('X-Client-Platform', 'mobile')
      .send({ email: 'rename@example.com', password: 'password123' });
    const res = await request(app)
      .put('/api/users/username')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ username: 'Haddad   Massinissa' });

    expect(res.statusCode).toBe(200);
    expect(res.body.username).toBe('Haddad Massinissa');
  });
});

describe('POST /api/auth/login', () => {
  // Avant chaque test de connexion, on crée un compte de référence à utiliser
  beforeEach(async () => {
    await request(app).post('/api/auth/signup').send({
      username: 'loginuser',
      email: 'login@example.com',
      password: 'password123',
    });
    await User.updateOne({ email: 'login@example.com' }, { $set: { isVerified: true } });
  });

  it('refuse la connexion tant que l’adresse email n’est pas confirmée', async () => {
    await User.updateOne({ email: 'login@example.com' }, { $set: { isVerified: false } });
    const res = await request(app).post('/api/auth/login').send({
      email: 'login@example.com', password: 'password123',
    });
    expect(res.statusCode).toBe(403);
    expect(res.body.needsVerification).toBe(true);
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('connecte avec les bons identifiants et pose un cookie de session', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'password123',
    });

    expect(res.statusCode).toBe(200);
    expect(res.body.username).toBe('loginuser');
    expect(res.headers['set-cookie']).toBeDefined();
    expect(res.body.accessToken).toBeUndefined();
  });

  it('renvoie un jeton natif uniquement au client mobile et accepte ce jeton', async () => {
    const login = await request(app)
      .post('/api/auth/login')
      .set('X-Client-Platform', 'mobile')
      .send({
        email: 'login@example.com',
        password: 'password123',
      });

    expect(login.statusCode).toBe(200);
    expect(login.body.accessToken).toEqual(expect.any(String));

    const profile = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);

    expect(profile.statusCode).toBe(200);
    expect(profile.body.email).toBe('login@example.com');
  });

  it('refuse un mot de passe incorrect', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'login@example.com',
      password: 'mauvaisMotDePasse',
    });

    expect(res.statusCode).toBe(400);
  });

  it('refuse un email qui ne correspond à aucun compte', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'inconnu@example.com',
      password: 'password123',
    });

    expect(res.statusCode).toBe(400);
  });
});
