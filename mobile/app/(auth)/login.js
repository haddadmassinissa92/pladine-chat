import React, { useState } from 'react';
import { Link, useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { ActionButton, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const signIn = useAuthStore((state) => state.signIn);
  const bootstrapError = useAuthStore((state) => state.bootstrapError);
  const router = useRouter();
  const c = useTheme();

  const submit = async () => {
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
    <Page style={{ justifyContent: 'center', gap: 18 }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ gap: 18 }}>
        <View style={{ width: 58, height: 58, borderRadius: 20, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.onPrimary, fontSize: 26, fontWeight: '900' }}>P</Text>
        </View>
        <Heading title="Ravi de te revoir" subtitle="Connecte-toi pour retrouver tes conversations." />
        <Field label="Adresse e-mail" value={email} onChangeText={setEmail} keyboardType="email-address" />
        <Field label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry />
        <Notice>{error || bootstrapError}</Notice>
        <ActionButton title="Se connecter" onPress={submit} loading={busy} />
        <Link href="/(auth)/signup" style={{ color: c.primary, textAlign: 'center', fontWeight: '700' }}>
          Créer un compte
        </Link>
      </KeyboardAvoidingView>
    </Page>
  );
}
