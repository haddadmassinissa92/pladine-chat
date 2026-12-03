import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../../src/api/client';
import { ActionButton, Card, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useTheme } from '../../src/theme';

export default function GroupsScreen() {
  const c = useTheme();
  const router = useRouter();
  const [groups, setGroups] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [invites, setInvites] = useState([]);
  const [selected, setSelected] = useState([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [groupsRes, contactsRes, invitesRes] = await Promise.all([
        api.get('/groups'),
        api.get('/users?page=1'),
        api.get('/groups/invites/pending'),
      ]);
      setGroups(groupsRes.data || []);
      setContacts(contactsRes.data.users || []);
      setInvites(invitesRes.data.invites || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const togglePerson = (id) => {
    setSelected((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]);
  };

  const createGroup = async () => {
    if (!name.trim()) {
      setError('Saisis un nom pour le groupe.');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const response = await api.post('/groups', { name: name.trim(), members: selected });
      setName('');
      setSelected([]);
      await refresh();
      router.push({
        pathname: '/conversation/[id]',
        params: { id: response.data._id, kind: 'group', title: response.data.name },
      });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setCreating(false);
    }
  };

  const respondInvite = async (group, response) => {
    setError('');
    try {
      await api.put(`/groups/invites/${group.groupId}/respond`, { accept: response === 'accept' });
      await refresh();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  return (
    <Page style={{ paddingTop: 22 }}>
      <Heading title="Groupes" subtitle="Crée un espace de discussion ou accepte une invitation." />
      <Card style={{ gap: 12, marginTop: 4 }}>
        <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Créer un groupe</Text>
        <Field label="Nom du groupe" value={name} onChangeText={setName} autoCapitalize="sentences" />
        <Text style={{ color: c.muted }}>Inviter des contacts (facultatif)</Text>
        <View style={{ maxHeight: 150 }}>
          <FlatList
            data={contacts}
            keyExtractor={(item) => item._id}
            renderItem={({ item }) => {
              const isSelected = selected.includes(item._id);
              return (
                <Pressable onPress={() => togglePerson(item._id)} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
                  <Text style={{ color: c.text }}>{item.username}</Text>
                  <Ionicons name={isSelected ? 'checkbox' : 'square-outline'} size={20} color={c.primary} />
                </Pressable>
              );
            }}
          />
        </View>
        <ActionButton title="Créer le groupe" onPress={createGroup} loading={creating} />
      </Card>
      <Notice>{error}</Notice>
      {invites.length > 0 ? (
        <View style={{ gap: 9, marginTop: 14 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Invitations reçues</Text>
          {invites.map((invite) => (
            <Card key={invite.groupId} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: c.text, flex: 1 }}>{invite.groupName}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pressable onPress={() => respondInvite(invite, 'accept')}><Ionicons name="checkmark-circle" size={27} color={c.success} /></Pressable>
                <Pressable onPress={() => respondInvite(invite, 'decline')}><Ionicons name="close-circle" size={27} color={c.danger} /></Pressable>
              </View>
            </Card>
          ))}
        </View>
      ) : null}
      <Text style={{ color: c.text, fontWeight: '800', fontSize: 17, marginTop: 18, marginBottom: 8 }}>Mes groupes</Text>
      {busy ? <ActivityIndicator color={c.primary} /> : (
        <FlatList
          data={groups}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ gap: 9, paddingBottom: 20 }}
          ListEmptyComponent={<Text style={{ color: c.muted }}>Tu n'as pas encore de groupe.</Text>}
          renderItem={({ item }) => (
            <Card
              onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: item._id, kind: 'group', title: item.name } })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <Ionicons name="people-circle" size={28} color={c.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontWeight: '700' }}>{item.name}</Text>
                <Text numberOfLines={1} style={{ color: c.muted }}>{item.lastMessage?.text || 'Aucun message'}</Text>
              </View>
            </Card>
          )}
        />
      )}
    </Page>
  );
}
