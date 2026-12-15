// app.js

// Importer les modules nécessaires
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const mongoose = require('mongoose');
const logger = require('./logger');
const { getAllowedOrigins, normalize } = require('./config/origins');

// Importer l'app Express et le serveur HTTP/socket.io partagés
const { app } = require('./socket');

// --- INITIALISATION DE CLOUDINARY ---
const cloudinary = require('cloudinary').v2;
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});


// Importer les routes
const authRoutes = require('./routes/auth.route');
const userRoutes = require('./routes/user.route');
const messageRoutes = require('./routes/message.route');
const groupRoutes = require('./routes/group.route');
const translationRoutes = require('./routes/translation.route');


app.disable('etag');

// Le serveur est derrière le proxy de l'hébergeur (Render) : sans cette ligne,
// tous les utilisateurs partageraient la même adresse IP pour les limiteurs de
// tentatives, et 10 connexions en 15 minutes bloqueraient tout le monde.
app.set('trust proxy', 1);

// En-têtes de sécurité standard (anti-clickjacking, anti-sniffing, HSTS…)
app.use(helmet());

// Configurer les middlewares
app.use(cors({
  origin: getAllowedOrigins(),
  credentials: true,
}));

// Configurer le parsing JSON et les cookies
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

// Protection CSRF : un site malveillant peut faire envoyer au navigateur d'un
// utilisateur connecté un formulaire vers l'API (le cookie part tout seul, car il
// est en sameSite "none" en production). Le navigateur indique alors l'origine
// du site d'où vient la requête : si ce n'est pas notre frontend, on refuse.
// Ne sont pas concernés : les requêtes sans en-tête Origin (outils, tests) et
// celles qui s'authentifient avec un jeton Bearer (appli mobile).
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers.authorization) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  if (getAllowedOrigins().includes(normalize(origin))) return next();
  return res.status(403).json({ message: 'Origine non autorisée.' });
});


// Connecter à MongoDB : sauf en environnement de test, où les tests gèrent
// eux-mêmes leur propre connexion à une base MongoDB temporaire en mémoire
// (mongodb-memory-server), pour ne jamais toucher à la vraie base de données
if (process.env.NODE_ENV !== 'test') {
  mongoose.connect(process.env.MONGO_URI, { dbName: 'ChatApp' })
    .then(() => logger.info('Connecté à MongoDB'))
    .catch((err) => logger.error({ err }, 'Erreur de connexion à MongoDB'));
}

// Définir les routes
app.get('/', (req, res) => {
  res.json({ message: 'Chat App API en ligne' });
});

// Route de health check : permet de vérifier rapidement que le serveur
// répond et que la connexion à la base de données est bien établie. Utile
// pour un outil de monitoring externe, ou pour garder le serveur éveillé
// sur un hébergement gratuit qui s'endort après inactivité (ex: Render).
app.get('/api/health', (req, res) => {
  // 1 = connecté, les autres valeurs (0, 2, 3) signalent un souci de connexion
  const isDbConnected = mongoose.connection.readyState === 1;

  res.status(isDbConnected ? 200 : 503).json({
    status: isDbConnected ? 'ok' : 'degraded',
    database: isDbConnected ? 'connected' : 'disconnected',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// Utiliser les routes api
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/translation', translationRoutes);

// Gérer les erreurs 404
app.use((req, res) => {
  res.status(404).json({ message: 'Route non trouvée' });
});

// Gérer les erreurs serveur
app.use((err, req, res, next) => {
  // Erreurs de la requête elle-même : on répond poliment, sans détails techniques
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Requête invalide.' });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Requête trop volumineuse.' });
  }
  if (err && err.name === 'MulterError') {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 400).json({
      message: tooLarge ? (req.originalUrl.includes('/users/profile') ? 'Avatar trop volumineux (5 Mo maximum).' : 'Fichier trop volumineux (12 Mo maximum).') : 'Envoi de fichier invalide.',
    });
  }
  if (err && err.expose && err.status && err.status < 500) {
    return res.status(err.status).json({ message: err.message });
  }

  logger.error({ err, path: req.path, method: req.method }, 'Erreur serveur non gérée');
  res.status(500).json({ message: 'Erreur serveur' });
});

// Exporte l'app Express configurée, sans démarrer le serveur : c'est ce
// fichier que les tests (Jest/Supertest) importent directement
module.exports = app;
