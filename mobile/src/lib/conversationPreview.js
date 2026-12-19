// Aperçu compact du dernier message dans la liste des conversations.
export function conversationPreview(lastMessage) {
  if (!lastMessage) return 'Commencer une conversation';
  if (lastMessage.text?.trim()) return lastMessage.text;
  if (lastMessage.image) return 'Photo';
  if (lastMessage.audio) return 'Message vocal';
  const kind = String(lastMessage.attachment?.kind || '').toLowerCase();
  if (kind === 'video') return 'Vidéo';
  if (lastMessage.attachment?.url || kind === 'document') return lastMessage.attachment?.name || 'Document';
  if (lastMessage.linkPreview?.title || lastMessage.linkPreview?.url) return lastMessage.linkPreview.title || lastMessage.linkPreview.url;
  return 'Commencer une conversation';
}
