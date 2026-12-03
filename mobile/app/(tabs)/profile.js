import React from 'react';
import { useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Card, Heading, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function ProfileScreen() {
  const c = useTheme();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  return (
    <Page style={{ paddingTop: 22, gap: 12 }}>
      <Heading title="Mon profil" subtitle="Ton compte et les préférences PladiChat." />
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 18 }}>
        <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="person" size={27} color={c.primary} />
        </View>
        <View>
          <Text style={{ color: c.text, fontSize: 17, fontWeight: '800' }}>{user?.username}</Text>
          <Text style={{ color: c.muted, marginTop: 4 }}>{user?.email}</Text>
        </View>
      </Card>
      <Pressable onPress={() => router.push('/settings')} accessibilityRole="button">
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="settings-outline" size={23} color={c.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: '700' }}>Paramètres du compte</Text>
            <Text style={{ color: c.muted, marginTop: 3 }}>Profil, mot de passe, export et notifications</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={c.muted} />
        </Card>
      </Pressable>
      <Text style={{ color: c.muted, lineHeight: 20, marginTop: 8 }}>
        Les messages de PladiChat ne sont pas chiffrés de bout en bout par le backend fourni. Évite d’y envoyer des informations sensibles.
      </Text>
    </Page>
  );
}
