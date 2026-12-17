import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../../src/api/client';
import { ActionButton, Avatar, Card, EmptyState, Field, Heading, Notice, Page } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

export default function GroupDetailsScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const c = useTheme();
  const user = useAuthStore((state) => state.user);
  const [group, setGroup] = useState(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    try {
      const response = await api.get('/groups');
      const found = (response.data || []).find((item) => String(item._id) === String(id));
      setGroup(found || null);
      setName(found?.name || '');
    } catch (e) { setError(getErrorMessage(e)); }
  }, [id]);
  useEffect(() => { refresh(); }, [refresh]);

  const act = async (fn, success) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); await refresh(); setNotice(success); }
    catch (e) { setError(getErrorMessage(e)); }
    finally { setBusy(false); }
  };
  if (!group) return <Page><ActivityIndicator color={c.primary} /><Notice>{error || 'Chargement du groupe…'}</Notice></Page>;

  const myId = String(user?._id || '');
  const creatorId = String(group.createdBy?._id || group.createdBy || '');
  const admins = (group.admins || []).map((x) => String(x?._id || x));
  const isCreator = myId === creatorId;
  const isAdmin = isCreator || admins.includes(myId);
  const members = group.members || [];
  const requests = group.joinRequests || [];

  const confirmDelete = () => Alert.alert('Supprimer le groupe ?', 'Cette action est définitive.', [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Supprimer', style: 'destructive', onPress: () => act(async () => { await api.delete(`/groups/${id}`); router.back(); }, 'Groupe supprimé.') },
  ]);

  return (
    <Page style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 14 }}>
        <Pressable onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 42 }}>
          <Ionicons name="arrow-back" size={22} color={c.text} /><Text style={{ color: c.muted, fontWeight: '700' }}>Retour aux groupes</Text>
        </Pressable>
        <Heading eyebrow="GESTION DE LA COMMUNAUTÉ" title={group.name} subtitle={`${members.length} membre(s) · ${isAdmin ? 'Administration' : 'Membre'}`} />
        <Notice>{error || notice}</Notice>
        {isAdmin ? <Card style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>Informations du groupe</Text>
          <Field label="Nom du groupe" value={name} onChangeText={setName} />
          <ActionButton title="Enregistrer le nom" loading={busy} disabled={!name.trim() || name.trim() === group.name} onPress={() => act(() => api.put(`/groups/rename/${id}`, { name: name.trim() }), 'Nom du groupe modifié.')} />
          <ActionButton secondary title={group.isDiscoverable ? 'Rendre le groupe privé' : 'Rendre le groupe découvrable'} loading={busy} onPress={() => act(() => api.put(`/groups/toggle-discoverable/${id}`), 'Visibilité du groupe mise à jour.')} />
          <Text style={{ color: c.muted, fontSize: 12, lineHeight: 18 }}>{group.isDiscoverable ? 'Le groupe peut être trouvé dans Explorer. Les nouveaux membres doivent être approuvés.' : 'Le groupe est privé et ne figure pas dans Explorer.'}</Text>
        </Card> : null}

        {isCreator && requests.length ? <Card style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>Demandes d’adhésion ({requests.length})</Text>
          {requests.map((person) => <View key={person._id} style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
            <Avatar name={person.username} size={36} /><Text style={{ color: c.text, flex: 1, fontWeight: '600' }}>{person.username}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Accepter ${person.username}`} onPress={() => act(() => api.put(`/groups/approve-join/${id}`, { userId: person._id }), 'Demande acceptée.')}><Ionicons name="checkmark-circle" size={27} color={c.success} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Refuser ${person.username}`} onPress={() => act(() => api.put(`/groups/reject-join/${id}`, { userId: person._id }), 'Demande refusée.')}><Ionicons name="close-circle" size={27} color={c.danger} /></Pressable>
          </View>)}
        </Card> : null}

        <Card style={{ gap: 10 }}>
          <Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>Membres ({members.length})</Text>
          {members.map((person) => {
            const personId = String(person?._id || person);
            const personName = person?.username || 'Membre';
            const personAdmin = admins.includes(personId) || personId === creatorId;
            const canManage = isCreator && personId !== creatorId;
            return <View key={personId} style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 4 }}>
              <Avatar name={personName} size={38} /><View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '700' }}>{personName}</Text><Text style={{ color: c.muted, fontSize: 11 }}>{personId === creatorId ? 'Créateur' : personAdmin ? 'Administrateur' : 'Membre'}</Text></View>
              {canManage ? <>
                <Pressable accessibilityRole="button" accessibilityLabel={personAdmin ? `Retirer les droits administrateur de ${personName}` : `Nommer ${personName} administrateur`} onPress={() => act(() => api.put(`/groups/toggle-admin/${id}`, { memberId: personId }), 'Rôle du membre mis à jour.')} style={{ padding: 5 }}><Ionicons name={personAdmin ? 'shield-checkmark' : 'shield-outline'} size={21} color={c.primary} /></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${personName} du groupe`} onPress={() => Alert.alert('Retirer ce membre ?', `${personName} ne fera plus partie du groupe.`, [{ text: 'Annuler', style: 'cancel' }, { text: 'Retirer', style: 'destructive', onPress: () => act(() => api.put(`/groups/remove-member/${id}`, { memberId: personId }), 'Membre retiré.') }])} style={{ padding: 5 }}><Ionicons name="person-remove-outline" size={21} color={c.danger} /></Pressable>
              </> : null}
            </View>;
          })}
        </Card>
        {isCreator ? <ActionButton title="Supprimer le groupe" destructive secondary onPress={confirmDelete} loading={busy} /> : null}
      </ScrollView>
    </Page>
  );
}
