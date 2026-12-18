const multer = require('multer');

const IMAGE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
]);
const AUDIO_TYPES = new Set([
  'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4',
  'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav',
]);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-matroska']);
const DOCUMENT_TYPES = new Set([
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip', 'application/x-zip-compressed', 'application/x-rar-compressed',
  'application/vnd.rar', 'application/x-7z-compressed', 'text/plain', 'text/csv',
  'application/json', 'application/octet-stream'
]);

const cleanMimeType = (mimetype) =>
  String(mimetype || '').split(';')[0].trim().toLowerCase();

const MIME_BY_EXTENSION = {
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg', mkv: 'video/x-matroska',
  pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed', txt: 'text/plain', csv: 'text/csv', json: 'application/json',
};
const normalizeFileMime = (file) => {
  const mime = cleanMimeType(file.mimetype);
  if (mime && mime !== 'application/octet-stream') return mime;
  const ext = String(file.originalname || '').split('.').pop().toLowerCase();
  return MIME_BY_EXTENSION[ext] || mime;
};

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
    case 'video/mp4':
    case 'video/quicktime': return ascii(4, 4) === 'ftyp' && /^(isom|iso2|mp41|mp42|avc1|M4V |qt  )$/.test(ascii(8, 4));
    case 'video/webm': return buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    case 'video/ogg': return ascii(0, 4) === 'OggS';
    case 'application/pdf': return ascii(0, 4) === '%PDF';
    case 'application/zip':
    case 'application/x-zip-compressed':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
      return buffer[0] === 0x50 && buffer[1] === 0x4b && [0x03, 0x05, 0x07].includes(buffer[2]);
    case 'application/x-rar-compressed':
    case 'application/vnd.rar': return ascii(0, 7) === 'Rar!\x1a\x07';
    case 'application/x-7z-compressed': return buffer.subarray(0, 6).equals(Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]));
    case 'text/plain':
    case 'text/csv':
    case 'application/json':
    case 'application/octet-stream': return buffer.length > 0 && !buffer.subarray(0, Math.min(buffer.length, 512)).includes(0);
    case 'application/msword':
    case 'application/vnd.ms-excel':
    case 'application/vnd.ms-powerpoint': return buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]));
    default: return false;
  }
};

const buildUpload = ({ allowedTypes, maxFileSize }) => {
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSize, files: 1, fields: 12, parts: 14 },
    fileFilter: (req, file, cb) => {
      const mime = normalizeFileMime(file);
      if (allowedTypes.has(mime)) { file.mimetype = mime; return cb(null, true); }
      const error = new Error('Type de fichier non autorisé.');
      error.status = 400;
      error.expose = true;
      return cb(error);
    },
  });

  const validate = (req, res, next) => {
    if (req.files && Array.isArray(req.files)) req.file = req.files[0] || null;
    else if (req.files && req.files.file) req.file = req.files.file[0] || null;
    else if (req.files && req.files.image) req.file = req.files.image[0] || null;
    if (!req.file) return next();
    const mime = normalizeFileMime(req.file);
    req.file.mimetype = mime;
    if (!hasSignature(req.file.buffer, mime)) {
      return res.status(400).json({ message: 'Le contenu du fichier ne correspond pas à son format déclaré.' });
    }
    next();
  };
  return { single: parser.single.bind(parser), fields: parser.fields.bind(parser), validate };
};

// Les messages acceptent des images et des notes vocales (12 Mo maximum).
const messageUpload = buildUpload({ allowedTypes: new Set([...IMAGE_TYPES, ...AUDIO_TYPES, ...VIDEO_TYPES, ...DOCUMENT_TYPES]), maxFileSize: 25 * 1024 * 1024 });
// Les avatars acceptent exclusivement des images (5 Mo maximum).
const avatarUpload = buildUpload({ allowedTypes: IMAGE_TYPES, maxFileSize: 5 * 1024 * 1024 });

module.exports = messageUpload;
module.exports.avatar = avatarUpload;
module.exports.cleanMimeType = cleanMimeType;
module.exports.hasSignature = hasSignature;
