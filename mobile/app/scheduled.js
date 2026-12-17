import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api, getErrorMessage } from '../src/api/client';
import { Avatar, Card, EmptyState, Heading, Notice, Page } from '../src/components/ui';
import { useTheme } from '../src/theme';

export default function ScheduledMessagesScreen() {
  const c = useTheme();
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(true);
  const [canceling, setCanceling] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    try {
      const response = await api.get('/messages/scheduled/mine');
      setItems(response.data.scheduled || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const cancel = (item) => {
    Alert.alert('Annuler ce message ?', 'Il ne sera pas envoyé à la date prévue.', [
      { text: 'Conserver', style: 'cancel' },
      { text: 'Annuler le message', style: 'destructive', onPress: async () => {
        setCanceling(item._id);
        setError('');
        try {
          await api.delete(`/messages/scheduled/${item._id}`);
          setItems((current) => current.filter((entry) => entry._id !== item._id));
        } catch (requestError) {
          setError(getErrorMessage(requestError));
        } finally {
          setCanceling(null);
        }
      } },
    ]);
  };

  return (
    <Page style={{ paddingTop: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour" style={{ padding: 8 }}><Ionicons name="arrow-back" size={23} color={c.text} /></Pressable>
        <View style={{ flex: 1 }}><Heading eyebrow="PLANIFICATION" title="Messages programmés" subtitle="Les messages en attente de leur envoi." /></View>
        <Pressable onPress={refresh} accessibilityRole="button" accessibilityLabel="Actualiser" style={{ padding: 8 }}><Ionicons name="refresh" size={21} color={c.primary} /></Pressable>
      </View>
      <Notice>{error}</Notice>
      {busy ? <ActivityIndicator color={c.primary} style={{ marginTop: 24 }} /> : (
        <FlatList
          data={items}
          keyExtractor={(item) => item._id}
          contentContainerStyle={{ gap: 10, paddingVertical: 12, flexGrow: 1 }}
          onRefresh={refresh}
          refreshing={busy}
          ListEmptyComponent={<EmptyState icon="time-outline" title="Aucun message programmé" description="Tu retrouveras ici les messages dont l’envoi est planifié depuis une conversation." />}
          renderItem={({ item }) => {
            const group = item.group;
            const title = group?.name || item.receiver?.username || 'Conversation';
            return (
              <Card style={{ gap: 9 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Avatar name={title} group={Boolean(group)} image={item.receiver?.avatar} size={38} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.text, fontWeight: '800' }}>{title}</Text>
                    <Text style={{ color: c.primary, fontSize: 12, marginTop: 3 }}>{new Date(item.scheduledFor).toLocaleString('fr-FR')}</Text>
                  </View>
                  <Pressable onPress={() => cancel(item)} disabled={canceling === item._id} accessibilityRole="button" accessibilityLabel="Annuler le message programmé" style={{ padding: 8, opacity: canceling === item._id ? 0.5 : 1 }}>
                    {canceling === item._id ? <ActivityIndicator size="small" color={c.danger} /> : <Ionicons name="trash-outline" size={20} color={c.danger} />}
                  </Pressable>
                </View>
                <Text style={{ color: c.text, lineHeight: 21 }}>{item.text}</Text>
              </Card>
            );
          }}
        />
      )}
    </Page>
  );
}
