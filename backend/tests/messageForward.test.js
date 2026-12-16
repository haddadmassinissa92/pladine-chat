process.env.NODE_ENV = 'test';

const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../app');
const User = require('../models/user.model');
const Message = require('../models/message.model');
const Group = require('../models/group.model');

let mongoServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri(), { dbName: 'message-forward-test' });
});

afterEach(async () => {
  await User.deleteMany();
  await Message.deleteMany();
  await Group.deleteMany();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongoServer.stop();
});

const createUsers = async () => {
  const sender = await request(app).post('/api/auth/signup').send({
    username: 'forwarder',
    email: 'forwarder@example.com',
    password: 'password123',
  });
  const receiver = await request(app).post('/api/auth/signup').send({
    username: 'recipient',
    email: 'recipient@example.com',
    password: 'password123',
  });
  const outsider = await request(app).post('/api/auth/signup').send({
    username: 'outsider',
    email: 'outsider@example.com',
    password: 'password123',
  });

  return {
    senderId: sender.body._id,
    senderCookie: sender.headers['set-cookie'],
    receiverId: receiver.body._id,
    outsiderCookie: outsider.headers['set-cookie'],
  };
};

describe('Transfert sécurisé des médias Cloudinary', () => {
  it('autorise le transfert par un participant même si CLOUDINARY_CLOUD_NAME est absent', async () => {
    const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_CLOUD_NAME;

    try {
      const { senderId, senderCookie, receiverId } = await createUsers();
      const imageUrl = 'https://res.cloudinary.com/pladichat-cloud/image/upload/v123/chat-app/photo.jpg';
      const sourceMessage = await Message.create({ sender: senderId, receiver: receiverId, image: imageUrl });

      const response = await request(app)
        .post(`/api/messages/send/${receiverId}`)
        .set('Cookie', senderCookie)
        .send({ forwardedImageMessageId: sourceMessage._id.toString() });

      expect(response.statusCode).toBe(201);
      expect(response.body.image).toBe(imageUrl);
    } finally {
      if (originalCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
      else process.env.CLOUDINARY_CLOUD_NAME = originalCloudName;
    }
  });

  it('refuse le transfert par un utilisateur qui ne participe pas à la conversation source', async () => {
    const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    delete process.env.CLOUDINARY_CLOUD_NAME;

    try {
      const { senderId, receiverId, outsiderCookie } = await createUsers();
      const imageUrl = 'https://res.cloudinary.com/pladichat-cloud/image/upload/v123/chat-app/private.jpg';
      const sourceMessage = await Message.create({ sender: senderId, receiver: receiverId, image: imageUrl });

      const response = await request(app)
        .post(`/api/messages/send/${senderId}`)
        .set('Cookie', outsiderCookie)
        .send({ forwardedImageMessageId: sourceMessage._id.toString() });

      expect(response.statusCode).toBe(403);
      expect(response.body.message).toBe("Tu n'es pas autorisé à transférer cette image.");
    } finally {
      if (originalCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
      else process.env.CLOUDINARY_CLOUD_NAME = originalCloudName;
    }
  });

  it('autorise une ancienne image enregistrée même si le nom du cloud configuré a changé', async () => {
    const originalCloudName = process.env.CLOUDINARY_CLOUD_NAME;
    process.env.CLOUDINARY_CLOUD_NAME = 'configured-cloud';

    try {
      const { senderId, senderCookie, receiverId } = await createUsers();
      const imageUrl = 'https://res.cloudinary.com/another-cloud/image/upload/v123/chat-app/photo.jpg';
      const sourceMessage = await Message.create({ sender: senderId, receiver: receiverId, image: imageUrl });

      const response = await request(app)
        .post(`/api/messages/send/${receiverId}`)
        .set('Cookie', senderCookie)
        .send({ forwardedImageMessageId: sourceMessage._id.toString() });

      expect(response.statusCode).toBe(201);
      expect(response.body.image).toBe(imageUrl);
    } finally {
      if (originalCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
      else process.env.CLOUDINARY_CLOUD_NAME = originalCloudName;
    }
  });
});
