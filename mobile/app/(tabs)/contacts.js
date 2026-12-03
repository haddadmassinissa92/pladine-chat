import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../../src/api/client';
import { ActionButton, Card, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useTheme } from '../../src/theme';

export default function ContactsScreen() {
  const c = useTheme();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [requests, setRequests] = useState([]);
  const [mode, setMode] = useState('discover');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadRequests = useCallback(async () => {
    try {
      const response = await api.get('/users/contact-requests');
      setRequests(response.data.requests || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        setResults([]);
        return;
      }
      setBusy(true);
      setError('');
      try {
        const response = await api.get('/users/discover', { params: { search: query.trim() } });
        setResults(response.data.users || []);
      } catch (requestError) {
        setError(getErrorMessage(requestError));
      } finally {
        setBusy(false);
      }
    }, 350);
    return () => clearTimeout(timer);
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
      <Heading title="Contacts" subtitle="Trouve des personnes par nom d'utilisateur ou par e-mail." />
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 8 }}>
        <ActionButton title="Découvrir" secondary={mode !== 'discover'} onPress={() => setMode('discover')} />
        <ActionButton title={`Demandes (${requests.length})`} secondary={mode !== 'requests'} onPress={() => setMode('requests')} />
      </View>
      {mode === 'discover' ? (
        <>
          <Field label="Recherche" value={query} onChangeText={setQuery} placeholder="Nom ou e-mail exact/partiel" />
          {busy ? <ActivityIndicator color={c.primary} style={{ marginTop: 20 }} /> : null}
          <FlatList
            data={results}
            keyExtractor={(item) => item._id}
            contentContainerStyle={{ gap: 10, paddingVertical: 12 }}
            ListEmptyComponent={<Text style={{ color: c.muted, paddingVertical: 18 }}>{query ? 'Aucun résultat.' : 'Saisis un nom pour chercher.'}</Text>}
            renderItem={({ item }) => (
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{item.username}</Text>
                  <Text style={{ color: c.muted, marginTop: 3 }}>{item.email}</Text>
                </View>
                <Pressable onPress={() => sendRequest(item)} accessibilityRole="button">
                  <Ionicons name="person-add" size={23} color={c.primary} />
                </Pressable>
              </Card>
            )}
          />
        </>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ gap: 10, paddingVertical: 12 }}
          ListEmptyComponent={<Text style={{ color: c.muted, paddingVertical: 18 }}>Aucune demande en attente.</Text>}
          renderItem={({ item }) => (
            <Card>
              <Text style={{ color: c.text, fontWeight: '700' }}>{item.username}</Text>
              <Text style={{ color: c.muted }}>{item.email}</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <ActionButton title="Accepter" onPress={() => respond(item, 'accept')} />
                <ActionButton title="Refuser" secondary onPress={() => respond(item, 'decline')} />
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
