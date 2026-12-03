import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../../src/api/client';
import { Card, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function ChatsScreen() {
  const user = useAuthStore((state) => state.user);
  const socket = useAuthStore((state) => state.socket);
  const c = useTheme();
  const router = useRouter();
  const [contacts, setContacts] = useState([]);
  const [groups, setGroups] = useState([]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [usersResponse, groupsResponse] = await Promise.all([
        api.get('/users?page=1'),
        api.get('/groups'),
      ]);
      setContacts(usersResponse.data.users || []);
      setGroups(groupsResponse.data || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    if (!socket) return undefined;
    socket.on('newMessage', refresh);
    socket.on('contactRequestAccepted', refresh);
    socket.on('groupUpdated', refresh);
    socket.on('removedFromGroup', refresh);
    return () => {
      socket.off('newMessage', refresh);
      socket.off('contactRequestAccepted', refresh);
      socket.off('groupUpdated', refresh);
      socket.off('removedFromGroup', refresh);
    };
  }, [refresh, socket]);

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
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <Heading title={`Salut ${user?.username || ''}`} subtitle="Tes conversations, au même endroit." />
        <Pressable onPress={() => router.push('/(tabs)/contacts')} accessibilityRole="button">
          <Ionicons name="add-circle" size={34} color={c.primary} />
        </Pressable>
      </View>
      <Field value={search} onChangeText={setSearch} placeholder="Rechercher une conversation" />
      <Notice>{error}</Notice>
      {busy ? <ActivityIndicator color={c.primary} style={{ marginTop: 28 }} /> : (
        <FlatList
          data={items}
          keyExtractor={(item) => `${item.kind}-${item._id}`}
          contentContainerStyle={{ gap: 10, paddingVertical: 14, flexGrow: 1 }}
          refreshing={busy}
          onRefresh={refresh}
          ListEmptyComponent={(
            <Card style={{ marginTop: 12, alignItems: 'center', padding: 22 }}>
              <Ionicons name="chatbubble-ellipses-outline" size={32} color={c.primary} />
              <Text style={{ color: c.text, fontSize: 16, fontWeight: '700', marginTop: 8 }}>Pas encore de conversation</Text>
              <Text style={{ color: c.muted, textAlign: 'center', marginTop: 4 }}>Ajoute un contact ou crée un groupe pour commencer.</Text>
            </Card>
          )}
          renderItem={({ item }) => {
            const preview = item.lastMessage?.text || (item.lastMessage?.image ? '📷 Photo' : 'Commencer une conversation');
            return (
              <Card onPress={() => openChat(item)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={item.kind === 'group' ? 'people' : 'person'} size={22} color={c.primary} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>{item.username}</Text>
                  <Text numberOfLines={1} style={{ color: c.muted }}>{preview}</Text>
                </View>
                {item.unreadCount > 0 ? (
                  <View style={{ minWidth: 24, height: 24, paddingHorizontal: 6, borderRadius: 12, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: c.onPrimary, fontSize: 12, fontWeight: '800' }}>{item.unreadCount}</Text>
                  </View>
                ) : null}
              </Card>
            );
          }}
        />
      )}
    </Page>
  );
}
