const multer = require('multer');

const IMAGE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
]);
const AUDIO_TYPES = new Set([
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4',
  'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav',
]);

const cleanMimeType = (mimetype) =>
  String(mimetype || '').split(';')[0].trim().toLowerCase();

const hasSignature = (buffer, mime) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  const ascii = (start, length) => buffer.toString('ascii', start, start + length);
  switch (mime) {
    case 'image/jpeg': return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png': return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    case 'image/gif': return ['GIF87a', 'GIF89a'].includes(ascii(0, 6));
    case 'image/webp': return ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP';
    case 'image/heic':
    case 'image/heif': return ascii(4, 4) === 'ftyp' && /^(heic|heix|hevc|hevx|mif1|msf1)$/.test(ascii(8, 4));
    case 'audio/mp4':
    case 'audio/x-m4a': return ascii(4, 4) === 'ftyp' && /^(M4A |M4B |isom|mp42|mp41)$/.test(ascii(8, 4));
    case 'audio/webm': return buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    case 'audio/ogg': return ascii(0, 4) === 'OggS';
    case 'audio/wav':
    case 'audio/x-wav': return ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WAVE';
    case 'audio/mpeg':
    case 'audio/mp3': return ascii(0, 3) === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
    case 'audio/aac': return buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0;
    default: return false;
  }
};

const buildUpload = ({ allowedTypes, maxFileSize }) => {
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSize, files: 1, fields: 12, parts: 14 },
    fileFilter: (req, file, cb) => {
      const mime = cleanMimeType(file.mimetype);
      if (allowedTypes.has(mime)) return cb(null, true);
      const error = new Error('Type de fichier non autorisé.');
      error.status = 400;
      error.expose = true;
      return cb(error);
    },
  });

  const validate = (req, res, next) => {
    if (!req.file) return next();
    const mime = cleanMimeType(req.file.mimetype);
    if (!hasSignature(req.file.buffer, mime)) {
      return res.status(400).json({ message: 'Le contenu du fichier ne correspond pas à son format déclaré.' });
    }
    next();
  };
  return { single: parser.single.bind(parser), validate };
};

// Les messages acceptent des images et des notes vocales (12 Mo maximum).
const messageUpload = buildUpload({ allowedTypes: new Set([...IMAGE_TYPES, ...AUDIO_TYPES]), maxFileSize: 12 * 1024 * 1024 });
// Les avatars acceptent exclusivement des images (5 Mo maximum).
const avatarUpload = buildUpload({ allowedTypes: IMAGE_TYPES, maxFileSize: 5 * 1024 * 1024 });

module.exports = messageUpload;
module.exports.avatar = avatarUpload;
module.exports.cleanMimeType = cleanMimeType;
module.exports.hasSignature = hasSignature;
