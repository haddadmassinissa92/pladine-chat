import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { api, getErrorMessage } from '../../src/api/client';
import { Card, Notice } from '../../src/components/ui';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

const idOf = (value) => (typeof value === 'string' ? value : value?._id);

export default function ConversationScreen() {
  const { id, kind, title } = useLocalSearchParams();
  const isGroup = kind === 'group';
  const user = useAuthStore((state) => state.user);
  const socket = useAuthStore((state) => state.socket);
  const c = useTheme();
  const router = useRouter();
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const [messages, setMessages] = useState([]);
  const [groupMemberIds, setGroupMemberIds] = useState([]);
  const [text, setText] = useState('');
  const [image, setImage] = useState(null);
  const [typing, setTyping] = useState('');
  const [busy, setBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const loadMessages = useCallback(async () => {
    setError('');
    try {
      const [response, groupsResponse] = await Promise.all([
        api.get(`/messages/${id}`, { params: { isGroup } }),
        isGroup ? api.get('/groups') : Promise.resolve({ data: [] }),
      ]);
      setMessages(response.data.messages || []);
      if (isGroup) {
        const group = groupsResponse.data.find((entry) => entry._id === id);
        setGroupMemberIds((group?.members || []).map(idOf));
      }
      await api.put(`/messages/read/${id}`, null, { params: { isGroup } });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setBusy(false);
    }
  }, [id, isGroup]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!socket) return undefined;
    const onMessage = (message) => {
      const matches = isGroup
        ? idOf(message.group) === id
        : ((idOf(message.sender) === id && idOf(message.receiver) === user?._id) ||
          (idOf(message.sender) === user?._id && idOf(message.receiver) === id));
      if (matches) {
        setMessages((current) => current.some((item) => item._id === message._id) ? current : [...current, message]);
        if (idOf(message.sender) !== user?._id) {
          api.put(`/messages/read/${id}`, null, { params: { isGroup } }).catch((readError) => setError(getErrorMessage(readError)));
        }
      }
    };
    const onTyping = (data) => {
      if (!isGroup && data.senderId === id) setTyping('écrit…');
      if (isGroup && data.groupId === id) setTyping(`${data.senderName || 'Quelqu’un'} écrit…`);
    };
    const onStopTyping = (data) => {
      if ((!isGroup && data.senderId === id) || (isGroup && data.groupId === id)) setTyping('');
    };
    socket.on('newMessage', onMessage);
    socket.on('userTyping', onTyping);
    socket.on('groupUserTyping', onTyping);
    socket.on('userStopTyping', onStopTyping);
    socket.on('groupUserStopTyping', onStopTyping);
    return () => {
      socket.off('newMessage', onMessage);
      socket.off('userTyping', onTyping);
      socket.off('groupUserTyping', onTyping);
      socket.off('userStopTyping', onStopTyping);
      socket.off('groupUserStopTyping', onStopTyping);
      clearTimeout(typingTimer.current);
    };
  }, [socket, id, isGroup, user?._id]);

  const notifyTyping = (value) => {
    setText(value);
    if (!socket || !user?._id) return;
    if (isGroup) {
      socket.emit('groupTyping', {
        groupId: id,
        senderId: user._id,
        senderName: user.username,
        memberIds: groupMemberIds,
      });
    } else {
      socket.emit('typing', { receiverId: id, senderId: user._id });
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => {
      if (isGroup) socket.emit('groupStopTyping', { groupId: id, senderId: user._id, memberIds: groupMemberIds });
      else socket.emit('stopTyping', { receiverId: id, senderId: user._id });
    }, 900);
  };

  const chooseImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Autorise l’accès aux photos pour envoyer une image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!result.canceled) setImage(result.assets[0]);
  };

  const send = async () => {
    const cleanText = text.trim();
    if (!cleanText && !image) return;
    setSending(true);
    setError('');
    try {
      const form = new FormData();
      if (cleanText) form.append('text', cleanText);
      if (isGroup) form.append('groupId', String(id));
      if (image) {
        form.append('image', {
          uri: image.uri,
          name: image.fileName || `photo-${Date.now()}.jpg`,
          type: image.mimeType || 'image/jpeg',
        });
      }
      const response = await api.post(`/messages/send/${id}`, form);
      setMessages((current) => current.some((item) => item._id === response.data._id) ? current : [...current, response.data]);
      setText('');
      setImage(null);
      socket?.emit(isGroup ? 'groupStopTyping' : 'stopTyping', isGroup
        ? { groupId: id, senderId: user._id, memberIds: groupMemberIds }
        : { receiverId: id, senderId: user._id });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  const renderMessage = ({ item }) => {
    const mine = idOf(item.sender) === user?._id;
    return (
      <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', marginVertical: 4 }}>
        <Card style={{ padding: 11, backgroundColor: mine ? c.accent : c.surface, borderColor: mine ? c.accent : c.border }}>
          {isGroup && !mine ? <Text style={{ color: c.primary, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>{item.sender?.username || 'Membre'}</Text> : null}
          {item.image ? <Image source={{ uri: item.image }} style={{ width: 220, height: 180, borderRadius: 10, marginBottom: item.text ? 8 : 0 }} resizeMode="cover" /> : null}
          {item.text ? <Text style={{ color: c.text, fontSize: 16, lineHeight: 22 }}>{item.text}</Text> : null}
          <Text style={{ color: c.muted, fontSize: 10, textAlign: 'right', marginTop: 5 }}>
            {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {mine && !isGroup ? (item.status === 'read' ? ' · Lu' : ' · Envoyé') : ''}
          </Text>
        </Card>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      <View style={{ minHeight: 60, paddingHorizontal: 14, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
        <Pressable onPress={() => router.back()} accessibilityRole="button"><Ionicons name="arrow-back" size={24} color={c.text} /></Pressable>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: c.text, fontWeight: '800', fontSize: 17 }}>{title || 'Conversation'}</Text>
          {typing ? <Text style={{ color: c.primary, fontSize: 12 }}>{typing}</Text> : null}
        </View>
      </View>
      <Notice>{error}</Notice>
      {busy ? <ActivityIndicator color={c.primary} style={{ flex: 1 }} /> : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item._id}
          renderItem={renderMessage}
          contentContainerStyle={{ padding: 14, flexGrow: 1, justifyContent: messages.length ? 'flex-end' : 'center' }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListEmptyComponent={<Text style={{ color: c.muted, textAlign: 'center' }}>Dis bonjour 👋</Text>}
        />
      )}
      {image ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14 }}>
          <Image source={{ uri: image.uri }} style={{ width: 54, height: 54, borderRadius: 9 }} />
          <Pressable onPress={() => setImage(null)}><Ionicons name="close-circle" size={23} color={c.danger} /></Pressable>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1 }}>
        <Pressable onPress={chooseImage} accessibilityLabel="Joindre une image"><Ionicons name="image-outline" size={25} color={c.primary} style={{ padding: 8 }} /></Pressable>
        <TextInput
          value={text}
          onChangeText={notifyTyping}
          placeholder="Écrire un message…"
          placeholderTextColor={c.muted}
          multiline
          maxLength={2000}
          style={{ flex: 1, maxHeight: 110, minHeight: 42, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: c.bg, color: c.text, fontSize: 16 }}
        />
        <Pressable onPress={send} disabled={sending || (!text.trim() && !image)} accessibilityLabel="Envoyer le message" style={{ width: 43, height: 43, borderRadius: 22, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: sending ? 0.6 : 1 }}>
          {sending ? <ActivityIndicator color={c.onPrimary} size="small" /> : <Ionicons name="send" size={18} color={c.onPrimary} />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
