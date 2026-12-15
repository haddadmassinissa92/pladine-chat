const { hasSignature, cleanMimeType } = require('../middlewares/multer.middleware');

describe('validation du contenu des fichiers', () => {
  test('normalise les types MIME avec paramètres', () => {
    expect(cleanMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
  });

  test('reconnaît les signatures PNG, JPEG et WebM', () => {
    expect(hasSignature(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), 'image/png')).toBe(true);
    expect(hasSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true);
    expect(hasSignature(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), 'audio/webm')).toBe(true);
  });

  test('rejette un fichier dont le contenu ne correspond pas au MIME annoncé', () => {
    expect(hasSignature(Buffer.from('not a png file'), 'image/png')).toBe(false);
    expect(hasSignature(Buffer.from('GIF89a'), 'image/jpeg')).toBe(false);
    expect(hasSignature(Buffer.alloc(0), 'audio/webm')).toBe(false);
  });
});
