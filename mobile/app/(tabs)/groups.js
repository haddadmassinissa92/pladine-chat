import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../../src/api/client';
import { fetchAllContacts } from '../../src/api/contacts';
import { ActionButton, Avatar, Card, EmptyState, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function GroupsScreen() {
  const socket = useAuthStore((state) => state.socket);
  const c = useTheme();
  const router = useRouter();
  const [groups, setGroups] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [invites, setInvites] = useState([]);
  const [discoverable, setDiscoverable] = useState([]);
  const [selected, setSelected] = useState([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [groupsRes, contactsList, invitesRes, discoverRes] = await Promise.all([
        api.get('/groups'),
        fetchAllContacts(),
        api.get('/groups/invites/pending'),
        api.get('/groups/discoverable/list'),
      ]);
      setGroups(groupsRes.data || []);
      setContacts(contactsList);
      setInvites(invitesRes.data.invites || []);
      setDiscoverable(discoverRes.data || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    if (!socket) return undefined;
    socket.on('groupInviteReceived', refresh);
    socket.on('groupUpdated', refresh);
    return () => {
      socket.off('groupInviteReceived', refresh);
      socket.off('groupUpdated', refresh);
    };
  }, [refresh, socket]);

  const togglePerson = (id) => {
    setSelected((current) => current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]);
  };

  const createGroup = async () => {
    if (creating) return;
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
    <Page style={{ padding: 0 }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingTop: 22, paddingBottom: 28, gap: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        <Heading eyebrow="TES COMMUNAUTÉS" title="Groupes" subtitle="Crée un espace de discussion ou accepte une invitation." />
        <Card style={{ gap: 13 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="people-outline" size={20} color={c.primary} />
            </View>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Créer un groupe</Text>
          </View>
          <Field label="Nom du groupe" value={name} onChangeText={setName} autoCapitalize="sentences" returnKeyType="done" />
          <Text style={{ color: c.muted, fontSize: 13, fontWeight: '600' }}>Inviter des contacts (facultatif)</Text>
          {contacts.length ? (
            <ScrollView nestedScrollEnabled style={{ maxHeight: 176 }} contentContainerStyle={{ gap: 5 }}>
              {contacts.map((person) => {
                const isSelected = selected.includes(person._id);
                return (
                  <Pressable
                    key={person._id}
                    onPress={() => togglePerson(person._id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    style={{
                      minHeight: 48,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingHorizontal: 9,
                      borderRadius: 12,
                      backgroundColor: isSelected ? c.accent : 'transparent',
                    }}
                  >
                    <Avatar name={person.username} image={person.avatar} size={34} />
                    <Text numberOfLines={1} style={{ flex: 1, color: c.text, fontWeight: '600' }}>{person.username}</Text>
                    <Ionicons name={isSelected ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={isSelected ? c.primary : c.muted} />
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <Text style={{ color: c.muted, fontSize: 13 }}>Ajoute d’abord des contacts pour les inviter.</Text>
          )}
          <ActionButton title="Créer le groupe" onPress={createGroup} loading={creating} disabled={!name.trim()} />
        </Card>

        <Notice>{error}</Notice>

        {invites.length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Invitations reçues</Text>
            {invites.map((invite) => (
              <Card key={invite.groupId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar name={invite.groupName} group size={42} />
                <Text numberOfLines={2} style={{ color: c.text, flex: 1, fontWeight: '700' }}>{invite.groupName}</Text>
                <Pressable
                  onPress={() => respondInvite(invite, 'accept')}
                  accessibilityRole="button"
                  accessibilityLabel={`Accepter l'invitation à ${invite.groupName}`}
                  style={{ padding: 5 }}
                >
                  <Ionicons name="checkmark-circle" size={27} color={c.success} />
                </Pressable>
                <Pressable
                  onPress={() => respondInvite(invite, 'decline')}
                  accessibilityRole="button"
                  accessibilityLabel={`Refuser l'invitation à ${invite.groupName}`}
                  style={{ padding: 5 }}
                >
                  <Ionicons name="close-circle" size={27} color={c.danger} />
                </Pressable>
              </Card>
            ))}
          </View>
        ) : null}

        {discoverable.length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Explorer les groupes</Text>
            {discoverable.map((item) => (
              <Card key={item._id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar name={item.name} group size={40} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{item.name}</Text>
                  <Text style={{ color: c.muted, fontSize: 12 }}>{item.memberCount} membre(s)</Text>
                </View>
                <Pressable disabled={item.requestPending} onPress={() => api.post(`/groups/request-join/${item._id}`).then(refresh).catch((e) => setError(getErrorMessage(e)))} style={{ padding: 8 }}>
                  <Text style={{ color: item.requestPending ? c.muted : c.primary, fontWeight: '800', fontSize: 12 }}>{item.requestPending ? 'Demande envoyée' : 'Rejoindre'}</Text>
                </Pressable>
              </Card>
            ))}
          </View>
        ) : null}

        <View style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Mes groupes</Text>
          {busy ? <ActivityIndicator color={c.primary} style={{ paddingVertical: 16 }} /> : groups.length ? (
            groups.map((item) => (
              <Card
                key={item._id}
                onPress={() => router.push({ pathname: '/conversation/[id]', params: { id: item._id, kind: 'group', title: item.name } })}
                accessibilityLabel={`Ouvrir le groupe ${item.name}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
              >
                <Avatar name={item.name} group size={46} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: c.text, fontWeight: '700' }}>{item.name}</Text>
                  <Text numberOfLines={1} style={{ color: c.muted, marginTop: 3 }}>{item.lastMessage?.text || 'Aucun message pour le moment'}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Gérer ${item.name}`} onPress={(event) => { event?.stopPropagation?.(); router.push(`/group/${item._id}`); }} style={{ padding: 7 }}>
                  <Ionicons name="settings-outline" size={20} color={c.primary} />
                </Pressable>
                <Ionicons name="chevron-forward" size={18} color={c.muted} />
              </Card>
            ))
          ) : (
            <EmptyState icon="people-outline" title="Aucun groupe pour le moment" description="Crée ton premier groupe pour discuter à plusieurs." />
          )}
        </View>
      </ScrollView>
    </Page>
  );
}
