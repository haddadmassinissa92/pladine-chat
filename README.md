# PladiChat — Backend

Real-time chat API built with Node.js, Express, and Socket.io — the backend powering [PladiChat](https://pladichat-frontend.vercel.app), a WhatsApp/Messenger-style messaging app.

**Live API:** https://pladichat-backend.onrender.com
**Frontend repo:** https://github.com/haddadmassinissa92/pladichat-frontend-only

> Runs on Render's free tier, which sleeps after inactivity — the first request after a while may take 30–60 seconds.

---

## 🇬🇧 English

### Features

- REST API + Socket.io for real-time private and group messaging
- JWT authentication via httpOnly cookies
- Image and audio (voice message) uploads via Cloudinary
- Automatic link preview generation (Open Graph scraping)
- Full-text search across a conversation's message history
- Groups: creation, renaming, member management, per-member blocking
- Discoverable groups with join requests, and pending-approval messages for non-members (Facebook-Groups-style candidacy messages)
- Rate limiting (anti-bruteforce on auth, anti-spam on messages/groups)
- Input validation on every route (express-validator)
- Automated test suite (Jest + Supertest + mongodb-memory-server)

### Tech stack

Node.js, Express, Socket.io, MongoDB/Mongoose, Cloudinary, Multer, JWT, express-rate-limit, express-validator, Jest, Supertest, mongodb-memory-server

### Project structure

```
backend/
├── controllers/     # Route handlers (business logic)
├── middlewares/      # Auth (JWT) and file upload (Multer)
├── models/           # Mongoose schemas (User, Message, Group)
├── routes/            # Express routes (validation + rate limiting applied here)
├── tests/            # Jest/Supertest automated tests
├── app.js            # Express app configuration (no server start — used by tests)
├── server.js         # Entry point: starts the HTTP + Socket.io server
└── socket.js         # Socket.io setup and real-time event handling
```

### Getting started

```bash
git clone https://github.com/haddadmassinissa92/pladine-chat.git
cd pladine-chat/backend
npm install
cp .env.example .env   # then fill in your own values
npm run dev            # or: node server.js
```

You'll also need the [frontend](https://github.com/haddadmassinissa92/pladichat-frontend-only) running to actually use the app.

### Running tests

```bash
npm test
```
Runs the full Jest/Supertest suite against a temporary in-memory MongoDB instance (never touches a real database).

### Environment variables

See `.env.example` for the full list (MongoDB URI, JWT secret, Cloudinary credentials, client URL, port, environment).

---

## 🇫🇷 Français

### Fonctionnalités

- API REST + Socket.io pour la messagerie privée et de groupe en temps réel
- Authentification JWT via cookies httpOnly
- Upload d'images et de messages vocaux via Cloudinary
- Génération automatique d'aperçus de liens (récupération des métadonnées Open Graph)
- Recherche dans tout l'historique des messages d'une conversation
- Groupes : création, renommage, gestion des membres, blocage par membre
- Groupes découvrables avec demandes d'adhésion, et messages en attente d'approbation pour les non-membres (façon "candidature" de Facebook Groups)
- Limitation du nombre de requêtes (anti-bruteforce sur l'authentification, anti-spam sur les messages/groupes)
- Validation des entrées sur toutes les routes (express-validator)
- Suite de tests automatisés (Jest + Supertest + mongodb-memory-server)

### Stack technique

Node.js, Express, Socket.io, MongoDB/Mongoose, Cloudinary, Multer, JWT, express-rate-limit, express-validator, Jest, Supertest, mongodb-memory-server

### Structure du projet

```
backend/
├── controllers/     # Logique métier de chaque route
├── middlewares/      # Authentification (JWT) et upload de fichiers (Multer)
├── models/           # Schémas Mongoose (User, Message, Group)
├── routes/            # Routes Express (validation + rate limiting appliqués ici)
├── tests/            # Tests automatisés Jest/Supertest
├── app.js            # Configuration de l'app Express (sans démarrage — utilisé par les tests)
├── server.js         # Point d'entrée : démarre le serveur HTTP + Socket.io
└── socket.js         # Configuration de Socket.io et gestion des événements temps réel
```

### Installation

```bash
git clone https://github.com/haddadmassinissa92/pladine-chat.git
cd pladine-chat/backend
npm install
cp .env.example .env   # puis remplis tes propres valeurs
npm run dev            # ou : node server.js
```

Il te faudra aussi lancer le [frontend](https://github.com/haddadmassinissa92/pladichat-frontend-only) pour utiliser l'application.

### Lancer les tests

```bash
npm test
```
Exécute toute la suite Jest/Supertest sur une base MongoDB temporaire en mémoire (ne touche jamais une vraie base de données).

### Variables d'environnement

Voir `.env.example` pour la liste complète (URI MongoDB, secret JWT, identifiants Cloudinary, URL du client, port, environnement).
