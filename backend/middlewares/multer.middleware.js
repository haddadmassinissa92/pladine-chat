// middlewares/multer.middleware.js

// Importation du module de gestion des téléchargements
// de fichiers binaires transmis par formulaire HTTP
const multer = require('multer');

// Configuration du stockage temporaire des fichiers directement
// dans la mémoire vive (RAM) sous forme de buffers
const storage = multer.memoryStorage();

// Seuls ces types de fichiers sont acceptés : images (messages, avatars) et notes
// vocales. Le type est celui annoncé par le client : il est vérifié ici, puis
// Cloudinary refuse de toute façon ce qui n'est pas réellement une image.
const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
]);

// Retire les paramètres éventuels ("audio/webm;codecs=opus" -> "audio/webm")
const cleanMimeType = (mimetype) =>
  String(mimetype || '').split(';')[0].trim().toLowerCase();

const fileFilter = (req, file, cb) => {
  if (ALLOWED_TYPES.has(cleanMimeType(file.mimetype))) return cb(null, true);
  const error = new Error('Type de fichier non autorisé.');
  error.status = 400;
  error.expose = true;
  return cb(error);
};

// Initialisation de l'instance de traitement
// avec attribution de la zone de stockage et définition d'un plafond de taille strict
const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8 Mo max
});

// Publication et exportation du middleware configuré
// pour intercepter les fichiers sur les routes de l'API
module.exports = upload;
module.exports.cleanMimeType = cleanMimeType;
