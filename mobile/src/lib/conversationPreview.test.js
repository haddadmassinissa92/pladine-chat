import { conversationPreview } from './conversationPreview';

describe('conversationPreview', () => {
  it('affiche le texte du dernier message', () => {
    expect(conversationPreview({ text: 'Salut !' })).toBe('Salut !');
  });

  it('indique une photo ou un message vocal quand il n\'y a pas de texte', () => {
    expect(conversationPreview({ image: 'https://exemple/photo.jpg' })).toBe('📷 Photo');
    expect(conversationPreview({ audio: 'https://exemple/vocal.m4a' })).toBe('🎤 Message vocal');
  });

  it('propose de commencer quand il n\'y a aucun message', () => {
    expect(conversationPreview(null)).toBe('Commencer une conversation');
    expect(conversationPreview({})).toBe('Commencer une conversation');
  });

  it('préfère le texte quand le message contient aussi une pièce jointe', () => {
    expect(conversationPreview({ text: 'Regarde', image: 'x' })).toBe('Regarde');
  });
});
