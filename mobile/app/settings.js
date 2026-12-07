import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { api, getErrorMessage } from '../src/api/client';
import { ActionButton, Card, Field, Heading, Notice, Page } from '../src/components/ui';
import { LegalLinkRows } from '../src/components/LegalLinks';
import { PRIVACY_URL, TERMS_URL } from '../src/config';
import { useAuthStore } from '../src/store/auth';
import { usePreferencesStore } from '../src/store/preferences';
import { useTheme } from '../src/theme';

const PUSH_TOKEN_KEY = 'pladichat.expo-push-token';

export default function SettingsScreen() {
  const c = useTheme();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const signOut = useAuthStore((state) => state.signOut);
  const updateToken = useAuthStore((state) => state.updateToken);
  const themeMode = usePreferencesStore((state) => state.themeMode);
  const themeError = usePreferencesStore((state) => state.themeError);
  const saveThemeMode = usePreferencesStore((state) => state.setThemeMode);
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pushEnabled, setPushEnabled] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(PUSH_TOKEN_KEY)
      .then((token) => setPushEnabled(Boolean(token)))
      .catch((storageError) => setError(storageError.message || 'Impossible de lire le réglage des notifications.'));
  }, []);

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
    if (newPassword.length < 8 || newPassword.length > 72) {
      setError('Le nouveau mot de passe doit contenir entre 8 et 72 caractères.');
      return;
    }
    runAction(async () => {
      const response = await api.put('/users/change-password', { currentPassword, newPassword });
      // Les autres appareils sont déconnectés : le serveur renvoie un nouveau jeton
      // pour que CE téléphone reste connecté
      if (response.data?.accessToken) await updateToken(response.data.accessToken);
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

  const togglePushNotifications = () => runAction(async () => {
    if (pushEnabled) {
      const token = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
      if (token) await api.post('/users/push-unsubscribe-native', { token });
      await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
      setPushEnabled(false);
      return;
    }

    if (Platform.OS === 'web') {
      throw new Error('Les notifications natives sont disponibles dans l’application mobile.');
    }

    if (Platform.OS === 'android') {
      const channel = await Notifications.getNotificationChannelAsync('messages');
      if (!channel) {
        await Notifications.setNotificationChannelAsync('messages', {
          name: 'Messages',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#4f46e5',
        });
      }
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== 'granted') {
      throw new Error('Autorise les notifications PladiChat dans les réglages de ton téléphone.');
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
    if (!projectId) {
      throw new Error('Identifiant Expo manquant : configure le projet EAS avant d’activer les notifications.');
    }

    let token;
    try {
      token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    } catch (requestError) {
      const message = requestError?.message || '';
      if (Platform.OS === 'android' && /FirebaseApp|googleServicesFile|Firebase Messaging/i.test(message)) {
        throw new Error(
          'Firebase Android n’est pas configuré pour cette application. Ajoute le fichier google-services.json du projet Firebase correspondant à com.pladichat.mobile, configure-le dans app.json et crée un nouveau build Android.',
        );
      }
      throw requestError;
    }

    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token);
    try {
      await api.post('/users/push-subscribe-native', { token });
    } catch (requestError) {
      await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
      throw requestError;
    }
    setPushEnabled(true);
  }, pushEnabled ? 'Notifications désactivées sur ce téléphone.' : 'Notifications activées sur ce téléphone.');

  const changeTheme = (mode) => runAction(
    () => saveThemeMode(mode),
    'Apparence mise à jour.',
  );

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
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
          <Ionicons name="arrow-back" size={21} color={c.text} />
          <Text style={{ color: c.muted, fontWeight: '600' }}>Retour</Text>
        </Pressable>
        <Heading eyebrow="TON ESPACE" title="Paramètres" subtitle="Gère ton compte et tes données." />
        <Card style={{ gap: 12 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>Profil</Text>
          <Field label="Nom d'utilisateur" value={username} onChangeText={setUsername} />
          <Field label="Adresse e-mail" value={email} onChangeText={setEmail} keyboardType="email-address" />
          <ActionButton title="Enregistrer le profil" onPress={saveProfile} loading={busy} />
        </Card>
        <Card style={{ gap: 12 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>Mot de passe</Text>
          <Field label="Mot de passe actuel" value={currentPassword} onChangeText={setCurrentPassword} secureTextEntry />
          <Field label="Nouveau mot de passe" value={newPassword} onChangeText={setNewPassword} secureTextEntry />
          <ActionButton title="Modifier le mot de passe" secondary onPress={changePassword} loading={busy} />
        </Card>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>Concentration & notifications</Text>
          <Text style={{ color: c.muted, lineHeight: 20, fontSize: 13 }}>
            {pushEnabled
              ? 'Les notifications mobiles sont activées sur ce téléphone. Leur aperçu ne révèle pas le texte des messages.'
              : 'Active les notifications pour être averti quand un nouveau message arrive, même si l’application est fermée.'}
          </Text>
          <ActionButton
            title={pushEnabled ? 'Désactiver les notifications' : 'Activer les notifications'}
            secondary
            onPress={togglePushNotifications}
            loading={busy}
          />
          <ActionButton title={dndActive ? 'Désactiver le mode silencieux' : 'Silence pendant 1 heure'} secondary onPress={() => setDoNotDisturb(!dndActive)} loading={busy} />
        </Card>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>Apparence</Text>
          <Text style={{ color: c.muted, lineHeight: 20, fontSize: 13 }}>Choisis le thème qui te convient ou suis les réglages de ton téléphone.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[
              { value: 'system', label: 'Système' },
              { value: 'light', label: 'Clair' },
              { value: 'dark', label: 'Sombre' },
            ].map((option) => (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: themeMode === option.value }}
                onPress={() => changeTheme(option.value)}
                disabled={busy}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  paddingVertical: 10,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: themeMode === option.value ? c.primary : c.border,
                  backgroundColor: themeMode === option.value ? c.accent : c.bg,
                  opacity: busy ? 0.6 : 1,
                }}
              >
                <Text style={{ color: themeMode === option.value ? c.primary : c.text, fontWeight: '700', fontSize: 12 }}>{option.label}</Text>
              </Pressable>
            ))}
          </View>
          {themeError ? <Notice>{themeError}</Notice> : null}
        </Card>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>Tes données</Text>
          <ActionButton title="Exporter mes données (JSON)" secondary onPress={exportData} loading={busy} />
        </Card>
        {PRIVACY_URL || TERMS_URL ? (
          <Card style={{ gap: 2 }}>
            <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>Informations légales</Text>
            <LegalLinkRows />
          </Card>
        ) : null}
        <Notice>{error}</Notice>
        <Notice tone="success">{notice}</Notice>
        <ActionButton title="Se déconnecter" secondary onPress={async () => {
          setBusy(true);
          const result = await signOut();
          setBusy(false);
          if (result.success) router.replace('/(auth)/login');
          else setError(result.message);
        }} loading={busy} />
        <Card style={{ gap: 12 }}>
          <Text style={{ color: c.danger, fontSize: 17, fontWeight: '800' }}>Zone de danger</Text>
          <Field label="Mot de passe pour supprimer le compte" value={deletePassword} onChangeText={setDeletePassword} secureTextEntry />
          <ActionButton title="Supprimer mon compte" destructive onPress={confirmDelete} loading={busy} />
        </Card>
      </ScrollView>
    </Page>
  );
}
