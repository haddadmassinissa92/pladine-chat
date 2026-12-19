// Aperçu compact du dernier message dans la liste des conversations.
export function conversationPreview(lastMessage) {
  if (!lastMessage) return 'Commencer une conversation';
  if (lastMessage.text?.trim()) return lastMessage.text;
  if (lastMessage.image) return 'Photo';
  if (lastMessage.audio) return 'Message vocal';
  const attachment = lastMessage.attachment;
  if (attachment?.url || attachment?.kind) {
    const mime = String(attachment.mimeType || '').toLowerCase();
    const name = String(attachment.name || '').toLowerCase();
    const isVideo = mime.startsWith('video/') || attachment.kind === 'video' || /\.(mp4|mov|m4v|webm|3gp|mkv)$/.test(name);
    return isVideo ? 'Vidéo' : (attachment.name || 'Document');
  }
  if (lastMessage.linkPreview?.title || lastMessage.linkPreview?.url) return lastMessage.linkPreview.title || lastMessage.linkPreview.url;
  return 'Commencer une conversation';
}
