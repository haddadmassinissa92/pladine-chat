import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { api, getErrorMessage } from '../api/client';

const LANGUAGES = [
  ['fr', 'Français'], ['en', 'English'], ['ar', 'العربية'], ['mg', 'Malagasy'],
  ['es', 'Español'], ['de', 'Deutsch'], ['pt', 'Português'], ['it', 'Italiano'],
];

export default function MessageTranslation({ messageId, mine, colors }) {
  const [visible, setVisible] = useState(false);
  const [language, setLanguage] = useState('fr');
  const [translation, setTranslation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runTranslation = async (target = language) => {
    setVisible(true);
    setLoading(true);
    setError('');
    setTranslation('');
    try {
      const { data } = await api.post(`/translation/${messageId}`, { targetLanguage: target });
      setTranslation(data.translatedText || '');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  const muted = mine ? colors.onPrimary : colors.muted;
  return (
    <View style={{ marginTop: 7 }}>
      {!visible ? (
        <Pressable onPress={() => runTranslation()} accessibilityRole="button" accessibilityLabel="Traduire le message">
          <Text style={{ color: muted, fontSize: 12 }}>🌐 Traduire</Text>
        </Pressable>
      ) : (
        <View style={{ borderWidth: 1, borderColor: mine ? 'rgba(255,255,255,0.35)' : colors.border, borderRadius: 9, padding: 8, gap: 7 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {LANGUAGES.map(([code, label]) => (
              <Pressable key={code} onPress={() => { setLanguage(code); runTranslation(code); }} accessibilityRole="button">
                <Text style={{ color: code === language ? (mine ? colors.onPrimary : colors.primary) : muted, fontSize: 11, fontWeight: code === language ? '700' : '400' }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          {loading ? <ActivityIndicator size="small" color={muted} /> : null}
          {error ? <Text style={{ color: '#dc2626', fontSize: 12 }}>{error}</Text> : null}
          {translation ? <Text selectable style={{ color: mine ? colors.onPrimary : colors.text, fontSize: 14, lineHeight: 20 }}>{translation}</Text> : null}
          <Pressable onPress={() => { setVisible(false); setTranslation(''); setError(''); }}>
            <Text style={{ color: muted, fontSize: 11 }}>Masquer la traduction</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}
