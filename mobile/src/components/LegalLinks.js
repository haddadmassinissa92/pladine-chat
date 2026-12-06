import React from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PRIVACY_URL, TERMS_URL } from '../config';
import { useTheme } from '../theme';

const open = (url) => Linking.openURL(url).catch(() => {});

// Phrase d'acceptation affichée à l'inscription : les deux documents sont des liens
// quand leur adresse est configurée (voir src/config.js).
export function LegalConsentText({ style }) {
  const c = useTheme();
  const link = (label, url) => (url ? (
    <Text accessibilityRole="link" style={{ color: c.primary, fontWeight: '700' }} onPress={() => open(url)}>
      {label}
    </Text>
  ) : label);

  return (
    <Text style={[{ color: c.muted, fontSize: 13, lineHeight: 20, flex: 1 }, style]}>
      {"J'accepte les "}
      {link("conditions d'utilisation", TERMS_URL)}
      {' et la '}
      {link('politique de confidentialité', PRIVACY_URL)}
      {' de PladiChat.'}
    </Text>
  );
}

// Lignes cliquables pour l'écran Paramètres (rien si aucune adresse n'est configurée)
export function LegalLinkRows() {
  const c = useTheme();
  const rows = [
    { label: "Conditions d'utilisation", url: TERMS_URL },
    { label: 'Politique de confidentialité', url: PRIVACY_URL },
  ].filter((row) => row.url);

  return rows.map((row) => (
    <Pressable
      key={row.label}
      accessibilityRole="link"
      accessibilityLabel={row.label}
      onPress={() => open(row.url)}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, minHeight: 44 }}
    >
      <Text style={{ color: c.text, fontWeight: '600' }}>{row.label}</Text>
      <Ionicons name="open-outline" size={18} color={c.muted} />
    </Pressable>
  ));
}
