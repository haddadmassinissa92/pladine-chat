// Texte affiché sous le nom d'une conversation : le dernier message, ou une
// indication de son type quand il n'a pas de texte.
export function conversationPreview(lastMessage) {
  if (!lastMessage) return 'Commencer une conversation';
  if (lastMessage.text) return lastMessage.text;
  if (lastMessage.image) return '📷 Photo';
  if (lastMessage.audio) return '🎤 Message vocal';
  return 'Commencer une conversation';
}
