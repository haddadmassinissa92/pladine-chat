import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../src/api/client';
import { Avatar, Card, EmptyState, Field, Heading, Notice, Page } from '../src/components/ui';
import { useAuthStore } from '../src/store/auth';
import { useTheme } from '../src/theme';

const FILTERS = [
  { value: '', label: 'Tout' },
  { value: 'images', label: 'Images' },
  { value: 'audios', label: 'Vocaux' },
  { value: 'links', label: 'Liens' },
];

export default function GlobalSearchScreen() {
  const c = useTheme();
  const router = useRouter();
  const user = useAuthStore((state) => state.user);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const search = useCallback(async () => {
    const term = query.trim();
    if (!term && !type) {
      requestId.current += 1;
      setResults([]);
      setError('');
      return;
    }
    const currentRequest = ++requestId.current;
    setBusy(true);
    setError('');
    try {
      const response = await api.get('/messages/search-all/global', { params: { ...(term ? { q: term } : {}), ...(type ? { type } : {}) } });
      if (currentRequest === requestId.current) setResults(response.data.results || []);
    } catch (requestError) {
      if (currentRequest === requestId.current) setError(getErrorMessage(requestError));
    } finally {
      if (currentRequest === requestId.current) setBusy(false);
    }
  }, [query, type]);

  useEffect(() => {
    const timer = setTimeout(search, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const openResult = (message) => {
    const group = message.group;
    const senderId = message.sender?._id || message.sender;
    const receiverId = message.receiver?._id || message.receiver;
    const isGroup = Boolean(group?._id || group);
    const conversationId = isGroup ? (group._id || group) : (String(senderId) === String(user?._id) ? receiverId : senderId);
    if (!conversationId) return;
    router.push({
      pathname: '/conversation/[id]',
      params: {
        id: String(conversationId),
        kind: isGroup ? 'group' : 'private',
        title: isGroup ? (group.name || 'Groupe') : (String(senderId) === String(user?._id) ? (message.receiver?.username || 'Conversation') : (message.sender?.username || 'Conversation')),
        jumpAt: message.createdAt,
        messageId: message._id,
      },
    });
  };

  return (
    <Page style={{ paddingTop: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour" style={{ padding: 8 }}>
          <Ionicons name="arrow-back" size={23} color={c.text} />
        </Pressable>
        <View style={{ flex: 1 }}><Heading eyebrow="MESSAGES" title="Recherche globale" subtitle="Retrouve un message dans tes conversations." /></View>
      </View>
      <Field value={query} onChangeText={setQuery} placeholder="Rechercher un mot ou une phrase…" returnKeyType="search" />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 8 }}>
        {FILTERS.map((filter) => {
          const active = type === filter.value;
          return (
            <Pressable key={filter.value} onPress={() => setType(filter.value)} accessibilityRole="button" accessibilityState={{ selected: active }} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, backgroundColor: active ? c.accent : c.surface, borderWidth: 1, borderColor: active ? c.primary : c.border }}>
              <Text style={{ color: active ? c.primary : c.muted, fontWeight: '700', fontSize: 12 }}>{filter.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Notice>{error}</Notice>
      {busy ? <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} /> : null}
      <FlatList
        data={results}
        keyExtractor={(item) => item._id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 9, paddingVertical: 12, flexGrow: 1 }}
        ListEmptyComponent={!busy ? <EmptyState icon="search-outline" title="Aucun résultat" description={query.trim() || type ? 'Essaie un autre terme ou un autre filtre.' : 'Saisis un terme ou choisis un type de contenu.'} /> : null}
        renderItem={({ item }) => {
          const isGroup = Boolean(item.group);
          const title = isGroup ? item.group?.name : (String(item.sender?._id || item.sender) === String(user?._id) ? item.receiver?.username : item.sender?.username);
          const preview = item.text || (item.image ? '📷 Image' : item.audio ? '🎤 Message vocal' : item.linkPreview ? '🔗 Lien' : 'Message');
          return (
            <Card onPress={() => openResult(item)} accessibilityLabel={`Ouvrir le résultat dans ${title || 'la conversation'}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              <Avatar name={title || 'Conversation'} image={!isGroup ? (String(item.sender?._id || item.sender) === String(user?._id) ? item.receiver?.avatar : item.sender?.avatar) : null} group={isGroup} size={42} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: c.text, fontWeight: '800' }}>{title || 'Conversation'}</Text>
                <Text numberOfLines={2} style={{ color: c.muted, fontSize: 13 }}>{preview}</Text>
                <Text style={{ color: c.muted, fontSize: 11 }}>{new Date(item.createdAt).toLocaleString('fr-FR')}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </Card>
          );
        }}
      />
    </Page>
  );
}
