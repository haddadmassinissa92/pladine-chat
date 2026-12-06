import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { api, getErrorMessage } from '../../src/api/client';
import { Avatar, Card, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function ProfileScreen() {
  const c = useTheme();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  // États dédiés au choix et à l'envoi de la photo de profil.
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarNotice, setAvatarNotice] = useState('');

  // Ouvre la galerie, puis transmet la photo choisie à la route d'avatar du backend.
  const changeAvatar = async () => {
    if (avatarBusy) return;
    setAvatarError('');
    setAvatarNotice('');
    setAvatarBusy(true);

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setAvatarError('Autorise l’accès aux photos pour choisir une image de profil.');
        return;
      }

      const selection = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (selection.canceled) return;

      const photo = selection.assets[0];
      const mimeType = photo.mimeType || 'image/jpeg';
      if (!mimeType.startsWith('image/')) {
        setAvatarError('Choisis un fichier image valide.');
        return;
      }

      const extension = mimeType.split('/')[1] || 'jpg';
      const form = new FormData();
      form.append('avatar', {
        uri: photo.uri,
        name: photo.fileName || `avatar-${Date.now()}.${extension}`,
        type: mimeType,
      });

      const response = await api.put('/users/profile', form);
      setUser(response.data);
      setAvatarNotice('Photo de profil mise à jour.');
    } catch (requestError) {
      setAvatarError(getErrorMessage(requestError));
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <Page style={{ paddingTop: 22, gap: 12 }}>
      {/* Résumé du compte, accès aux réglages et rappel de confidentialité. */}
      <Heading eyebrow="TON ESPACE" title="Mon profil" subtitle="Ton compte et tes préférences PladiChat." />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18 }}>
        {/* Le bouton appareil photo ouvre la galerie sans rendre l'avatar entier cliquable. */}
        <View>
          <Avatar name={user?.username} image={user?.avatar} size={58} />
          <Pressable
            onPress={changeAvatar}
            disabled={avatarBusy}
            accessibilityRole="button"
            accessibilityLabel="Changer la photo de profil"
            style={{
              position: 'absolute',
              right: -4,
              bottom: -3,
              width: 28,
              height: 28,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.primary,
              borderWidth: 2,
              borderColor: c.surface,
              opacity: avatarBusy ? 0.65 : 1,
            }}
          >
            {avatarBusy
              ? <ActivityIndicator size="small" color={c.onPrimary} />
              : <Ionicons name="camera-outline" size={15} color={c.onPrimary} />}
          </Pressable>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{user?.username}</Text>
          <Text numberOfLines={1} style={{ color: c.muted, marginTop: 4 }}>{user?.email}</Text>
          <Pressable
            onPress={changeAvatar}
            disabled={avatarBusy}
            accessibilityRole="button"
            style={{ alignSelf: 'flex-start', marginTop: 8 }}
          >
            <Text style={{ color: c.primary, fontSize: 13, fontWeight: '700' }}>
              {avatarBusy ? 'Envoi de la photo…' : 'Modifier la photo'}
            </Text>
          </Pressable>
        </View>
      </Card>
      <Notice>{avatarError}</Notice>
      <Notice tone="success">{avatarNotice}</Notice>
      <Pressable onPress={() => router.push('/settings')} accessibilityRole="button">
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 16 }}>
          <View style={{ width: 40, height: 40, borderRadius: 13, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="settings-outline" size={21} color={c.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '700' }}>Paramètres du compte</Text>
            <Text style={{ color: c.muted, marginTop: 3 }}>Profil, mot de passe, export et notifications</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={c.muted} />
        </Card>
      </Pressable>
      <Text style={{ color: c.muted, lineHeight: 20, marginTop: 8, paddingHorizontal: 2, fontSize: 13 }}>
        Les messages de PladiChat ne sont pas chiffrés de bout en bout par le backend fourni. Évite d’y envoyer des informations sensibles.
      </Text>
    </Page>
  );
}
