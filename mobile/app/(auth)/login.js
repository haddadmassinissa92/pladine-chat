import React, { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { ActionButton, BrandLogo, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function LoginScreen() {
  // Les champs restent locaux à l'écran; le store gère la session partagée.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signIn = useAuthStore((state) => state.signIn);
  const bootstrapError = useAuthStore((state) => state.bootstrapError);
  const router = useRouter();
  const c = useTheme();

  // Authentifie l'utilisateur, affiche les erreurs et ouvre les onglets en cas de succès.
  const submit = async () => {
    if (!email.trim() || !password || busy) return;
    setError('');
    setBusy(true);
    const result = await signIn(email.trim(), password);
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
          <View style={{ gap: 22 }}>
            {/* Formulaire de connexion et accès au parcours de création de compte. */}
            <BrandLogo size={64} />
            <Heading eyebrow="PLADICHAT" title="Ravi de te revoir" subtitle="Connecte-toi pour retrouver tes conversations." />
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
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="done"
              onSubmitEditing={submit}
            />
            <Notice>{error || bootstrapError}</Notice>
            <ActionButton title="Se connecter" onPress={submit} loading={busy} disabled={!email.trim() || !password} />
            <Link href="/(auth)/signup" asChild>
              <Pressable accessibilityRole="link" hitSlop={8}>
                <Text style={{ color: c.primary, textAlign: 'center', fontWeight: '700' }}>
                  Créer un compte
                </Text>
              </Pressable>
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}
