import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { ActionButton, Card, Field, Heading, Notice, Page } from '../src/components/ui';
import { useTheme } from '../src/theme';

const KEY = 'pladichat.quick-replies.v1';
const DEFAULTS = ['Bonjour !', 'Je te réponds dès que possible.', 'Merci beaucoup 😊', 'D’accord, à tout à l’heure !'];
export default function QuickRepliesScreen() {
  const c = useTheme(); const router = useRouter();
  const [items, setItems] = useState(DEFAULTS); const [value, setValue] = useState(''); const [error, setError] = useState('');
  useEffect(() => { SecureStore.getItemAsync(KEY).then((raw) => { if (raw) { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) setItems(parsed); } }).catch(() => setError('Impossible de charger les réponses rapides.')); }, []);
  const save = async (next) => { setItems(next); await SecureStore.setItemAsync(KEY, JSON.stringify(next)); };
  const add = async () => { const clean = value.trim(); if (!clean) return; if (items.length >= 30) { setError('Maximum 30 réponses rapides.'); return; } await save([...items, clean]); setValue(''); setError(''); };
  const remove = (index) => Alert.alert('Supprimer cette réponse ?', items[index], [{ text: 'Annuler', style: 'cancel' }, { text: 'Supprimer', style: 'destructive', onPress: () => save(items.filter((_, i) => i !== index)) }]);
  const reset = () => Alert.alert('Réinitialiser ?', 'Les réponses personnalisées seront remplacées par les réponses par défaut.', [{ text: 'Annuler', style: 'cancel' }, { text: 'Réinitialiser', style: 'destructive', onPress: () => save(DEFAULTS) }]);
  return <Page style={{ padding: 18, gap: 14 }}>
    <Pressable onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}><Ionicons name="arrow-back" size={22} color={c.text} /><Text style={{ color: c.muted, fontWeight: '700' }}>Retour</Text></Pressable>
    <Heading eyebrow="GAIN DE TEMPS" title="Réponses rapides" subtitle="Crée des messages courts que tu pourras insérer en un toucher dans tes conversations." />
    <Notice>{error}</Notice>
    <Card style={{ gap: 10 }}><Field label="Nouvelle réponse" value={value} onChangeText={setValue} multiline maxLength={500} placeholder="Écris une réponse réutilisable…" /><ActionButton title="Ajouter la réponse" onPress={add} disabled={!value.trim()} /></Card>
    <ScrollView contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">{items.map((item, index) => <Card key={`${index}-${item}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ color: c.text, flex: 1, lineHeight: 20 }}>{item}</Text><Pressable onPress={() => remove(index)} accessibilityRole="button" accessibilityLabel="Supprimer la réponse rapide" style={{ padding: 7 }}><Ionicons name="trash-outline" size={20} color={c.danger} /></Pressable></Card>)}</ScrollView>
    <ActionButton title="Réinitialiser les réponses" secondary onPress={reset} />
  </Page>;
}
