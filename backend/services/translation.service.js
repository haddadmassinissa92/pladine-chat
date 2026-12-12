const crypto = require('crypto');
const TranslationCache = require('../models/translationCache.model');

const SUPPORTED_LANGUAGES = Object.freeze({
  fr: 'Français',
  en: 'English',
  ar: 'العربية',
  mg: 'Malagasy',
  es: 'Español',
  de: 'Deutsch',
  pt: 'Português',
  it: 'Italiano',
});

function makeCacheKey(text, targetLanguage) {
  return crypto.createHash('sha256')
    .update(`${targetLanguage}\0${text}`, 'utf8')
    .digest('hex');
}

async function translateText(text, targetLanguage) {
  if (!SUPPORTED_LANGUAGES[targetLanguage]) {
    const error = new Error('Langue cible non prise en charge.');
    error.status = 400;
    throw error;
  }

  const trimmedText = String(text || '').trim();

  if (!trimmedText) {
    const error = new Error('Le texte à traduire est vide.');
    error.status = 400;
    throw error;
  }

  // MyMemory limite les segments à environ 500 octets UTF-8.
  if (Buffer.byteLength(trimmedText, 'utf8') > 480) {
    const error = new Error(
      'Ce message est trop long pour être traduit en une seule fois (480 octets maximum).'
    );
    error.status = 413;
    throw error;
  }

  const cacheKey = makeCacheKey(trimmedText, targetLanguage);

  const cached = await TranslationCache.findOne({ cacheKey }).lean();

  if (cached) {
    return {
      translatedText: cached.translatedText,
      detectedSourceLanguage: cached.detectedSourceLanguage,
      cached: true,
      provider: 'mymemory',
    };
  }

  let data;

  try {
    const params = new URLSearchParams({
      q: trimmedText,
      langpair: `autodetect|${targetLanguage}`,
    });

    const response = await fetch(
      `https://api.mymemory.translated.net/get?${params.toString()}`,
      {
        signal: AbortSignal.timeout(10000),
        headers: {
          Accept: 'application/json',
        },
      }
    );

    if (!response.ok) {
      const responseBody = await response.text().catch(() => '');

      const diagnostic = {
        status: response.status,
        statusText: response.statusText,
        responseBody: responseBody.slice(0, 1000),
        targetLanguage,
        textLength: trimmedText.length,
        textBytes: Buffer.byteLength(trimmedText, 'utf8'),
      };

      console.error(
        '[TRANSLATION][MyMemory] Réponse HTTP non valide:',
        diagnostic
      );

      throw new Error(
        `MyMemory HTTP ${response.status} ${response.statusText}`
      );
    }

    data = await response.json();

  } catch (cause) {
    // Ne jamais journaliser le texte du message :
    // il peut contenir des données privées.
    console.error(
      '[TRANSLATION][MyMemory] Échec de la requête:',
      {
        name: cause?.name || 'Error',
        message: cause?.message || String(cause),
        code: cause?.code || null,
        targetLanguage,
        textLength: trimmedText.length,
        textBytes: Buffer.byteLength(trimmedText, 'utf8'),
        timeoutMs: 10000,
      }
    );

    const error = new Error(
      'Le service de traduction est momentanément indisponible. Réessaie plus tard.'
    );

    error.status = 502;
    error.cause = cause;

    throw error;
  }

  const translatedText = data?.responseData?.translatedText;

  if (
    Number(data?.responseStatus) !== 200 ||
    typeof translatedText !== 'string' ||
    !translatedText.trim()
  ) {
    console.error(
      '[TRANSLATION][MyMemory] Réponse API sans traduction valide:',
      {
        responseStatus: data?.responseStatus ?? null,
        responseDetails: data?.responseDetails || null,
        quotaFinished: data?.quotaFinished ?? null,
        targetLanguage,
        textLength: trimmedText.length,
        textBytes: Buffer.byteLength(trimmedText, 'utf8'),
      }
    );

    const error = new Error(
      data?.responseDetails ||
      'Aucune traduction disponible pour ce message.'
    );

    error.status =
      Number(data?.responseStatus) === 429 ? 429 : 502;

    throw error;
  }

  const result = {
    translatedText,
    detectedSourceLanguage:
      data?.responseData?.detectedLanguage || null,
    cached: false,
    provider: 'mymemory',
  };

  // Cache limité dans le temps :
  // ne conserve pas les traductions indéfiniment.
  await TranslationCache.updateOne(
    { cacheKey },
    {
      $set: {
        translatedText,
        detectedSourceLanguage: result.detectedSourceLanguage,
        expiresAt: new Date(
          Date.now() + 30 * 24 * 60 * 60 * 1000
        ),
      },
    },
    { upsert: true }
  ).catch((cacheError) => {
    console.error(
      '[TRANSLATION][Cache] Échec de l’enregistrement du cache:',
      {
        name: cacheError?.name || 'Error',
        message: cacheError?.message || String(cacheError),
      }
    );
  });

  return result;
}

module.exports = {
  translateText,
  SUPPORTED_LANGUAGES,
};