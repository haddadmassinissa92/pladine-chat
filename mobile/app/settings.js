import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../src/api/client';
import { ActionButton, Field, Heading, Notice, Page } from '../src/components/ui';
import { useAuthStore } from '../src/store/auth';
import { useTheme } from '../src/theme';

export default function SettingsScreen() {
  const c = useTheme();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const signOut = useAuthStore((state) => state.signOut);
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const runAction = async (action, successText) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(successText);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = () => runAction(async () => {
    const usernameResponse = await api.put('/users/username', { username: username.trim() });
    setUser({ ...user, ...usernameResponse.data });
    const emailResponse = await api.put('/users/email', { email: email.trim() });
    setUser({ ...user, ...usernameResponse.data, ...emailResponse.data });
  }, 'Profil mis à jour.');

  const changePassword = () => {
    if (newPassword.length < 6) {
      setError('Le nouveau mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    runAction(async () => {
      await api.put('/users/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
    }, 'Mot de passe modifié.');
  };

  const exportData = () => runAction(async () => {
    const response = await api.get('/users/export-data');
    await Share.share({
      title: 'Export PladiChat',
      message: JSON.stringify(response.data, null, 2),
    });
  }, 'Export préparé dans le menu de partage.');

  const setDoNotDisturb = (enabled) => runAction(async () => {
    const until = enabled ? new Date(Date.now() + 60 * 60 * 1000).toISOString() : null;
    const response = await api.put('/users/do-not-disturb', { until });
    setUser({ ...user, doNotDisturb: response.data.doNotDisturb });
  }, enabled ? 'Mode silencieux activé pour une heure.' : 'Mode silencieux désactivé.');

  const deleteAccount = async () => {
    setBusy(true);
    setError('');
    try {
      await api.delete('/users/account', { data: { password: deletePassword } });
      await signOut();
      router.replace('/(auth)/login');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = () => Alert.alert(
    'Supprimer le compte ?',
    'Cette action supprime définitivement ton compte et ses données.',
    [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: deleteAccount },
    ],
  );

  const dndActive = user?.doNotDisturb?.until && new Date(user.doNotDisturb.until) > new Date();

  return (
    <Page style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 18 }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="arrow-back" size={22} color={c.text} />
          <Text style={{ color: c.muted }}>Retour</Text>
        </Pressable>
        <Heading title="Paramètres" subtitle="Gère ton compte et tes données." />
        <View style={{ gap: 12 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>Profil</Text>
          <Field label="Nom d'utilisateur" value={username} onChangeText={setUsername} />
          <Field label="Adresse e-mail" value={email} onChangeText={setEmail} keyboardType="email-address" />
          <ActionButton title="Enregistrer le profil" onPress={saveProfile} loading={busy} />
        </View>
        <View style={{ gap: 12 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>Mot de passe</Text>
          <Field label="Mot de passe actuel" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry />
          <Field label="Nouveau mot de passe" value={newPassword} onChangeText={setNewPassword} secureTextEntry />
          <ActionButton title="Modifier le mot de passe" secondary onPress={changePassword} loading={busy} />
        </View>
        <View style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>Concentration & notifications</Text>
          <Text style={{ color: c.muted, lineHeight: 20 }}>Le backend actuel envoie des notifications push Web, pas des notifications natives Expo. Cette version mobile affiche les nouveaux messages lorsque l'application est ouverte.</Text>
          <ActionButton title={dndActive ? 'Désactiver le mode silencieux' : 'Silence pendant 1 heure'} secondary onPress={() => setDoNotDisturb(!dndActive)} loading={busy} />
        </View>
        <View style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 18, fontWeight: '800' }}>Tes données</Text>
          <ActionButton title="Exporter mes données (JSON)" secondary onPress={exportData} loading={busy} />
        </View>
        <Notice>{error}</Notice>
        <Notice tone="success">{notice}</Notice>
        <ActionButton title="Se déconnecter" secondary onPress={async () => {
          setBusy(true);
          const result = await signOut();
          setBusy(false);
          if (result.success) router.replace('/(auth)/login');
          else setError(result.message);
        }} loading={busy} />
        <Field label="Mot de passe pour supprimer le compte" value={deletePassword} onChangeText={setDeletePassword} secureTextEntry />
        <ActionButton title="Supprimer mon compte" onPress={confirmDelete} loading={busy} />
      </ScrollView>
    </Page>
  );
}
