import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../../src/api/client';
import { fetchAllContacts } from '../../src/api/contacts';
import { conversationPreview } from '../../src/lib/conversationPreview';
import { Avatar, Card, EmptyState, Field, Heading, Notice, Page } from '../../src/components/ui';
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
  const [search, setSearch] = useState('');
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

  const items = [
    ...contacts.map((item) => ({ ...item, kind: 'direct' })),
    ...groups.map((item) => ({ ...item, kind: 'group', username: item.name })),
  ].filter((item) => item.username?.toLowerCase().includes(search.trim().toLowerCase()));
  items.sort((a, b) => new Date(b.lastMessage?.createdAt || b.updatedAt || b.createdAt || 0) - new Date(a.lastMessage?.createdAt || a.updatedAt || a.createdAt || 0));

  const openChat = (item) => router.push({
    pathname: '/conversation/[id]',
    params: { id: item._id, kind: item.kind, title: item.username },
  });

  return (
    <Page style={{ paddingTop: 22 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <View style={{ flex: 1 }}>
          <Heading eyebrow="PLADICHAT" title={`Bonjour${user?.username ? `, ${user.username}` : ''}`} subtitle="Tes conversations, au même endroit." />
        </View>
        <Pressable
          onPress={() => router.push('/(tabs)/contacts')}
          accessibilityRole="button"
          accessibilityLabel="Ajouter un contact"
          style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="person-add-outline" size={21} color={c.primary} />
        </Pressable>
      </View>
      <Field value={search} onChangeText={setSearch} placeholder="Rechercher une conversation" returnKeyType="search" />
      <Notice>{error}</Notice>
      {busy ? <ActivityIndicator color={c.primary} style={{ marginTop: 28 }} /> : (
        <FlatList
          data={items}
          keyExtractor={(item) => `${item.kind}-${item._id}`}
          contentContainerStyle={{ gap: 10, paddingVertical: 14, flexGrow: 1 }}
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
