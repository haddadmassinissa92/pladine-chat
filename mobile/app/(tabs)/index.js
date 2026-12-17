import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../../src/api/client';
import { fetchAllContacts } from '../../src/api/contacts';
import { conversationPreview } from '../../src/lib/conversationPreview';
import { Avatar, Card, EmptyState, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

function formatConversationTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const isToday = date.toDateString() === today.toDateString();
  return isToday
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { day: '2-digit', month: '2-digit' });
}

export default function ChatsScreen() {
  const user = useAuthStore((state) => state.user);
  const socket = useAuthStore((state) => state.socket);
  const c = useTheme();
  const router = useRouter();
  const [contacts, setContacts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const refreshTimer = useRef(null);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [contactsList, groupsResponse] = await Promise.all([
        fetchAllContacts(),
        api.get('/groups'),
      ]);
      setContacts(contactsList);
      setGroups(groupsResponse.data || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }, []);

  // Plusieurs messages d'affilée ne déclenchent qu'un seul rechargement : chaque
  // rechargement fait travailler le serveur sur tous les contacts
  const scheduleRefresh = useCallback(() => {
    clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(refresh, 700);
  }, [refresh]);

  const pullToRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  useEffect(() => {
    refresh();
    if (!socket) return undefined;
    socket.on('newMessage', scheduleRefresh);
    socket.on('contactRequestAccepted', scheduleRefresh);
    socket.on('groupUpdated', scheduleRefresh);
    socket.on('removedFromGroup', scheduleRefresh);
    return () => {
      clearTimeout(refreshTimer.current);
      socket.off('newMessage', scheduleRefresh);
      socket.off('contactRequestAccepted', scheduleRefresh);
      socket.off('groupUpdated', scheduleRefresh);
      socket.off('removedFromGroup', scheduleRefresh);
    };
  }, [refresh, scheduleRefresh, socket]);

  const sortByActivity = (list) => [...list].sort((a, b) =>
    new Date(b.lastMessage?.createdAt || b.updatedAt || b.createdAt || 0)
      - new Date(a.lastMessage?.createdAt || a.updatedAt || a.createdAt || 0));
  const groupItems = sortByActivity(groups.map((item) => ({ ...item, kind: 'group', username: item.name })));
  const contactItems = sortByActivity(contacts.map((item) => ({ ...item, kind: 'direct' })));
  const items = [
    ...(groupItems.length ? [{ kind: 'section', key: 'groups-section', title: 'Groupes' }, ...groupItems] : []),
    ...(contactItems.length ? [{ kind: 'section', key: 'contacts-section', title: 'Contacts' }, ...contactItems] : []),
  ];

  const openChat = (item) => router.push({
    pathname: '/conversation/[id]',
    params: { id: item._id, kind: item.kind, title: item.username },
  });

  return (
    <Page style={{ paddingTop: 22 }}>
      <View style={{ alignItems: 'center', justifyContent: 'center', paddingTop: 8, paddingBottom: 16 }}>
        <Text style={{ color: c.brand, fontSize: 31, fontWeight: '900', letterSpacing: 0.6 }}>PladiChat</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10, paddingHorizontal: 6 }}>
        <Pressable onPress={() => router.push('/global-search')} accessibilityRole="button" accessibilityLabel="Recherche globale" style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="search-outline" size={21} color={c.primary} />
        </Pressable>
        <Pressable onPress={() => router.push('/scheduled')} accessibilityRole="button" accessibilityLabel="Messages programmés" style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="time-outline" size={21} color={c.primary} />
        </Pressable>
        <Pressable onPress={() => router.push('/broadcast')} accessibilityRole="button" accessibilityLabel="Listes de diffusion" style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="megaphone-outline" size={21} color={c.primary} />
        </Pressable>
        <Pressable onPress={() => router.push('/(tabs)/contacts')} accessibilityRole="button" accessibilityLabel="Ajouter un contact" style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="person-add-outline" size={22} color={c.primary} />
        </Pressable>
      </View>
      <Notice>{error}</Notice>
      {busy ? <ActivityIndicator color={c.primary} style={{ marginTop: 28 }} /> : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.kind === 'section' ? item.key : `${item.kind}-${item._id}`}
          contentContainerStyle={{ gap: 9, paddingVertical: 10, flexGrow: 1 }}
          refreshing={refreshing}
          onRefresh={pullToRefresh}
          ListEmptyComponent={(
            <Card style={{ marginTop: 12, alignItems: 'center', padding: 22 }}>
              <EmptyState
                icon="chatbubble-ellipses-outline"
                title="Pas encore de conversation"
                description="Ajoute un contact ou crée un groupe pour commencer."
              />
            </Card>
          )}
          renderItem={({ item }) => {
            if (item.kind === 'section') return <Text style={{ color: c.primary, fontSize: 17, fontWeight: '800', paddingTop: 8, paddingBottom: 2, paddingHorizontal: 4 }}>{item.title}</Text>;
            const preview = conversationPreview(item.lastMessage);
            const lastActivity = formatConversationTime(item.lastMessage?.createdAt || item.updatedAt || item.createdAt);
            return (
              <Card
                onPress={() => openChat(item)}
                accessibilityLabel={`Ouvrir la conversation ${item.username}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 }}
              >
                <Avatar name={item.username} image={item.avatar} group={item.kind === 'group'} size={48} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>{item.username}</Text>
                  <Text numberOfLines={1} style={{ color: c.muted }}>{preview}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 7 }}>
                  {lastActivity ? <Text style={{ color: c.muted, fontSize: 11 }}>{lastActivity}</Text> : null}
                  {item.unreadCount > 0 ? (
                    <View style={{ minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: c.onPrimary, fontSize: 11, fontWeight: '800' }}>{item.unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
              </Card>
            );
          }}
        />
      )}
    </Page>
  );
}
