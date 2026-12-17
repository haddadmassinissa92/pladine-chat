import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/theme';
import { useAuthStore } from '../../src/store/auth';
import { Avatar } from '../../src/components/ui';

export default function TabsLayout() {
  const c = useTheme();
  const user = useAuthStore((state) => state.user);
  // Navigation principale : conversations, contacts, groupes et profil.
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.muted,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', marginBottom: 2 },
        tabBarIconStyle: { marginTop: 3 },
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, elevation: 8 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Messages', tabBarIcon: ({ color, size }) => <Ionicons name="chatbubble-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="contacts" options={{ title: 'Contacts', tabBarIcon: ({ color, size }) => <Ionicons name="people-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="groups" options={{ title: 'Groupes', tabBarIcon: ({ color, size }) => <Ionicons name="people-circle-outline" color={color} size={size} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil', tabBarIcon: () => <Avatar name={user?.username || 'Profil'} image={user?.avatar} size={27} /> }} />
    </Tabs>
  );
}
