const mongoose = require('mongoose');
const Message = require('../models/message.model');
const Group = require('../models/group.model');
const { translateText, SUPPORTED_LANGUAGES } = require('../services/translation.service');

async function translateMessage(req, res, next) {
  try {
    const { messageId } = req.params;
    const { targetLanguage } = req.body || {};
    if (!mongoose.isValidObjectId(messageId)) return res.status(400).json({ message: 'Identifiant de message invalide.' });
    const message = await Message.findById(messageId).select('sender receiver group text pendingApproval').lean();
    if (!message || message.pendingApproval || !message.text) return res.status(404).json({ message: 'Message introuvable ou non traduisible.' });

    const userId = req.user._id.toString();
    let authorized = message.sender?.toString() === userId || message.receiver?.toString() === userId;
    if (message.group) {
      const group = await Group.findById(message.group).select('members').lean();
      authorized = Boolean(group?.members?.some((member) => member.toString() === userId));
    }
    if (!authorized) return res.status(403).json({ message: 'Tu ne peux pas traduire un message auquel tu n’as pas accès.' });

    const result = await translateText(message.text, targetLanguage);
    return res.json({ messageId, targetLanguage, originalText: message.text, ...result });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  }
}

function getTranslationLanguages(req, res) {
  res.json({ languages: Object.entries(SUPPORTED_LANGUAGES).map(([code, name]) => ({ code, name })) });
}

module.exports = { translateMessage, getTranslationLanguages };
