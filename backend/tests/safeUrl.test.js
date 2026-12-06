// tests/safeUrl.test.js
//
// Vérifie que l'aperçu de lien ne peut pas être détourné vers des adresses internes.

const { assertPublicHttpUrl, isPrivateAddress } = require('../utils/safeUrl');

describe('isPrivateAddress', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.16.0.1',
    '192.168.1.1',
    '169.254.169.254', // métadonnées des hébergeurs cloud
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fc00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ])('refuse %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111'])('accepte %s', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('assertPublicHttpUrl', () => {
  it.each([
    'ftp://example.com',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://169.254.169.254/latest/meta-data',
    'https://user:pw@example.com/',
    'http://example.com:22/',
    'pas une url',
  ])('refuse %s', async (url) => {
    await expect(assertPublicHttpUrl(url)).rejects.toThrow();
  });

  it('accepte une adresse IP publique', async () => {
    const url = await assertPublicHttpUrl('https://8.8.8.8/');
    expect(url.hostname).toBe('8.8.8.8');
  });
});
