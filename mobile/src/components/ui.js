import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../theme';

export function Page({ children, style }) {
  const c = useTheme();
  return (
    <View style={[styles.page, { backgroundColor: c.bg }, style]}>
      {children}
    </View>
  );
}

export function Heading({ title, subtitle }) {
  const c = useTheme();
  return (
    <View style={styles.heading}>
      <Text style={[styles.title, { color: c.text }]}>{title}</Text>
      {subtitle ? <Text style={[styles.subtitle, { color: c.muted }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function Field({ label, value, onChangeText, secureTextEntry, keyboardType, autoCapitalize = 'none', multiline, placeholder }) {
  const c = useTheme();
  return (
    <View style={styles.field}>
      {label ? <Text style={[styles.label, { color: c.muted }]}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        style={[
          styles.input,
          { backgroundColor: c.surface, borderColor: c.border, color: c.text },
          multiline && styles.multiline,
        ]}
      />
    </View>
  );
}

export function ActionButton({ title, onPress, loading = false, secondary = false, disabled = false }) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? c.accent : c.primary,
          opacity: pressed || disabled ? 0.7 : 1,
        },
      ]}
    >
      {loading ? <ActivityIndicator color={secondary ? c.primary : c.onPrimary} /> : (
        <Text style={{ color: secondary ? c.primary : c.onPrimary, fontWeight: '700' }}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Notice({ children, tone = 'error' }) {
  const c = useTheme();
  if (!children) return null;
  return (
    <Text style={{ color: tone === 'success' ? c.success : c.danger, lineHeight: 20 }}>
      {children}
    </Text>
  );
}

export function Card({ children, onPress, style }) {
  const c = useTheme();
  const content = <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }, style]}>{children}</View>;
  if (!onPress) return content;
  return <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>{content}</Pressable>;
}

export const styles = StyleSheet.create({
  page: { flex: 1, padding: 18 },
  heading: { gap: 5, marginBottom: 12 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  field: { gap: 7 },
  label: { fontSize: 13, fontWeight: '600' },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, fontSize: 16 },
  multiline: { minHeight: 92, paddingTop: 12, textAlignVertical: 'top' },
  button: { minHeight: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  card: { borderWidth: 1, borderRadius: 17, padding: 15, gap: 6 },
});
