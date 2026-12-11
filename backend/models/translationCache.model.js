const mongoose = require('mongoose');

const translationCacheSchema = new mongoose.Schema({
  cacheKey: { type: String, required: true, unique: true },
  translatedText: { type: String, required: true },
  detectedSourceLanguage: { type: String, default: null },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true });

module.exports = mongoose.model('TranslationCache', translationCacheSchema);
