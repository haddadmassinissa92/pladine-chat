import React, { useEffect, useRef } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useAuthStore } from '../src/store/auth';
import { usePreferencesStore } from '../src/store/preferences';
import { useTheme } from '../src/theme';
import { setPendingIncomingCall } from '../src/calls/state';
import { Alert } from 'react-native';

// Définit le comportement des notifications lorsqu'elles arrivent au premier plan.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export default function RootLayout() {
  // La racine attend le chargement de la session avant d'afficher les routes.
  const ready = useAuthStore((state) => state.ready);
  const bootstrap = useAuthStore((state) => state.bootstrap);
  const hydrateTheme = usePreferencesStore((state) => state.hydrateTheme);
  const user = useAuthStore((state) => state.user);
  const segments = useSegments();
  const router = useRouter();
  const c = useTheme();
  const handledNotificationId = useRef(null);

  // Restaure la session et le thème enregistrés sur l'appareil au démarrage.
  useEffect(() => {
    bootstrap();
    hydrateTheme();
  }, [bootstrap, hydrateTheme]);

  // Empêche l'accès aux onglets sans session et renvoie les comptes connectés vers l'application.
  useEffect(() => {
    if (!ready) return;
    const inAuth = segments[0] === '(auth)';
    if (!user && !inAuth && segments[0] !== 'index') router.replace('/(auth)/login');
    if (user && inAuth) router.replace('/(tabs)');
  }, [ready, user, segments, router]);

  // Les appels entrants sont écoutés à la racine, même lorsque l'utilisateur
  // consulte une autre page de l'application.
  useEffect(() => {
    if (!user || !useAuthStore.getState().socket) return;
    const socket = useAuthStore.getState().socket;
    const onIncomingCall = (call) => {
      setPendingIncomingCall(call);
      Alert.alert(
        call.callType === 'video' ? 'Appel vidéo entrant' : 'Appel audio entrant',
        `${call.callerName || 'Un contact'} t’appelle.`,
        [
          { text: 'Refuser', style: 'destructive', onPress: () => socket.emit('rejectCall', { to: call.from }) },
          { text: 'Répondre', onPress: () => router.push({ pathname: '/call/[id]', params: { id: call.from, type: call.callType || 'audio', incoming: '1', name: call.callerName || 'Contact' } }) },
        ],
      );
    };
    socket.on('incomingCall', onIncomingCall);
    return () => socket.off('incomingCall', onIncomingCall);
  }, [user?._id, router]);

  // Une notification ouverte mène directement à la conversation qu'elle concerne.
  useEffect(() => {
    const openConversation = (response) => {
      if (!ready || !user) return;
      const notification = response.notification.request;
      const data = notification.content.data || {};
      if (typeof data.conversationId !== 'string') return;
      if (notification.identifier === handledNotificationId.current) return;
      handledNotificationId.current = notification.identifier;
      router.push({
        pathname: '/conversation/[id]',
        params: {
          id: data.conversationId,
          kind: data.isGroup ? 'group' : 'private',
          title: typeof data.conversationTitle === 'string' ? data.conversationTitle : 'Conversation',
        },
      });
    };

    const subscription = Notifications.addNotificationResponseReceivedListener(openConversation);
    if (ready && user) {
      Notifications.getLastNotificationResponseAsync()
        .then((response) => {
          if (response) openConversation(response);
        })
        .catch((error) => console.error('Unable to open the notification destination.', error));
    }

    return () => subscription.remove();
  }, [ready, user?._id, router]);

  // Le contenu privé n'est affiché qu'après la vérification initiale de la session.
  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={c.bg === '#0a0a0a' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
    </>
  );
}
