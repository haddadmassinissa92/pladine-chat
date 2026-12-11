const express = require('express');
const rateLimit = require('express-rate-limit');
const { protect } = require('../middlewares/auth.middleware');
const { translateMessage, getTranslationLanguages } = require('../controllers/translation.controller');

const router = express.Router();
const translationLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 80,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
  message: { message: 'Limite quotidienne de traductions atteinte. Réessaie demain.' },
});

router.get('/languages', protect, getTranslationLanguages);
router.post('/:messageId', protect, translationLimiter, translateMessage);

module.exports = router;
