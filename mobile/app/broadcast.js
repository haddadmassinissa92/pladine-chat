import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { api, getErrorMessage } from '../src/api/client';
import { fetchAllContacts } from '../src/api/contacts';
import { ActionButton, Avatar, Card, EmptyState, Field, Heading, Notice, Page } from '../src/components/ui';
import { useTheme } from '../src/theme';

const STORAGE_KEY = 'pladichat.broadcast-lists.v1';

export default function BroadcastScreen() {
  const router = useRouter();
  const c = useTheme();
  const [contacts, setContacts] = useState([]);
  const [lists, setLists] = useState([]);
  const [selected, setSelected] = useState([]);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [activeList, setActiveList] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const persist = async (next) => { setLists(next); await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next)); };
  const refresh = useCallback(async () => {
    try {
      const [people, rawLists] = await Promise.all([fetchAllContacts(), SecureStore.getItemAsync(STORAGE_KEY)]);
      setContacts(people);
      const parsed = rawLists ? JSON.parse(rawLists) : [];
      setLists(Array.isArray(parsed) ? parsed : []);
    } catch (e) { setError(getErrorMessage(e)); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const toggle = (id) => setSelected((current) => current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  const saveList = async () => {
    if (!name.trim() || selected.length === 0) { setError('Donne un nom à la liste et sélectionne au moins un contact.'); return; }
    const next = [...lists.filter((x) => x.id !== activeList), { id: activeList || `broadcast_${Date.now()}`, name: name.trim(), memberIds: selected }];
    await persist(next); setName(''); setSelected([]); setActiveList(null); setNotice('Liste de diffusion enregistrée.'); setError('');
  };
  const editList = (list) => { setActiveList(list.id); setName(list.name); setSelected(list.memberIds || []); setNotice(''); setError(''); };
  const deleteList = (id) => Alert.alert('Supprimer cette liste ?', 'Les contacts ne seront pas supprimés.', [{ text: 'Annuler', style: 'cancel' }, { text: 'Supprimer', style: 'destructive', onPress: () => persist(lists.filter((x) => x.id !== id)) }]);

  const sendBroadcast = async () => {
    const list = lists.find((x) => x.id === activeList);
    if (!list || !message.trim()) { setError('Choisis une liste et saisis un message.'); return; }
    const targets = (list.memberIds || []).filter((id) => contacts.some((contact) => String(contact._id) === String(id)));
    if (!targets.length) { setError('Aucun contact valide dans cette liste.'); return; }
    setBusy(true); setError(''); setNotice('');
    let sent = 0; const failures = [];
    try {
      for (const contactId of targets) {
        try {
          const body = new FormData();
          body.append('text', message.trim());
          await api.post(`/messages/send/${contactId}`, body, { headers: { 'Content-Type': 'multipart/form-data' } });
          sent += 1;
        } catch (e) { failures.push(e?.response?.data?.message || 'Échec d’envoi'); }
      }
      setNotice(`${sent} message(s) envoyé(s) en privé${failures.length ? ` · ${failures.length} échec(s)` : ''}.`);
      if (sent) setMessage('');
      if (failures.length) setError(failures[0]);
    } finally { setBusy(false); }
  };

  return <Page style={{ padding: 0 }}><ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 14 }} keyboardShouldPersistTaps="handled">
    <Pressable onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}><Ionicons name="arrow-back" size={22} color={c.text} /><Text style={{ color: c.muted, fontWeight: '700' }}>Retour</Text></Pressable>
    <Heading eyebrow="MESSAGES PRIVÉS GROUPÉS" title="Listes de diffusion" subtitle="Envoie le même message à plusieurs contacts. Chaque destinataire le reçoit dans une conversation privée." />
    <Notice>{error}</Notice><Notice tone="success">{notice}</Notice>
    <Card style={{ gap: 11 }}><Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>{activeList ? 'Modifier la liste' : 'Créer une liste'}</Text>
      <Field label="Nom de la liste" value={name} onChangeText={setName} placeholder="Famille, amis…" />
      <Text style={{ color: c.muted, fontWeight: '700', fontSize: 13 }}>Contacts sélectionnés : {selected.length}</Text>
      {contacts.map((person) => { const checked = selected.includes(person._id); return <Pressable key={person._id} onPress={() => toggle(person._id)} style={{ minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 5 }}>
        <Avatar name={person.username} image={person.avatar} size={34} /><Text style={{ flex: 1, color: c.text, fontWeight: '600' }}>{person.username}</Text><Ionicons name={checked ? 'checkbox' : 'square-outline'} size={21} color={checked ? c.primary : c.muted} />
      </Pressable>; })}
      <ActionButton title={activeList ? 'Enregistrer les modifications' : 'Créer la liste'} onPress={saveList} />
      {activeList ? <ActionButton title="Annuler la modification" secondary onPress={() => { setActiveList(null); setName(''); setSelected([]); }} /> : null}
    </Card>
    <View style={{ gap: 9 }}><Text style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>Mes listes</Text>
      {lists.length ? lists.map((list) => <Card key={list.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}><Text style={{ color: c.text, fontWeight: '800' }}>{list.name}</Text><Text style={{ color: c.muted, fontSize: 12 }}>{list.memberIds?.length || 0} destinataire(s)</Text></View>
        <Pressable onPress={() => { editList(list); }} style={{ padding: 7 }}><Ionicons name="create-outline" size={21} color={c.primary} /></Pressable>
        <Pressable onPress={() => deleteList(list.id)} style={{ padding: 7 }}><Ionicons name="trash-outline" size={21} color={c.danger} /></Pressable>
      </Card>) : <EmptyState icon="megaphone-outline" title="Aucune liste" description="Crée une liste pour envoyer un message à plusieurs personnes." />}
    </View>
    <Card style={{ gap: 10 }}><Text style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>Envoyer à une liste</Text>
      <Text style={{ color: c.muted, fontSize: 13 }}>Sélectionne une liste ci-dessus avec le bouton modifier, puis rédige ton message.</Text>
      <Field multiline value={message} onChangeText={setMessage} placeholder="Écris ton message…" />
      <ActionButton title="Envoyer les messages privés" loading={busy} disabled={!activeList || !message.trim()} onPress={sendBroadcast} />
    </Card>
  </ScrollView></Page>;
}
