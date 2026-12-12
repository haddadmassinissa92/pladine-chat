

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
  return crypto
    .createHash('sha256')
    .update(`${targetLanguage}\0${text}`, 'utf8')
    .digest('hex');
}

async function translateText(text, targetLanguage) {
  // Vérification de la langue cible
  if (!SUPPORTED_LANGUAGES[targetLanguage]) {
    const error = new Error('Langue cible non prise en charge.');
    error.status = 400;
    throw error;
  }

  // Vérification du texte
  const trimmedText = String(text || '').trim();

  if (!trimmedText) {
    const error = new Error('Le texte à traduire est vide.');
    error.status = 400;
    throw error;
  }

  // Limite MyMemory : environ 500 octets UTF-8
  if (Buffer.byteLength(trimmedText, 'utf8') > 480) {
    const error = new Error(
      'Ce message est trop long pour être traduit en une seule fois (480 octets maximum).'
    );
    error.status = 413;
    throw error;
  }

  // Vérification du cache MongoDB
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
    // Préparation de la requête MyMemory
    const params = new URLSearchParams({
      q: trimmedText,
      langpair: `autodetect|${targetLanguage}`,
    });

    // Adresse facultative pour augmenter le quota gratuit
    if (process.env.MYMEMORY_EMAIL) {
      params.set('de', process.env.MYMEMORY_EMAIL.trim());
    }

    const response = await fetch(
      `https://api.mymemory.translated.net/get?${params.toString()}`,
      {
        signal: AbortSignal.timeout(10000),
        headers: {
          Accept: 'application/json',
        },
      }
    );

    // Lire la réponse même si HTTP renvoie une erreur
    try {
      data = await response.json();
    } catch {
      const error = new Error(
        'Le service de traduction a renvoyé une réponse invalide.'
      );
      error.status = 502;
      throw error;
    }

    // Gestion explicite du quota quotidien
    if (
      response.status === 429 ||
      Number(data?.responseStatus) === 429
    ) {
      console.warn(
        '[TRANSLATION][MyMemory] Quota quotidien épuisé.',
        {
          targetLanguage,
          textLength: trimmedText.length,
          textBytes: Buffer.byteLength(trimmedText, 'utf8'),
        }
      );

      const error = new Error(
        'Le quota quotidien du service de traduction est atteint. Réessaie dans 24 heures.'
      );

      error.status = 429;
      throw error;
    }

    // Autres erreurs HTTP
    if (!response.ok) {
      console.error('[TRANSLATION][MyMemory] Erreur HTTP :', {
        status: response.status,
        targetLanguage,
      });

      const error = new Error(
        'Le service de traduction est momentanément indisponible. Réessaie plus tard.'
      );

      error.status = 502;
      throw error;
    }

  } catch (cause) {
    // Ne pas transformer les erreurs déjà identifiées
    if (cause.status) {
      throw cause;
    }

    console.error('[TRANSLATION][MyMemory] Échec de la requête :', {
      name: cause.name,
      message: cause.message,
      targetLanguage,
    });

    const error = new Error(
      'Impossible de contacter le service de traduction. Réessaie plus tard.'
    );

    error.status = 502;
    error.cause = cause;
    throw error;
  }

  // Vérification de la traduction retournée
  const translatedText = data?.responseData?.translatedText;

  if (
    Number(data?.responseStatus) !== 200 ||
    typeof translatedText !== 'string' ||
    !translatedText.trim()
  ) {
    const error = new Error(
      data?.responseDetails ||
      'Aucune traduction disponible pour ce message.'
    );

    error.status = 502;
    throw error;
  }

  const result = {
    translatedText,
    detectedSourceLanguage:
      data?.responseData?.detectedLanguage || null,
    cached: false,
    provider: 'mymemory',
  };

  // Enregistrement du résultat dans MongoDB pendant 30 jours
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
  ).catch((error) => {
    console.warn(
      "[TRANSLATION][CACHE] Impossible d'enregistrer la traduction :",
      error.message
    );
  });

  return result;
}

module.exports = {
  translateText,
  SUPPORTED_LANGUAGES,
};