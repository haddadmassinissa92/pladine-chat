import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { api, getErrorMessage } from '../../src/api/client';
import { ActionButton, Avatar, Card, EmptyState, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function ContactsScreen() {
  const socket = useAuthStore((state) => state.socket);
  const c = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [requests, setRequests] = useState([]);
  const [mode, setMode] = useState('discover');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRequests = useCallback(async () => {
    setError('');
    try {
      const response = await api.get('/users/contact-requests');
      setRequests(response.data.requests || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    loadRequests();
    if (!socket) return undefined;
    socket.on('contactRequestReceived', loadRequests);
    return () => socket.off('contactRequestReceived', loadRequests);
  }, [loadRequests, socket]);

  useEffect(() => {
    const search = query.trim();
    if (search.length < 2) {
      setResults([]);
      setBusy(false);
      setError('');
      return undefined;
    }

    let active = true;
    setBusy(true);
    setError('');
    setResults([]);
    const timer = setTimeout(async () => {
      try {
        const response = await api.get('/users/discover', { params: { search } });
        if (active) setResults(response.data.users || []);
      } catch (requestError) {
        if (active) setError(getErrorMessage(requestError));
      } finally {
        if (active) setBusy(false);
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const sendRequest = async (person) => {
    setError('');
    setNotice('');
    try {
      await api.post(`/users/contacts/${person._id}`);
      setResults((current) => current.filter((entry) => entry._id !== person._id));
      setNotice(`Demande envoyée à ${person.username}.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const respond = async (person, action) => {
    setError('');
    try {
      await api.post(`/users/contact-requests/${person._id}/${action}`);
      setRequests((current) => current.filter((entry) => entry._id !== person._id));
      if (action === 'accept') setNotice(`${person.username} a été ajouté à tes contacts.`);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  return (
    <Page style={{ paddingTop: 22 }}>
      <Heading eyebrow="TON RÉSEAU" title="Contacts" subtitle="Trouve des personnes et gère tes demandes." />
      <View style={{ flexDirection: 'row', gap: 4, padding: 4, marginBottom: 14, borderRadius: 14, backgroundColor: c.accent }}>
        {[
          { key: 'discover', label: 'Découvrir' },
          { key: 'requests', label: `Demandes (${requests.length})` },
        ].map((tab) => {
          const selectedTab = mode === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => {
                setMode(tab.key);
                if (tab.key === 'requests') loadRequests();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedTab }}
              style={{
                flex: 1,
                minHeight: 42,
                borderRadius: 11,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selectedTab ? c.surface : 'transparent',
                borderWidth: selectedTab ? 1 : 0,
                borderColor: c.border,
              }}
            >
              <Text style={{ color: selectedTab ? c.primary : c.muted, fontSize: 13, fontWeight: '700' }}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {mode === 'discover' ? (
        <>
          <Field label="Recherche" value={query} onChangeText={setQuery} placeholder="Nom d'utilisateur" returnKeyType="search" />
          {busy ? <ActivityIndicator color={c.primary} style={{ marginTop: 20 }} /> : null}
          <FlatList
            data={results}
            keyExtractor={(item) => item._id}
            contentContainerStyle={{ gap: 10, paddingVertical: 12, flexGrow: 1 }}
            ListEmptyComponent={busy || error ? null : (
              <EmptyState
                icon={query.trim() ? 'search-outline' : 'people-outline'}
                title={query.trim().length === 1 ? 'Recherche trop courte' : query.trim() ? 'Aucun résultat' : 'Trouve tes contacts'}
                description={query.trim().length === 1
                  ? 'Saisis au moins 2 caractères du nom d’utilisateur.'
                  : query.trim()
                    ? 'Essaie un autre nom d’utilisateur.'
                    : 'Saisis au moins 2 caractères du nom d’utilisateur.'}
              />
            )}
            renderItem={({ item }) => (
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar name={item.username} image={item.avatar} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{item.username}</Text>
                </View>
                <ActionButton
                  title="Ajouter"
                  secondary
                  onPress={() => sendRequest(item)}
                  accessibilityLabel={`Envoyer une demande à ${item.username}`}
                />
              </Card>
            )}
          />
        </>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ gap: 10, paddingVertical: 12, flexGrow: 1 }}
          ListEmptyComponent={(
            <EmptyState
              icon="mail-open-outline"
              title="Aucune demande en attente"
              description="Les nouvelles demandes apparaîtront ici."
            />
          )}
          renderItem={({ item }) => (
            <Card>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
                <Avatar name={item.username} image={item.avatar} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{item.username}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <View style={{ flex: 1 }}><ActionButton title="Accepter" onPress={() => respond(item, 'accept')} /></View>
                <View style={{ flex: 1 }}><ActionButton title="Refuser" secondary onPress={() => respond(item, 'decline')} /></View>
              </View>
            </Card>
          )}
        />
      )}
      <Notice>{error}</Notice>
      <Notice tone="success">{notice}</Notice>
    </Page>
  );
}
