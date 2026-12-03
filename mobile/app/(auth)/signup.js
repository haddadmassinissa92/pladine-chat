import React, { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { ActionButton, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function SignupScreen() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signUp = useAuthStore((state) => state.signUp);
  const router = useRouter();
  const c = useTheme();

  const submit = async () => {
    setError('');
    if (username.trim().length < 3 || password.length < 6 || !email.includes('@')) {
      setError('Saisis un nom (3 caractères min.), un e-mail valide et un mot de passe de 6 caractères minimum.');
      return;
    }
    setBusy(true);
    const result = await signUp({ username: username.trim(), email: email.trim(), password });
    setBusy(false);
    if (!result.success) {
      setError(result.message);
      return;
    }
    router.replace('/(tabs)');
  };

  return (
    <Page style={{ justifyContent: 'center', gap: 18 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ gap: 18 }}>
        <Heading title="Créer ton compte" subtitle="Rejoins tes proches sur PladiChat." />
        <Field label="Nom d'utilisateur" value={username} onChangeText={setUsername} autoCapitalize="none" />
        <Field label="Adresse e-mail" value={email} onChangeText={setEmail} keyboardType="email-address" />
        <Field label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry />
        <Notice>{error}</Notice>
        <ActionButton title="Créer mon compte" onPress={submit} loading={busy} />
        <Link href="/(auth)/login" style={{ color: c.primary, textAlign: 'center', fontWeight: '700' }}>
          J'ai déjà un compte
        </Link>
      </KeyboardAvoidingView>
    </Page>
  );
}
