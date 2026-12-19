import React, { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ActionButton, Field, Heading, Notice, Page } from '../../src/components/ui';
import { LegalConsentText } from '../../src/components/LegalLinks';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function SignupScreen() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const signUp = useAuthStore((state) => state.signUp);
  const router = useRouter();
  const c = useTheme();

  const submit = async () => {
    if (busy) return;
    setError('');
    const cleanUsername = username.trim().replace(/\s+/g, ' ');
    if (cleanUsername.length < 3 || cleanUsername.length > 20 || password.length < 8 || password.length > 72 || !email.includes('@')) {
      setError('Saisis un nom de 3 à 20 caractères, un e-mail valide et un mot de passe de 8 à 72 caractères.');
      return;
    }
    if (!accepted) {
      setError("Accepte les conditions d'utilisation et la politique de confidentialité pour créer ton compte.");
      return;
    }
    setBusy(true);
    const result = await signUp({ username: cleanUsername, email: email.trim(), password });
    setBusy(false);
    if (!result.success) {
      setError(result.message);
      return;
    }
    router.replace('/(tabs)');
  };

  return (
    <Page style={{ padding: 22 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 22, paddingVertical: 18 }}
          keyboardShouldPersistTaps="handled"
        >
          <Heading eyebrow="PLADICHAT" title="Créer ton compte" subtitle="Rejoins tes proches sur PladiChat." />
          <Field
            label="Nom d'utilisateur"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="words"
            autoComplete="username"
            textContentType="username"
            returnKeyType="next"
            maxLength={20}
          />
          <Field
            label="Adresse e-mail"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
          />
          <Field
            label="Mot de passe"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable
              onPress={() => setAccepted((value) => !value)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: accepted }}
              accessibilityLabel="Accepter les conditions d'utilisation et la politique de confidentialité"
              hitSlop={10}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name={accepted ? 'checkbox' : 'square-outline'} size={26} color={accepted ? c.primary : c.muted} />
            </Pressable>
            <LegalConsentText />
          </View>
          <Notice>{error}</Notice>
          <ActionButton title="Créer mon compte" onPress={submit} loading={busy} disabled={!username.trim() || !email.trim() || !password || !accepted} />
          <Link href="/(auth)/login" asChild>
            <Pressable accessibilityRole="link" hitSlop={8}>
              <Text style={{ color: c.primary, textAlign: 'center', fontWeight: '700' }}>
                J'ai déjà un compte
              </Text>
            </Pressable>
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}
