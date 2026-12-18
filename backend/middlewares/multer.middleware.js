const multer = require('multer');
const path = require('path');

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']);
const AUDIO_TYPES = new Set(['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg', 'video/x-matroska']);
const DOCUMENT_TYPES = new Set([
  'application/pdf', 'text/plain', 'text/csv', 'application/csv', 'application/json',
  'application/rtf', 'text/rtf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip', 'application/x-zip-compressed', 'application/x-rar-compressed', 'application/vnd.rar',
  'application/x-7z-compressed', 'application/octet-stream', 'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet', 'application/vnd.oasis.opendocument.presentation',
  'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet', 'application/vnd.oasis.opendocument.presentation',
]);
const DOCUMENT_EXTENSIONS = new Set(['.pdf','.txt','.csv','.json','.rtf','.doc','.docx','.xls','.xlsx','.ppt','.pptx','.zip','.rar','.7z','.odt','.ods','.odp']);
const cleanMimeType = (mimetype) => String(mimetype || '').split(';')[0].trim().toLowerCase();
const isDocument = (file) => DOCUMENT_TYPES.has(cleanMimeType(file.mimetype)) || DOCUMENT_EXTENSIONS.has(path.extname(file.originalname || '').toLowerCase());
const isAllowedMessageFile = (file) => IMAGE_TYPES.has(cleanMimeType(file.mimetype)) || AUDIO_TYPES.has(cleanMimeType(file.mimetype)) || VIDEO_TYPES.has(cleanMimeType(file.mimetype)) || isDocument(file);

const hasSignature = (buffer, mime, filename = '') => {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return false;
  const ascii = (start, length) => buffer.toString('ascii', start, start + length);
  const ext = path.extname(filename).toLowerCase();
  if (['.pdf'].includes(ext)) return ascii(0,5) === '%PDF-';
  if (['.doc','.xls','.ppt'].includes(ext)) return buffer.subarray(0,8).equals(Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]));
  if (['.docx','.xlsx','.pptx','.odt','.ods','.odp','.zip'].includes(ext)) return buffer[0] === 0x50 && buffer[1] === 0x4b && [0x03,0x05,0x07].includes(buffer[2]);
  if (ext === '.7z') return buffer.subarray(0,6).equals(Buffer.from([0x37,0x7a,0xbc,0xaf,0x27,0x1c]));
  if (ext === '.rar') return buffer.subarray(0,7).equals(Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07,0x00])) || buffer.subarray(0,8).equals(Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07,0x01,0x00]));
  if (['text/plain','text/csv','application/csv','application/json','application/rtf','text/rtf','application/octet-stream'].includes(mime) && ['.txt','.csv','.json','.rtf'].includes(ext)) {
    if (buffer.includes(0)) return false;
    const decoded = buffer.toString('utf8');
    return !decoded.includes('\uFFFD') && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(decoded);
  }
  switch (mime) {
    case 'image/jpeg': return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png': return buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    case 'image/gif': return ['GIF87a','GIF89a'].includes(ascii(0,6));
    case 'image/webp': return ascii(0,4) === 'RIFF' && ascii(8,4) === 'WEBP';
    case 'image/heic': case 'image/heif': return ascii(4,4) === 'ftyp' && /^(heic|heix|hevc|hevx|mif1|msf1)$/.test(ascii(8,4));
    case 'audio/mp4': case 'audio/x-m4a': return ascii(4,4) === 'ftyp' && /^(M4A |M4B |isom|mp42|mp41)$/.test(ascii(8,4));
    case 'audio/webm': case 'video/webm': return buffer.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
    case 'audio/ogg': case 'video/ogg': return ascii(0,4) === 'OggS';
    case 'video/x-matroska': return buffer.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
    case 'audio/wav': case 'audio/x-wav': return ascii(0,4) === 'RIFF' && ascii(8,4) === 'WAVE';
    case 'audio/mpeg': case 'audio/mp3': return ascii(0,3) === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
    case 'audio/aac': return buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0;
    case 'video/mp4': case 'video/quicktime': return ascii(4,4) === 'ftyp';
    case 'application/pdf': return ascii(0,5) === '%PDF-';
    case 'application/zip': case 'application/x-zip-compressed':
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
    case 'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    case 'application/vnd.oasis.opendocument.text': case 'application/vnd.oasis.opendocument.spreadsheet': case 'application/vnd.oasis.opendocument.presentation':
      return buffer[0] === 0x50 && buffer[1] === 0x4b && [0x03,0x05,0x07].includes(buffer[2]);
    case 'application/msword': case 'application/vnd.ms-excel': case 'application/vnd.ms-powerpoint':
      return buffer.subarray(0,8).equals(Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]));
    case 'application/x-7z-compressed': return buffer.subarray(0,6).equals(Buffer.from([0x37,0x7a,0xbc,0xaf,0x27,0x1c]));
    case 'application/x-rar-compressed': case 'application/vnd.rar': return buffer.subarray(0,7).equals(Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07,0x00])) || buffer.subarray(0,8).equals(Buffer.from([0x52,0x61,0x72,0x21,0x1a,0x07,0x01,0x00]));
    case 'text/plain': case 'text/csv': case 'application/csv': case 'application/json': case 'application/rtf': case 'text/rtf':
    case 'application/octet-stream': {
      if (!['.txt','.csv','.json','.rtf'].includes(ext)) return false;
      if (buffer.includes(0)) return false;
      // Les fichiers texte doivent être du UTF-8 valide et ne pas contenir de caractères de contrôle dangereux.
      const decoded = buffer.toString('utf8');
      return !decoded.includes('\uFFFD') && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(decoded);
    }
    default: return false;
  }
};

const makeParser = ({ allowedTypes, maxFileSize, any = false }) => {
  const parser = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxFileSize, files: any ? 2 : 1, fields: 12, parts: 14 },
    fileFilter: (req, file, cb) => {
      const mime = cleanMimeType(file.mimetype);
      const allowed = allowedTypes(file);
      if (allowed && (file.fieldname === 'image' || file.fieldname === 'file' || file.fieldname === 'avatar')) return cb(null, true);
      const error = new Error('Type de fichier non autorisé.'); error.status = 400; error.expose = true; cb(error);
    },
  });
  return any ? parser.any() : parser.single('avatar');
};

const messageParser = makeParser({ allowedTypes: isAllowedMessageFile, maxFileSize: 25 * 1024 * 1024, any: true });
const messageUpload = (req, res, next) => messageParser(req, res, (error) => {
  if (error) return next(error);
  const files = req.files || [];
  if (files.filter((f) => f.fieldname === 'image').length > 1 || files.filter((f) => f.fieldname === 'file').length > 1 || files.some((f) => !['image','file'].includes(f.fieldname))) {
    return res.status(400).json({ message: 'Une seule pièce jointe de chaque catégorie est autorisée.' });
  }
  req.file = files.find((f) => f.fieldname === 'image') || null;
  req.documentFile = files.find((f) => f.fieldname === 'file') || null;
  next();
});
messageUpload.validate = (req, res, next) => {
  for (const file of [req.file, req.documentFile].filter(Boolean)) {
    if (!hasSignature(file.buffer, cleanMimeType(file.mimetype), file.originalname)) {
      return res.status(400).json({ message: `Le contenu de « ${file.originalname} » ne correspond pas à son format déclaré.` });
    }
  }
  next();
};
const avatarParser = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 }, fileFilter: (req, file, cb) => IMAGE_TYPES.has(cleanMimeType(file.mimetype)) ? cb(null,true) : cb(Object.assign(new Error('Type de fichier non autorisé.'), { status:400, expose:true })) });
const avatarUpload = { single: avatarParser.single.bind(avatarParser), validate: (req,res,next) => {
  if (req.file && !hasSignature(req.file.buffer, cleanMimeType(req.file.mimetype), req.file.originalname)) return res.status(400).json({ message:'Le contenu du fichier ne correspond pas à son format déclaré.' });
  next();
}};
module.exports = messageUpload;
module.exports.avatar = avatarUpload;
module.exports.cleanMimeType = cleanMimeType;
module.exports.hasSignature = hasSignature;
module.exports.isDocument = isDocument;
module.exports.IMAGE_TYPES = IMAGE_TYPES;
module.exports.AUDIO_TYPES = AUDIO_TYPES;
module.exports.VIDEO_TYPES = VIDEO_TYPES;
