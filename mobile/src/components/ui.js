import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme';

const pladiChatLogo = require('../../assets/pladichat-icon.png');

// Conteneur d'écran qui applique le fond correspondant au thème actif.
export function Page({ children, style }) {
  const c = useTheme();
  return (
    <View style={[styles.page, { backgroundColor: c.bg }, style]}>
      {children}
    </View>
  );
}

// Logo partagé afin de conserver la même identité visuelle sur les écrans.
export function BrandLogo({ size = 64 }) {
  return (
    <Image
      source={pladiChatLogo}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel="Logo de PladiChat"
      style={{ width: size, height: size }}
    />
  );
}

// Titres hiérarchisés réutilisés dans les écrans principaux et les formulaires.
export function Heading({ title, subtitle, eyebrow }) {
  const c = useTheme();
  return (
    <View style={styles.heading}>
      {eyebrow ? <Text style={[styles.eyebrow, { color: c.primary }]}>{eyebrow}</Text> : null}
      <Text accessibilityRole="header" style={[styles.title, { color: c.text }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: c.muted }]}>{subtitle}</Text> : null}
    </View>
  );
}

// Champ de saisie contrôlé avec états de focus, accessibilité et message d'erreur.
export function Field({
  label,
  value,
  onChangeText,
  secureTextEntry,
  keyboardType,
  autoCapitalize = 'none',
  autoComplete,
  textContentType,
  returnKeyType,
  onSubmitEditing,
  multiline,
  placeholder,
  error,
  maxLength,
  editable = true,
}) {
  const c = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      {label ? <Text style={[styles.label, { color: error ? c.danger : focused ? c.primary : c.muted }]}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        textContentType={textContentType}
        returnKeyType={returnKeyType}
        onSubmitEditing={onSubmitEditing}
        multiline={multiline}
        maxLength={maxLength}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        accessibilityLabel={label || placeholder}
        editable={editable}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[
          styles.input,
          {
            backgroundColor: c.surface,
            borderColor: error ? c.danger : focused ? c.primary : c.border,
            color: c.text,
            opacity: editable ? 1 : 0.6,
          },
          multiline && styles.multiline,
        ]}
      />
      {error ? <Text accessibilityRole="alert" style={[styles.fieldError, { color: c.danger }]}>{error}</Text> : null}
    </View>
  );
}

// Bouton commun avec variantes, état occupé et état désactivé.
export function ActionButton({ title, onPress, loading = false, secondary = false, destructive = false, disabled = false, accessibilityLabel }) {
  const c = useTheme();
  const unavailable = disabled || loading;
  const backgroundColor = destructive ? c.danger : secondary ? c.accent : c.primary;
  const foregroundColor = secondary && !destructive ? c.primary : c.onPrimary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: unavailable, busy: loading }}
      disabled={unavailable}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor,
          borderColor: secondary && !destructive ? c.border : backgroundColor,
          opacity: unavailable ? 0.55 : pressed ? 0.84 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={foregroundColor} />
      ) : (
        <Text style={{ color: foregroundColor, fontWeight: '700', fontSize: 15 }}>{title}</Text>
      )}
    </Pressable>
  );
}

// Message de retour coloré selon qu'il s'agit d'une erreur, d'une info ou d'un succès.
export function Notice({ children, tone = 'error' }) {
  const c = useTheme();
  if (!children) return null;
  const color = tone === 'success' ? c.success : tone === 'info' ? c.primary : c.danger;
  const icon = tone === 'success' ? 'checkmark-circle' : tone === 'info' ? 'information-circle' : 'alert-circle';
  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: c.surface, borderColor: color }]}>
      <Ionicons name={icon} size={19} color={color} />
      <Text style={[styles.noticeText, { color: c.text }]}>{children}</Text>
    </View>
  );
}

// Carte de contenu; devient pressable uniquement lorsqu'une action est fournie.
export function Card({ children, onPress, style, accessibilityLabel }) {
  const c = useTheme();
  const content = <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>{children}</View>;
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.cardPressable, { opacity: pressed ? 0.86 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

// Avatar rond avec photo ou initiales de secours; les groupes ont une couleur dédiée.
export function Avatar({ name, image, group = false, size = 48 }) {
  const c = useTheme();
  const displayName = typeof name === 'string' ? name : '';
  const initials = (displayName || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  return (
    <View
      accessible
      accessibilityLabel={group ? `Groupe ${displayName}` : `Profil ${displayName}`}
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: group ? c.group : c.primary,
        },
      ]}
    >
      {image ? (
        <Image source={{ uri: image }} style={{ width: size, height: size, borderRadius: size / 2 }} />
      ) : group ? (
        <Text style={{ color: c.onGroup, fontSize: size * 0.34, fontWeight: '800' }}>{initials}</Text>
      ) : (
        <Text style={{ color: c.onPrimary, fontSize: size * 0.34, fontWeight: '800' }}>{initials}</Text>
      )}
    </View>
  );
}

// Présentation uniforme lorsqu'une liste ne contient aucun élément.
export function EmptyState({ icon = 'chatbubble-ellipses-outline', title, description }) {
  const c = useTheme();
  return (
    <View style={styles.emptyState}>
      <View style={[styles.emptyIcon, { backgroundColor: c.accent }]}>
        <Ionicons name={icon} size={28} color={c.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: c.text }]}>{title}</Text>
      {description ? <Text style={[styles.emptyDescription, { color: c.muted }]}>{description}</Text> : null}
    </View>
  );
}

// Styles structurels partagés; les couleurs sont injectées depuis le thème au rendu.
export const styles = StyleSheet.create({
  page: { flex: 1, padding: 20 },
  heading: { gap: 6, marginBottom: 14 },
  eyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 0.9, textTransform: 'uppercase' },
  title: { fontSize: 27, fontWeight: '800', letterSpacing: -0.65 },
  subtitle: { fontSize: 14, lineHeight: 21 },
  field: { gap: 7 },
  label: { fontSize: 13, fontWeight: '700' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 13, paddingHorizontal: 15, fontSize: 16 },
  multiline: { minHeight: 92, paddingTop: 12, textAlignVertical: 'top' },
  fieldError: { fontSize: 12, lineHeight: 17 },
  button: { minHeight: 52, borderWidth: 1, borderRadius: 13, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, borderWidth: 1, borderRadius: 12, padding: 12 },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 19 },
  card: { borderWidth: 1, borderRadius: 16, padding: 15, gap: 6 },
  cardPressable: { borderRadius: 16 },
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingVertical: 36 },
  emptyIcon: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  emptyTitle: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  emptyDescription: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 5 },
});
