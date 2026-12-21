import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { EmojiKeyboard, fr } from 'rn-emoji-keyboard';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { VideoView, useVideoPlayer } from 'expo-video';
import * as SecureStore from 'expo-secure-store';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_URL, api, getErrorMessage } from '../../src/api/client';
import { fetchAllContacts } from '../../src/api/contacts';
import { Avatar, Card, Notice } from '../../src/components/ui';
import MessageTranslation from '../../src/components/MessageTranslation';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';

const idOf = (value) => (typeof value === 'string' ? value : value?._id);
const MAX_VOICE_DURATION_MS = 2 * 60 * 1000;
const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '😡', '👍'];
const CHAT_WALLPAPERS = [
  { label: 'Par défaut', value: 'default' },
  { label: 'Lavande', value: '#f1edff' },
  { label: 'Bleu doux', value: '#e8f3ff' },
  { label: 'Vert doux', value: '#eaf7ef' },
  { label: 'Rose doux', value: '#fff0f3' },
  { label: 'Sable', value: '#f7f1e7' },
];
const reportReasons = [
  { value: 'harassment', label: 'Harcèlement' },
  { value: 'spam', label: 'Spam' },
  { value: 'inappropriate', label: 'Contenu inapproprié' },
  { value: 'other', label: 'Autre' },
];

function AudioMessage({ uri, mine, colors }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const togglePlayback = async () => {
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (status.playing) player.pause();
      else player.play();
    } catch (playbackError) {
      Alert.alert('Lecture audio impossible', getErrorMessage(playbackError));
    }
  };
  return (
    <Pressable
      onPress={togglePlayback}
      accessibilityRole="button"
      accessibilityLabel={status.playing ? 'Mettre le message vocal en pause' : 'Écouter le message vocal'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 170, paddingVertical: 5 }}
    >
      <Ionicons name={status.playing ? 'pause-circle' : 'play-circle'} size={29} color={mine ? colors.onPrimary : colors.primary} />
      <Text style={{ color: mine ? colors.onPrimary : colors.text, fontSize: 14, fontWeight: '700' }}>
        {status.playing ? 'Lecture du message vocal' : 'Message vocal'}
      </Text>
    </Pressable>
  );
}

function VideoAttachment({ uri, mine, colors }) {
  const playableUri = uri.includes('/video/upload/') ? uri.replace('/video/upload/', '/video/upload/f_mp4,vc_h264/') : uri;
  const player = useVideoPlayer({ uri: playableUri, contentType: 'progressive' }, (instance) => { instance.loop = false; });
  const [playError, setPlayError] = useState('');
  return (
    <View style={{ width: 260, marginBottom: 8, overflow: 'hidden', borderRadius: 11, backgroundColor: '#111' }}>
      <VideoView player={player} style={{ width: '100%', height: 190 }} nativeControls contentFit="contain" allowsFullscreen allowsPictureInPicture />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: mine ? 'rgba(255,255,255,0.12)' : colors.background }}>
        <Ionicons name="videocam-outline" size={15} color={mine ? colors.onPrimary : colors.primary} />
        <Text numberOfLines={1} style={{ flex: 1, color: mine ? colors.onPrimary : colors.text, fontSize: 11 }}>Vidéo</Text>
        <Pressable onPress={() => { try { player.play(); setPlayError(''); } catch (error) { setPlayError('Lecture impossible'); } }} accessibilityRole="button" accessibilityLabel="Lire la vidéo" style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, backgroundColor: mine ? 'rgba(255,255,255,0.18)' : colors.accent }}>
          <Text style={{ color: mine ? colors.onPrimary : colors.primary, fontSize: 11, fontWeight: '700' }}>Lire</Text>
        </Pressable>
      </View>
      {playError ? <Text style={{ color: '#dc2626', padding: 6, fontSize: 11 }}>{playError}</Text> : null}
    </View>
  );
}

function getAttachmentKind(attachment) {
  const mime = String(attachment?.mimeType || '').toLowerCase();
  const name = String(attachment?.name || attachment?.filename || '').toLowerCase();
  if (mime.startsWith('video/') || attachment?.kind === 'video' || /\.(mp4|mov|m4v|webm|3gp|mkv)$/.test(name)) return 'video';
  return 'document';
}

const MIME_EXTENSION = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'application/zip': '.zip',
  'application/x-rar-compressed': '.rar',
  'application/vnd.rar': '.rar',
  'application/7z': '.7z',
  'application/x-7z-compressed': '.7z',
  'application/json': '.json',
  'application/rtf': '.rtf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
};

const safeAttachmentFileName = (attachment = {}) => {
  let name = getAttachmentDisplayName(attachment);
  name = name.replace(/[\\/:*?\"<>|]/g, '_').replace(/[. ]+$/, '').trim() || 'document';
  // Garantit que les TXT et autres fichiers ont une extension exploitable.
  if (!/\.[a-z0-9]{1,10}$/i.test(name)) {
    const mime = String(attachment?.mimeType || '').split(';')[0].trim().toLowerCase();
    const extension = MIME_EXTENSION[mime] || '';
    if (extension) name += extension;
  }
  return name;
};

async function downloadAndSaveMessageMedia(message) {
  const attachment = message?.attachment;
  const sourceUrl = attachment?.url || message?.image || message?.audio;
  if (!sourceUrl || !message?._id) {
    Alert.alert('Téléchargement impossible', 'Le lien ou l’identifiant du message est manquant.');
    return;
  }

  try {
    const mimeType = String(
      attachment?.mimeType || (message.image ? 'image/jpeg' : message.audio ? 'audio/mp4' : 'application/octet-stream'),
    ).split(';')[0].trim().toLowerCase();
    let fileName = attachment
      ? safeAttachmentFileName(attachment)
      : message.image
        ? `photo-${Date.now()}${MIME_EXTENSION[mimeType] || '.jpg'}`
        : `audio-${Date.now()}${MIME_EXTENSION[mimeType] || '.m4a'}`;
    fileName = fileName.replace(/[\\/:*?\"<>|]/g, '_').replace(/[. ]+$/, '').trim() || 'piece-jointe';

    const cacheDir = FileSystem.cacheDirectory;
    if (!cacheDir) throw new Error('Le dossier temporaire de téléchargement est indisponible.');
    const downloadUri = `${cacheDir}pladichat-${Date.now()}-${fileName}`;

    // Les documents passent par la route backend authentifiée : elle renvoie
    // le vrai nom du fichier dans Content-Disposition et contrôle l'accès.
    const downloadUrl = attachment
      ? `${API_URL}/messages/download/${message._id}`
      : sourceUrl;
    let headers = {};
    if (attachment) {
      const token = await SecureStore.getItemAsync('pladichat.access-token');
      if (!token) throw new Error('Session expirée : reconnecte-toi puis réessaie.');
      headers = { Authorization: `Bearer ${token}` };
    }
    const result = await FileSystem.downloadAsync(downloadUrl, downloadUri, { headers });
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`Téléchargement refusé (${result.status}).`);
    }

    if (Platform.OS === 'android') {
      // Android n'exige pas MediaLibrary/audio permissions : l'utilisateur
      // choisit lui-même le dossier de destination via Storage Access Framework.
      const folderPermission = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!folderPermission.granted || !folderPermission.directoryUri) {
        Alert.alert('Téléchargement annulé', 'Aucun dossier de destination n’a été choisi.');
        return;
      }
      const nameWithoutExtension = fileName.replace(/\\.[a-z0-9]{1,10}$/i, '') || 'piece-jointe';
      const savedUri = await FileSystem.StorageAccessFramework.createFileAsync(
        folderPermission.directoryUri,
        nameWithoutExtension,
        mimeType,
      );
      const base64 = await FileSystem.readAsStringAsync(result.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await FileSystem.writeAsStringAsync(savedUri, base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      Alert.alert('Téléchargement terminé', `Fichier enregistré : ${fileName}`);
      return;
    }

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(result.uri, {
        mimeType,
        dialogTitle: fileName,
        UTI: 'public.data',
      });
    } else {
      Alert.alert('Fichier téléchargé', `« ${fileName} » est dans le cache de PladiChat, mais le partage/ouverture n'est pas disponible sur cet appareil.`);
    }
  } catch (error) {
    Alert.alert('Téléchargement impossible', error?.message || 'Impossible de télécharger ce fichier. Vérifie ta connexion puis réessaie.');
  }
}

function getAttachmentDisplayName(attachment) {
  const mimeType = String(attachment?.mimeType || '').split(';')[0].trim().toLowerCase();
  let name = String(attachment?.name || attachment?.filename || attachment?.originalName || '').trim();

  // Certains anciens messages n'ont pas de nom enregistré : récupérer le nom depuis l'URL.
  if (!name && attachment?.url) {
    try {
      const pathname = new URL(attachment.url).pathname;
      name = decodeURIComponent(pathname.split('/').filter(Boolean).pop() || '');
    } catch (_) {
      name = String(attachment.url).split('?')[0].split('/').pop() || '';
    }
  }

  // Cloudinary peut fournir un identifiant sans extension ; le MIME permet alors de la retrouver.
  const extension = MIME_EXTENSION[mimeType] || (mimeType.startsWith('video/') ? '.mp4' : '');
  if (!name) name = `document${extension}`;
  else if (!/\.[a-z0-9]{1,8}$/i.test(name) && extension) name += extension;
  return name || 'Document';
}

export default function ConversationScreen() {
  const { id, kind, title, jumpAt, messageId } = useLocalSearchParams();
  const isGroup = kind === 'group';
  const user = useAuthStore((state) => state.user);
  const socket = useAuthStore((state) => state.socket);
  const c = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(audioRecorder);
  const listRef = useRef(null);
  const typingTimer = useRef(null);
  const pendingMessageAction = useRef(null);
  const autoStopTriggered = useRef(false);
  const skipAutoScroll = useRef(false);
  const handledJump = useRef(null);
  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [groupMemberIds, setGroupMemberIds] = useState([]);
  const [text, setText] = useState('');
  const [conversationWallpaper, setConversationWallpaper] = useState('default');
  const [quickReplies, setQuickReplies] = useState(['Bonjour !', 'Je te réponds dès que possible.', 'Merci beaucoup 😊', 'D’accord, à tout à l’heure !']);
  const [quickRepliesVisible, setQuickRepliesVisible] = useState(false);
  const [image, setImage] = useState(null);
  const [documentAttachment, setDocumentAttachment] = useState(null);
  const [audioAttachment, setAudioAttachment] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [selectedMessage, setSelectedMessage] = useState(null);
  const [imagePreviewUri, setImagePreviewUri] = useState(null);
  const [documentPreview, setDocumentPreview] = useState(null);
  const [documentPreviewLoading, setDocumentPreviewLoading] = useState(false);
  const [messageActionPosition, setMessageActionPosition] = useState(null);
  const [showMessageEmojiKeyboard, setShowMessageEmojiKeyboard] = useState(false);
  const [showMessageMenu, setShowMessageMenu] = useState(false);
  const [forwardVisible, setForwardVisible] = useState(false);
  const [forwardTargets, setForwardTargets] = useState({ contacts: [], groups: [] });
  const [forwardSearch, setForwardSearch] = useState('');
  const [forwardError, setForwardError] = useState('');
  const [forwarding, setForwarding] = useState(false);
  const [forwardedToId, setForwardedToId] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = useState(null);
  const [contactBlocked, setContactBlocked] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [reportTargetId, setReportTargetId] = useState(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [typing, setTyping] = useState('');
  const [busy, setBusy] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  useEffect(() => {
    if (!id) return;
    SecureStore.getItemAsync(`pladichat.wallpaper.${id}`).then((value) => setConversationWallpaper(value || 'default')).catch(() => {});
  }, [id]);

  const chooseWallpaper = () => Alert.alert('Fond de conversation', 'Choisis un fond pour cette conversation sur cet appareil.', [
    ...CHAT_WALLPAPERS.map((option) => ({ text: option.label, onPress: async () => {
      setConversationWallpaper(option.value);
      try { if (option.value === 'default') await SecureStore.deleteItemAsync(`pladichat.wallpaper.${id}`); else await SecureStore.setItemAsync(`pladichat.wallpaper.${id}`, option.value); }
      catch { Alert.alert('Erreur', 'Impossible d’enregistrer ce fond.'); }
    } })),
    { text: 'Annuler', style: 'cancel' },
  ]);

  useEffect(() => {
    SecureStore.getItemAsync('pladichat.quick-replies.v1').then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) setQuickReplies(parsed.filter((item) => typeof item === 'string').slice(0, 30));
    }).catch(() => {});
  }, []);

  const loadMessages = useCallback(async () => {
    setError('');
    try {
      const jumpKey = jumpAt && messageId ? `${id}:${messageId}` : null;
      const shouldJump = Boolean(jumpKey && handledJump.current !== jumpKey);
      const [response, groupsResponse] = await Promise.all([
        shouldJump
          ? api.get(`/messages/around-date/${id}`, { params: { isGroup, date: jumpAt } })
          : api.get(`/messages/${id}`, { params: { isGroup } }),
        isGroup ? api.get('/groups') : Promise.resolve({ data: [] }),
      ]);
      const loadedMessages = response.data.messages || [];
      if (shouldJump) {
        handledJump.current = jumpKey;
        skipAutoScroll.current = true;
        setMessages(loadedMessages);
        setHasMore(Boolean(response.data.hasMoreBefore));
        setHighlightedMessageId(messageId);
        const targetIndex = loadedMessages.findIndex((message) => message._id === messageId);
        setTimeout(() => {
          if (targetIndex >= 0) listRef.current?.scrollToIndex({ index: targetIndex, animated: true, viewPosition: 0.5 });
          skipAutoScroll.current = false;
        }, 250);
        setTimeout(() => setHighlightedMessageId(null), 2600);
      } else {
        setMessages(loadedMessages);
        setHasMore(Boolean(response.data.hasMore));
      }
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
  }, [id, isGroup, jumpAt, messageId]);

  // Le serveur renvoie les messages par pages : on charge les plus anciens à la demande
  const loadOlderMessages = async () => {
    if (loadingOlder || !hasMore || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const response = await api.get(`/messages/${id}`, {
        params: { isGroup, before: messages[0].createdAt },
      });
      const older = response.data.messages || [];
      // La liste ne doit pas sauter tout en bas quand on ajoute des messages en haut
      skipAutoScroll.current = true;
      setTimeout(() => { skipAutoScroll.current = false; }, 800);
      setMessages((current) => {
        const known = new Set(current.map((message) => message._id));
        return [...older.filter((message) => !known.has(message._id)), ...current];
      });
      setHasMore(Boolean(response.data.hasMore));
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoadingOlder(false);
    }
  };

  const stopAudioRecording = useCallback(async () => {
    if (!recorderState.isRecording) return;
    await audioRecorder.stop();
    if (audioRecorder.uri) setAudioAttachment({ uri: audioRecorder.uri });
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  }, [audioRecorder, recorderState.isRecording]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!recorderState.isRecording) {
      autoStopTriggered.current = false;
      return;
    }
    if (recorderState.durationMillis < MAX_VOICE_DURATION_MS || autoStopTriggered.current) return;

    autoStopTriggered.current = true;
    stopAudioRecording()
      .then(() => setSuccessNotice('Durée maximale de 2 minutes atteinte. Le message vocal est prêt à envoyer.'))
      .catch((recordError) => setError(getErrorMessage(recordError)));
  }, [recorderState.durationMillis, recorderState.isRecording, stopAudioRecording]);

  useEffect(() => () => {
    if (audioRecorder.isRecording) {
      audioRecorder.stop()
        .then(() => setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }))
        .catch((recordError) => console.error('Unable to stop the voice recording.', recordError));
    }
  }, [audioRecorder]);

  useEffect(() => {
    if (isGroup) return undefined;
    let active = true;
    api.get('/users/blocked-list')
      .then((response) => {
        const blockedUsers = response.data.blockedUsers || [];
        if (active) setContactBlocked(blockedUsers.some((blockedUser) => idOf(blockedUser) === id));
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      });
    return () => {
      active = false;
    };
  }, [id, isGroup]);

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
    const onMessageEdited = (message) => {
      setMessages((current) => current.map((item) => item._id === message._id ? message : item));
    };
    const onMessageDeleted = ({ messageId }) => {
      setMessages((current) => current.filter((item) => item._id !== messageId));
    };
    const onMessageReaction = ({ messageId, reactions }) => {
      setMessages((current) => current.map((item) => item._id === messageId ? { ...item, reactions } : item));
    };
    const onMessagePinned = (message) => {
      setMessages((current) => current.map((item) => item._id === message._id ? message : item));
    };
    const onConversationCleared = (data) => {
      if ((isGroup && data.groupId === id) || (!isGroup && data.senderId === id)) {
        setMessages([]);
      }
    };
    socket.on('newMessage', onMessage);
    socket.on('messageEdited', onMessageEdited);
    socket.on('messageDeleted', onMessageDeleted);
    socket.on('messageReaction', onMessageReaction);
    socket.on('messagePinned', onMessagePinned);
    socket.on('conversationCleared', onConversationCleared);
    socket.on('userTyping', onTyping);
    socket.on('groupUserTyping', onTyping);
    socket.on('userStopTyping', onStopTyping);
    socket.on('groupUserStopTyping', onStopTyping);
    return () => {
      socket.off('newMessage', onMessage);
      socket.off('messageEdited', onMessageEdited);
      socket.off('messageDeleted', onMessageDeleted);
      socket.off('messageReaction', onMessageReaction);
      socket.off('messagePinned', onMessagePinned);
      socket.off('conversationCleared', onConversationCleared);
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
    if (recorderState.isRecording) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('Autorise l’accès à la photothèque pour envoyer une image ou une vidéo.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.8,
    });
    if (!result.canceled) {
      const asset = result.assets[0];
      if (asset.fileSize && asset.fileSize > 25 * 1024 * 1024) {
        setError('La vidéo ou l’image dépasse la limite de 25 Mo.');
        return;
      }
      setImage(asset);
      setDocumentAttachment(null);
      setAudioAttachment(null);
    }
  };

  const chooseDocument = async () => {
    if (recorderState.isRecording || sending) return;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      if (asset.size && asset.size > 25 * 1024 * 1024) {
        setError('Le document dépasse la limite de 25 Mo.');
        return;
      }
      setDocumentAttachment(asset);
      setImage(null);
      setAudioAttachment(null);
      setError('');
    } catch (pickerError) {
      setError(getErrorMessage(pickerError));
    }
  };

  const toggleAudioRecording = async () => {
    setError('');
    try {
      if (recorderState.isRecording) {
        await stopAudioRecording();
        return;
      }

      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setError('Autorise l’accès au microphone pour enregistrer un message vocal.');
        return;
      }
      setImage(null);
      setDocumentAttachment(null);
      setAudioAttachment(null);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
    } catch (recordError) {
      setError(getErrorMessage(recordError));
    }
  };

  const send = async () => {
    const cleanText = text.trim();
    if ((!cleanText && !image && !documentAttachment && !audioAttachment) || recorderState.isRecording) return;
    setSending(true);
    setError('');
    try {
      if (editingMessage) {
        const response = await api.put(`/messages/${editingMessage._id}`, { text: cleanText });
        setMessages((current) => current.map((item) => item._id === editingMessage._id ? response.data : item));
        setText('');
        setEditingMessage(null);
        setSelectedMessage(null);
        return;
      }
      const form = new FormData();
      if (cleanText) form.append('text', cleanText);
      if (replyTo?._id) form.append('replyTo', replyTo._id);
      if (isGroup) form.append('groupId', String(id));
      if (image) {
        const isVideo = image.type === 'video' || String(image.mimeType || '').startsWith('video/');
        form.append(isVideo ? 'file' : 'image', {
          uri: image.uri,
          name: image.fileName || `${isVideo ? 'video' : 'photo'}-${Date.now()}.${isVideo ? 'mp4' : 'jpg'}`,
          type: image.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        });
      }
      if (documentAttachment) {
        form.append('file', {
          uri: documentAttachment.uri,
          name: documentAttachment.name || `document-${Date.now()}`,
          type: documentAttachment.mimeType || 'application/octet-stream',
        });
      }
      if (audioAttachment) {
        form.append('image', {
          uri: audioAttachment.uri,
          name: audioAttachment.uri.split('/').pop() || `voice-${Date.now()}.m4a`,
          type: 'audio/mp4',
        });
      }
      const response = await api.post(`/messages/send/${id}`, form);
      setMessages((current) => current.some((item) => item._id === response.data._id) ? current : [...current, response.data]);
      setText('');
      setImage(null);
      setDocumentAttachment(null);
      setAudioAttachment(null);
      setReplyTo(null);
      setSelectedMessage(null);
      socket?.emit(isGroup ? 'groupStopTyping' : 'stopTyping', isGroup
        ? { groupId: id, senderId: user._id, memberIds: groupMemberIds }
        : { receiverId: id, senderId: user._id });
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  const reactToMessage = async (message, emoji) => {
    setSelectedMessage(null);
    setShowMessageMenu(false);
    setShowMessageEmojiKeyboard(false);
    try {
      const response = await api.put(`/messages/react/${message._id}`, { emoji });
      setMessages((current) => current.map((item) => item._id === message._id
        ? { ...item, reactions: response.data.reactions }
        : item));
    } catch (requestError) {
      Alert.alert('Erreur', getErrorMessage(requestError));
    }
  };

  const deleteMessage = (message) => Alert.alert(
    'Supprimer ce message ?',
    'Cette action est définitive.',
    [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/messages/${message._id}`);
            setMessages((current) => current.filter((item) => item._id !== message._id));
            setSelectedMessage(null);
          } catch (requestError) {
            setError(getErrorMessage(requestError));
          }
        },
      },
    ],
  );

  const searchMessages = async () => {
    const query = searchQuery.trim();
    if (!query) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    setError('');
    try {
      const response = await api.get(`/messages/search/${id}`, { params: { isGroup, q: query } });
      setSearchResults(response.data.results || []);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSearching(false);
    }
  };

  const openSearchResult = async (result) => {
    setError('');
    try {
      const response = await api.get(`/messages/around-date/${id}`, {
        params: { isGroup, date: result.createdAt },
      });
      const nextMessages = response.data.messages || [];
      const targetIndex = nextMessages.findIndex((message) => message._id === result._id);
      setMessages(nextMessages);
      setHighlightedMessageId(result._id);
      setSearchResults(null);
      setSearchOpen(false);
      setSearchQuery('');
      setTimeout(() => {
        if (targetIndex >= 0) {
          listRef.current?.scrollToIndex({ index: targetIndex, animated: true, viewPosition: 0.5 });
        }
      }, 150);
      setTimeout(() => setHighlightedMessageId(null), 2200);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const beginReply = (message) => {
    setReplyTo(message);
    setEditingMessage(null);
    setSelectedMessage(null);
  };

  const beginEdit = (message) => {
    setEditingMessage(message);
    setReplyTo(null);
    setImage(null);
    setDocumentAttachment(null);
    setAudioAttachment(null);
    setText(message.text || '');
    setSelectedMessage(null);
  };

  const closeMessageActions = () => {
    setSelectedMessage(null);
    setShowMessageMenu(false);
    setShowMessageEmojiKeyboard(false);
  };

  const openMessageEmojiPicker = () => {
    if (!selectedMessage) return;
    setShowMessageMenu(false);
    setShowMessageEmojiKeyboard(true);
  };

  const handleMessageEmojiSelected = ({ emoji }) => {
    const message = selectedMessage;
    closeMessageActions();
    if (message) reactToMessage(message, emoji);
  };

  const toggleMessagePin = async (message) => {
    try {
      const response = await api.put(`/messages/pin/${message._id}`);
      setMessages((current) => current.map((item) => item._id === message._id ? response.data : item));
      closeMessageActions();
    } catch (requestError) {
      Alert.alert('Erreur', getErrorMessage(requestError));
    }
  };

  const reportMessage = (message) => {
    const senderId = idOf(message.sender);
    if (!senderId || senderId === user?._id) return;
    setReportTargetId(senderId);
    setReportReason('');
    setReportDetails(`Message signalé (${message._id}). ${(message.text || 'Pièce jointe').slice(0, 350)}`);
    closeMessageActions();
    setReportVisible(true);
  };

  const openForwardMessage = async () => {
    if (!selectedMessage) return;
    setForwardError('');
    try {
      const [contacts, groupsResponse] = await Promise.all([
        fetchAllContacts(),
        api.get('/groups'),
      ]);
      setForwardTargets({ contacts, groups: groupsResponse.data || [] });
      setForwardSearch('');
      setForwardedToId(null);
      setForwardVisible(true);
      setShowMessageMenu(false);
    } catch (requestError) {
      Alert.alert('Erreur', getErrorMessage(requestError));
    }
  };

  const forwardSelectedMessage = async (target, isTargetGroup) => {
    if (!selectedMessage || forwarding) return;
    setForwarding(true);
    setForwardError('');
    try {
      const form = new FormData();
      if (selectedMessage.text) form.append('text', selectedMessage.text);
      // Le backend attend l'ID du message source et vérifie que l'utilisateur
      // en est un participant. Il ne faut pas lui envoyer directement une URL.
      if (selectedMessage.image) form.append('forwardedImageMessageId', selectedMessage._id);
      if (selectedMessage.audio) form.append('forwardedAudioMessageId', selectedMessage._id);
      if (selectedMessage.attachment?.url) form.append('forwardedAttachmentMessageId', selectedMessage._id);
      if (isTargetGroup) form.append('groupId', target._id);
      await api.post(`/messages/send/${target._id}`, form);
      setForwardedToId(target._id);
    } catch (requestError) {
      setForwardError(getErrorMessage(requestError));
    } finally {
      setForwarding(false);
    }
  };

  const toggleBlock = async () => {
    try {
      const response = await api.put(`/users/block/${id}`);
      setContactBlocked(response.data.blocked);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  };

  const manageContact = () => Alert.alert(
    'Actions du contact',
    contactBlocked ? 'Ce contact est actuellement bloqué.' : 'Gère la sécurité de cette conversation.',
    [
      {
        text: 'Signaler',
        onPress: () => {
          setReportTargetId(null);
          setReportReason('');
          setReportDetails('');
          setReportVisible(true);
        },
      },
      {
        text: contactBlocked ? 'Débloquer' : 'Bloquer',
        style: contactBlocked ? 'default' : 'destructive',
        onPress: toggleBlock,
      },
      { text: 'Annuler', style: 'cancel' },
    ],
  );

  const submitReport = async () => {
    if (!reportReason || reportBusy) return;
    setReportBusy(true);
    setError('');
    setSuccessNotice('');
    try {
      await api.post(`/users/report/${reportTargetId || id}`, {
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportVisible(false);
      setReportReason('');
      setReportDetails('');
      setReportTargetId(null);
      setSuccessNotice('Merci. Ton signalement a été transmis pour examen.');
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setReportBusy(false);
    }
  };

  const openDocumentPreview = async (message) => {
    const attachment = message?.attachment;
    if (!attachment?.url) return;
    const name = getAttachmentDisplayName(attachment);
    const mime = String(attachment.mimeType || '').split(';')[0].toLowerCase();
    const extension = name.split('.').pop()?.toLowerCase() || '';
    const isText = mime.startsWith('text/') || ['txt', 'csv', 'json', 'xml', 'md', 'log'].includes(extension);
    setDocumentPreview({ name, content: '', unsupported: !isText });
    if (!isText) return;
    setDocumentPreviewLoading(true);
    try {
      const response = await fetch(attachment.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const content = await response.text();
      setDocumentPreview({ name, content, unsupported: false });
    } catch (error) {
      setDocumentPreview({ name, content: 'Impossible de charger cet aperçu. Tu peux télécharger le fichier.', unsupported: false });
    } finally {
      setDocumentPreviewLoading(false);
    }
  };

  const renderMessage = ({ item }) => {
    const mine = idOf(item.sender) === user?._id;
    const reactions = item.reactions || [];
    const reactionCounts = reactions.reduce((counts, reaction) => {
      counts[reaction.emoji] = (counts[reaction.emoji] || 0) + 1;
      return counts;
    }, {});
    return (
      <Pressable
        onPressIn={() => {
          pendingMessageAction.current = null;
        }}
        onLongPress={(event) => {
          pendingMessageAction.current = {
            message: item,
            position: {
              x: event.nativeEvent.pageX,
              y: event.nativeEvent.pageY,
            },
          };
        }}
        onPressOut={() => {
          const pendingAction = pendingMessageAction.current;
          if (!pendingAction) return;
          pendingMessageAction.current = null;
          setSelectedMessage(pendingAction.message);
          setMessageActionPosition(pendingAction.position);
        }}
        delayLongPress={300}
        accessibilityRole="button"
        accessibilityLabel={`Message de ${mine ? 'toi' : item.sender?.username || 'un membre'}. Appuie longuement pour les actions.`}
        style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', marginVertical: 4 }}
      >
        <Card style={{ padding: 11, backgroundColor: mine ? c.primary : c.surface, borderColor: highlightedMessageId === item._id ? c.brand : mine ? c.primary : c.border, borderWidth: highlightedMessageId === item._id ? 2 : 1 }}>
          {item.pinnedAt ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 5 }}>
              <Ionicons name="pin" size={12} color={mine ? c.onPrimary : c.primary} />
              <Text style={{ color: mine ? c.onPrimary : c.primary, fontSize: 11, fontWeight: '700' }}>Épinglé</Text>
            </View>
          ) : null}
          {isGroup && !mine ? <Text style={{ color: c.primary, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>{item.sender?.username || 'Membre'}</Text> : null}
          {item.replyTo ? (() => {
            const quoted = item.replyTo;
            const quotedAttachmentKind = getAttachmentKind(quoted.attachment);
            const kind = quoted.attachment?.url ? quotedAttachmentKind : String(quoted.attachment?.kind || '').toLowerCase();
            const quotedUrl = quoted.linkPreview?.url || quoted.text?.match(/https?:\/\/[^\s]+/i)?.[0];
            const type = quoted.image ? 'image' : kind === 'video' ? 'video' : (quoted.audio || kind === 'audio') ? 'audio' : kind === 'document' ? 'document' : (quoted.linkPreview || quotedUrl) ? 'link' : null;
            const iconNames = { image: 'image-outline', video: 'videocam-outline', audio: 'mic-outline', document: 'document-text-outline', link: 'link-outline' };
            const labels = { image: 'Photo', video: 'Vidéo', audio: 'Message vocal', document: 'Document', link: 'Lien' };
            const detail = quoted.attachment?.name || quoted.linkPreview?.title || quotedUrl || quoted.text || 'Message indisponible';
            return <View style={{ borderLeftWidth: 3, borderLeftColor: mine ? c.onPrimary : c.primary, paddingLeft: 8, marginBottom: 7 }}>
              <Text style={{ color: mine ? c.onPrimary : c.primary, fontSize: 11, fontWeight: '700' }}>Réponse à</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                {type ? <Ionicons name={iconNames[type]} size={15} color={mine ? c.onPrimary : c.primary} /> : null}
                <Text numberOfLines={2} style={{ flex: 1, color: mine ? c.onPrimary : c.muted, fontSize: 12 }}>{type ? `${labels[type]} · ${type === 'image' || type === 'audio' ? '' : detail}` : detail}</Text>
              </View>
            </View>;
          })() : null}
          {item.image ? <Pressable onPress={() => setImagePreviewUri(item.image)} accessibilityRole="imagebutton" accessibilityLabel="Afficher la photo en plein écran"><Image source={{ uri: item.image }} style={{ width: 220, height: 180, borderRadius: 10, marginBottom: item.text ? 8 : 0 }} resizeMode="cover" /></Pressable> : null}
          {item.audio ? <AudioMessage uri={item.audio} mine={mine} colors={c} /> : null}
          {item.attachment?.url ? (getAttachmentKind(item.attachment) === 'video' ? (
            <VideoAttachment uri={item.attachment.url} mine={mine} colors={c} />
          ) : (
            <View style={{ width: 250, flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 11, backgroundColor: mine ? 'rgba(255,255,255,0.14)' : c.background, borderWidth: 1, borderColor: mine ? 'rgba(255,255,255,0.2)' : c.border, marginBottom: item.text ? 8 : 0 }}>
              <View style={{ width: 38, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? 'rgba(255,255,255,0.16)' : c.surface }}><Ionicons name="document-text" size={23} color={mine ? c.onPrimary : c.primary} /></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={{ color: mine ? c.onPrimary : c.text, fontWeight: '700', fontSize: 12 }}>{getAttachmentDisplayName(item.attachment)}</Text>
                <Text style={{ color: mine ? c.onPrimary : c.muted, fontSize: 10, marginTop: 3 }}>{item.attachment.mimeType || 'Fichier'}</Text>
                <View style={{ flexDirection: 'row', gap: 12, marginTop: 6 }}>
                  <Pressable onPress={() => openDocumentPreview(item)}><Text style={{ color: mine ? c.onPrimary : c.primary, fontSize: 11, fontWeight: '800' }}>Aperçu</Text></Pressable>
                  <Pressable onPress={() => downloadAndSaveMessageMedia(item)}><Text style={{ color: mine ? c.onPrimary : c.primary, fontSize: 11, fontWeight: '800' }}>Télécharger</Text></Pressable>
                </View>
              </View>
            </View>
          )) : null}          {item.text ? <Text style={{ color: mine ? c.onPrimary : c.text, fontSize: 16, lineHeight: 22 }}>{item.text}</Text> : null}
          {item.text ? <MessageTranslation messageId={item._id} mine={mine} colors={c} /> : null}
          {Object.keys(reactionCounts).length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 7 }}>
              {Object.entries(reactionCounts).map(([emoji, count]) => (
                <Pressable
                  key={emoji}
                  onPress={() => reactToMessage(item, emoji)}
                  accessibilityRole="button"
                  accessibilityLabel={`${count} réaction${count > 1 ? 's' : ''} ${emoji}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 12, backgroundColor: mine ? 'rgba(255,255,255,0.2)' : c.accent }}
                >
                  <Text style={{ fontSize: 13 }}>{emoji}</Text>
                  <Text style={{ color: mine ? c.onPrimary : c.text, fontSize: 11 }}>{count}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text style={{ color: mine ? c.onPrimary : c.muted, opacity: mine ? 0.8 : 1, fontSize: 10, textAlign: 'right', marginTop: 5 }}>
            {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {item.edited ? ' · Modifié' : ''}
            {mine && !isGroup ? (item.status === 'read' ? ' · Lu' : ' · Envoyé') : ''}
          </Text>
        </Card>
      </Pressable>
    );
  };

  const renderSearchResult = ({ item }) => (
    <Pressable
      onPress={() => openSearchResult(item)}
      accessibilityRole="button"
      style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border }}
    >
      <Text numberOfLines={2} style={{ color: c.text, fontSize: 15 }}>{item.text}</Text>
      <Text style={{ color: c.muted, fontSize: 11, marginTop: 5 }}>
        {item.sender?.username || 'Message'} · {new Date(item.createdAt).toLocaleDateString()}
      </Text>
    </Pressable>
  );

  const sendDisabled = sending || recorderState.isRecording || (!text.trim() && !image && !documentAttachment && !audioAttachment);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: c.bg }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <View style={{ minHeight: 62, paddingHorizontal: 15, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Retour" style={{ padding: 4 }}>
            <Ionicons name="arrow-back" size={23} color={c.text} />
          </Pressable>
          <Avatar name={title || 'Conversation'} group={isGroup} size={40} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: c.text, fontWeight: '800', fontSize: 16 }}>{title || 'Conversation'}</Text>
            {typing ? <Text style={{ color: c.primary, fontSize: 12, marginTop: 2 }}>{typing}</Text> : null}
          </View>
          {!isGroup ? <>
            <Pressable onPress={() => router.push({ pathname: '/call/[id]', params: { id, type: 'audio', name: title || 'Contact' } })} accessibilityRole="button" accessibilityLabel="Appel audio" style={{ padding: 7 }}>
              <Ionicons name="call-outline" size={21} color={c.primary} />
            </Pressable>
            <Pressable onPress={() => router.push({ pathname: '/call/[id]', params: { id, type: 'video', name: title || 'Contact' } })} accessibilityRole="button" accessibilityLabel="Appel vidéo" style={{ padding: 7 }}>
              <Ionicons name="videocam-outline" size={22} color={c.primary} />
            </Pressable>
          </> : null}
          <Pressable onPress={chooseWallpaper} accessibilityRole="button" accessibilityLabel="Changer le fond de conversation" style={{ padding: 7 }}>
            <Ionicons name="color-palette-outline" size={21} color={c.text} />
          </Pressable>
          <Pressable
            onPress={() => {
              setSearchOpen((open) => !open);
              setSearchResults(null);
              setSearchQuery('');
            }}
            accessibilityRole="button"
            accessibilityLabel="Rechercher dans la conversation"
            style={{ padding: 7 }}
          >
            <Ionicons name="search-outline" size={21} color={c.text} />
          </Pressable>
          {!isGroup ? (
            <Pressable
              onPress={manageContact}
              accessibilityRole="button"
              accessibilityLabel={contactBlocked ? 'Débloquer ce contact' : 'Bloquer ce contact'}
              style={{ padding: 7 }}
            >
              <Ionicons name="ellipsis-vertical" size={20} color={c.text} />
            </Pressable>
          ) : null}
        </View>
        {searchOpen ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border }}>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              onSubmitEditing={searchMessages}
              returnKeyType="search"
              placeholder="Rechercher un message"
              placeholderTextColor={c.muted}
              accessibilityLabel="Rechercher un message"
              style={{ flex: 1, height: 42, borderRadius: 12, paddingHorizontal: 12, backgroundColor: c.bg, color: c.text }}
            />
            <Pressable onPress={searchMessages} disabled={searching} accessibilityRole="button" accessibilityLabel="Lancer la recherche" style={{ padding: 8 }}>
              {searching ? <ActivityIndicator size="small" color={c.primary} /> : <Ionicons name="search" size={21} color={c.primary} />}
            </Pressable>
          </View>
        ) : null}
        <Notice>{error}</Notice>
        <Notice tone="success">{successNotice}</Notice>
        {busy ? <ActivityIndicator color={c.primary} style={{ flex: 1 }} /> : (
          <FlatList
            ref={listRef}
            style={{ backgroundColor: conversationWallpaper === 'default' ? c.bg : conversationWallpaper }}
            data={searchResults === null ? messages : searchResults}
            keyExtractor={(item) => item._id}
            renderItem={searchResults === null ? renderMessage : renderSearchResult}
            contentContainerStyle={{ padding: 14, flexGrow: 1, justifyContent: (searchResults === null ? messages : searchResults).length ? 'flex-end' : 'center' }}
            onContentSizeChange={() => {
              if (searchResults === null && !skipAutoScroll.current) listRef.current?.scrollToEnd({ animated: false });
            }}
            maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
            ListHeaderComponent={searchResults === null && hasMore ? (
              <Pressable
                onPress={loadOlderMessages}
                disabled={loadingOlder}
                accessibilityRole="button"
                accessibilityLabel="Charger les messages précédents"
                style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, marginBottom: 10 }}
              >
                {loadingOlder
                  ? <ActivityIndicator color={c.primary} />
                  : <Text style={{ color: c.primary, fontWeight: '700' }}>Charger les messages précédents</Text>}
              </Pressable>
            ) : null}
            onScrollToIndexFailed={({ index }) => setTimeout(() => listRef.current?.scrollToIndex({ index, animated: true }), 200)}
            ListEmptyComponent={<Text style={{ color: c.muted, textAlign: 'center' }}>{searchResults === null ? 'Dis bonjour 👋' : 'Aucun résultat trouvé.'}</Text>}
          />
        )}
        {replyTo || editingMessage ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 7, backgroundColor: c.surface }}>
            <View style={{ flex: 1, borderLeftWidth: 3, borderLeftColor: editingMessage ? c.brand : c.primary, paddingLeft: 8 }}>
              <Text style={{ color: editingMessage ? c.brand : c.primary, fontSize: 11, fontWeight: '700' }}>{editingMessage ? 'Modifier le message' : 'Réponse à'}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Ionicons name={replyTo?.image ? 'image-outline' : replyTo?.audio ? 'mic-outline' : replyTo?.attachment?.kind === 'video' ? 'videocam-outline' : replyTo?.attachment ? 'document-text-outline' : 'chatbubble-outline'} size={15} color={c.muted} /><Text numberOfLines={1} style={{ color: c.muted, fontSize: 12, flex: 1 }}>{editingMessage?.text || replyTo?.attachment?.name || replyTo?.text || (replyTo?.image ? 'Photo' : replyTo?.audio ? 'Message vocal' : replyTo?.attachment?.kind === 'video' ? 'Vidéo' : 'Pièce jointe')}</Text></View>
            </View>
            <Pressable
              onPress={() => {
                setReplyTo(null);
                setEditingMessage(null);
                setText('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Annuler la réponse ou modification"
            >
              <Ionicons name="close-circle" size={22} color={c.muted} />
            </Pressable>
          </View>
        ) : null}
        {image && !editingMessage ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 6 }}>
            {image.type === 'video' || String(image.mimeType || '').startsWith('video/')
              ? <View style={{ width: 54, height: 54, borderRadius: 11, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="videocam-outline" size={25} color={c.primary} /></View>
              : <Image source={{ uri: image.uri }} style={{ width: 54, height: 54, borderRadius: 11 }} />}
            <Text numberOfLines={1} style={{ flex: 1, color: c.muted, fontSize: 12 }}>{image.fileName || (image.type === 'video' ? 'Vidéo sélectionnée' : 'Image sélectionnée')}</Text>
            <Pressable onPress={() => setImage(null)} accessibilityRole="button" accessibilityLabel="Retirer la pièce jointe">
              <Ionicons name="close-circle" size={23} color={c.danger} />
            </Pressable>
          </View>
        ) : null}
        {documentAttachment && !editingMessage ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, paddingVertical: 8 }}>
            <View style={{ width: 46, height: 46, borderRadius: 10, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="document-text-outline" size={23} color={c.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', fontSize: 12 }}>{documentAttachment.name || 'Document sélectionné'}</Text>
              <Text style={{ color: c.muted, fontSize: 11, marginTop: 3 }}>{documentAttachment.size ? `${(documentAttachment.size / 1024 / 1024).toFixed(2)} Mo` : documentAttachment.mimeType || 'Document'}</Text>
            </View>
            <Pressable onPress={() => setDocumentAttachment(null)} accessibilityRole="button" accessibilityLabel="Retirer le document">
              <Ionicons name="close-circle" size={23} color={c.danger} />
            </Pressable>
          </View>
        ) : null}
        {audioAttachment && !editingMessage ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8 }}>
            <Ionicons name="mic" size={22} color={c.primary} />
            <Text style={{ flex: 1, color: c.text }}>Message vocal prêt à envoyer</Text>
            <Pressable onPress={() => setAudioAttachment(null)} accessibilityRole="button" accessibilityLabel="Retirer le message vocal">
              <Ionicons name="close-circle" size={23} color={c.danger} />
            </Pressable>
          </View>
        ) : null}
        {recorderState.isRecording ? (
          <Text style={{ color: c.danger, paddingHorizontal: 18, paddingBottom: 5 }}>
            Enregistrement vocal {Math.floor(recorderState.durationMillis / 60000)}:{String(Math.floor(recorderState.durationMillis / 1000) % 60).padStart(2, '0')} — appuie sur stop pour terminer (max. 2 min).
          </Text>
        ) : null}
        {!editingMessage && quickReplies.length > 0 ? (
          <View style={{ backgroundColor: c.surface, paddingHorizontal: 12, paddingTop: 7 }}>
            <Pressable onPress={() => setQuickRepliesVisible((value) => !value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5 }}>
              <Ionicons name="flash-outline" size={16} color={c.primary} />
              <Text style={{ color: c.primary, fontSize: 12, fontWeight: '700' }}>Réponses rapides</Text>
              <Ionicons name={quickRepliesVisible ? 'chevron-up' : 'chevron-down'} size={15} color={c.primary} />
              <Pressable onPress={() => router.push('/quick-replies')} style={{ marginLeft: 'auto', paddingHorizontal: 6 }}><Text style={{ color: c.muted, fontSize: 11 }}>Gérer</Text></Pressable>
            </Pressable>
            {quickRepliesVisible ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingBottom: 8 }}>{quickReplies.map((reply, index) => <Pressable key={`${index}-${reply}`} onPress={() => { setText(reply); setQuickRepliesVisible(false); }} style={{ backgroundColor: c.accent, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7, maxWidth: '100%' }}><Text numberOfLines={2} style={{ color: c.primary, fontSize: 12, fontWeight: '600' }}>{reply}</Text></Pressable>)}</View> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: 1 }}>
          {!editingMessage ? (
            <Pressable
              onPress={chooseImage}
              disabled={sending || recorderState.isRecording || Boolean(audioAttachment) || Boolean(documentAttachment)}
              accessibilityRole="button"
              accessibilityLabel="Joindre une image ou une vidéo"
              style={{ padding: 8, opacity: sending || recorderState.isRecording || audioAttachment || documentAttachment ? 0.45 : 1 }}
            >
              <Ionicons name="image-outline" size={23} color={c.primary} />
            </Pressable>
          ) : null}
          {!editingMessage ? (
            <Pressable
              onPress={chooseDocument}
              disabled={sending || recorderState.isRecording || Boolean(image) || Boolean(audioAttachment)}
              accessibilityRole="button"
              accessibilityLabel="Joindre un document"
              style={{ padding: 8, opacity: sending || recorderState.isRecording || image || audioAttachment ? 0.45 : 1 }}
            >
              <Ionicons name="attach-outline" size={24} color={c.primary} />
            </Pressable>
          ) : null}
          {!editingMessage ? (
            <Pressable
              onPress={toggleAudioRecording}
              disabled={sending || Boolean(image) || Boolean(documentAttachment) || Boolean(audioAttachment)}
              accessibilityRole="button"
              accessibilityLabel={recorderState.isRecording ? 'Arrêter l’enregistrement vocal' : 'Enregistrer un message vocal'}
              style={{ padding: 8, opacity: sending || image || documentAttachment || audioAttachment ? 0.45 : 1 }}
            >
              <Ionicons name={recorderState.isRecording ? 'stop-circle' : 'mic-outline'} size={24} color={recorderState.isRecording ? c.danger : c.primary} />
            </Pressable>
          ) : null}
          <TextInput
            value={text}
            onChangeText={notifyTyping}
            placeholder={editingMessage ? 'Modifier le message…' : 'Écrire un message…'}
            placeholderTextColor={c.muted}
            accessibilityLabel="Écrire un message"
            multiline
            maxLength={2000}
            style={{ flex: 1, maxHeight: 110, minHeight: 44, borderWidth: 1, borderColor: c.border, borderRadius: 17, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: c.bg, color: c.text, fontSize: 16 }}
          />
          <Pressable
            onPress={send}
            disabled={sendDisabled}
            accessibilityRole="button"
            accessibilityLabel="Envoyer le message"
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: sendDisabled ? 0.55 : 1 }}
          >
            {sending ? <ActivityIndicator color={c.onPrimary} size="small" /> : <Ionicons name="send" size={18} color={c.onPrimary} />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
      <Modal visible={Boolean(documentPreview)} animationType="slide" onRequestClose={() => setDocumentPreview(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
          <View style={{ minHeight: 54, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: c.border }}>
            <Text numberOfLines={1} style={{ flex: 1, color: c.text, fontWeight: '800', fontSize: 15 }}>{documentPreview?.name || 'Aperçu'}</Text>
            <Pressable onPress={() => setDocumentPreview(null)} accessibilityRole="button" accessibilityLabel="Fermer l'aperçu"><Ionicons name="close" size={26} color={c.text} /></Pressable>
          </View>
          {documentPreviewLoading ? <ActivityIndicator style={{ marginTop: 30 }} color={c.primary} /> : documentPreview?.unsupported ? <View style={{ padding: 20 }}><Text style={{ color: c.text, fontSize: 15, lineHeight: 22 }}>L'aperçu intégré de ce format (PDF ou document Office) nécessite un lecteur natif supplémentaire. Le téléchargement reste disponible.</Text></View> : <FlatList data={[documentPreview?.content || '']} keyExtractor={(_, index) => String(index)} renderItem={({ item: content }) => <Text selectable style={{ color: c.text, padding: 16, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 13, lineHeight: 19 }}>{content}</Text>} />}
        </SafeAreaView>
      </Modal>

      <Modal visible={Boolean(imagePreviewUri)} transparent animationType="fade" onRequestClose={() => setImagePreviewUri(null)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.97)', justifyContent: 'center', alignItems: 'center' }}>
          <Pressable onPress={() => setImagePreviewUri(null)} accessibilityRole="button" accessibilityLabel="Fermer la photo" style={{ position: 'absolute', top: Math.max(insets.top, 18), right: 20, zIndex: 2, padding: 10 }}>
            <Ionicons name="close" size={32} color="#fff" />
          </Pressable>
          {imagePreviewUri ? <Image source={{ uri: imagePreviewUri }} style={{ width: screenWidth, height: screenHeight * 0.86 }} resizeMode="contain" /> : null}
        </View>
      </Modal>

      <Modal
        visible={Boolean(selectedMessage)}
        transparent
        animationType="fade"
        onRequestClose={closeMessageActions}
      >
        <View style={{ flex: 1 }}>
          <Pressable
            onPress={closeMessageActions}
            accessibilityRole="button"
            accessibilityLabel="Fermer les actions du message"
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.18)' }}
          />
          {selectedMessage ? showMessageEmojiKeyboard ? (
            <View
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: Math.min(screenHeight * 0.82, screenHeight - insets.top),
                paddingBottom: Math.max(insets.bottom, 10),
                borderTopWidth: 1,
                borderColor: c.border,
                backgroundColor: c.surface,
                elevation: 16,
              }}
            >
              <View style={{ minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: c.border }}>
                <Pressable
                  onPress={() => setShowMessageEmojiKeyboard(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Retour aux réactions rapides"
                  style={{ padding: 8 }}
                >
                  <Ionicons name="arrow-back" size={22} color={c.text} />
                </Pressable>
                <Text style={{ color: c.text, fontSize: 16, fontWeight: '700' }}>Choisir un emoji</Text>
                <Pressable
                  onPress={closeMessageActions}
                  accessibilityRole="button"
                  accessibilityLabel="Fermer le sélecteur d'emojis"
                  style={{ padding: 8 }}
                >
                  <Ionicons name="close" size={22} color={c.text} />
                </Pressable>
              </View>
              <View style={{ flex: 1, minHeight: 0 }}>
                <EmojiKeyboard
                  onEmojiSelected={handleMessageEmojiSelected}
                  translation={fr}
                  enableSearchBar
                  enableRecentlyUsed
                  expandable={false}
                  defaultHeight="100%"
                  expandedHeight="100%"
                  disableSafeArea
                  theme={{
                    container: c.surface,
                    header: c.text,
                    category: {
                      icon: c.muted,
                      iconActive: c.primary,
                      container: c.bg,
                      containerActive: c.accent,
                    },
                    search: {
                      text: c.text,
                      placeholder: c.muted,
                      icon: c.muted,
                      background: c.bg,
                    },
                  }}
                />
              </View>
            </View>
          ) : (
            <>
              <View
                style={{
                  position: 'absolute',
                  left: Math.max(12, Math.min(
                    (messageActionPosition?.x || screenWidth / 2) - Math.min(screenWidth - 24, 360) / 2,
                    screenWidth - Math.min(screenWidth - 24, 360) - 12,
                  )),
                  top: Math.max(48, Math.min(
                    (messageActionPosition?.y || screenHeight / 2) - 56,
                    screenHeight - 190,
                  )),
                  width: Math.min(screenWidth - 24, 360),
                  padding: 6,
                  borderRadius: 32,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  shadowColor: '#000',
                  shadowOpacity: 0.22,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 5 },
                  elevation: 10,
                }}
              >
                {QUICK_REACTIONS.map((emoji) => (
                  <Pressable
                    key={emoji}
                    onPress={() => reactToMessage(selectedMessage, emoji)}
                    accessibilityRole="button"
                    accessibilityLabel={`Réagir ${emoji}`}
                    style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ fontSize: 25 }}>{emoji}</Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={openMessageEmojiPicker}
                  accessibilityRole="button"
                  accessibilityLabel="Choisir parmi tous les emojis"
                  style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent }}
                >
                  <Ionicons name="add" size={25} color={c.primary} />
                </Pressable>
              </View>
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  paddingTop: 14,
                  paddingBottom: Math.max(insets.bottom, 12),
                  paddingHorizontal: 10,
                  borderTopWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface,
                  flexDirection: 'row',
                  justifyContent: 'space-around',
                  elevation: 12,
                }}
              >
                <Pressable
                  onPress={() => beginReply(selectedMessage)}
                  accessibilityRole="button"
                  style={{ flex: 1, alignItems: 'center', gap: 5 }}
                >
                  <Ionicons name="return-up-back" size={23} color={c.primary} />
                  <Text style={{ color: c.text, fontSize: 12 }}>Répondre</Text>
                </Pressable>
                <Pressable
                  onPress={() => setShowMessageMenu((shown) => !shown)}
                  accessibilityRole="button"
                  accessibilityLabel="Plus d'actions sur le message"
                  style={{ flex: 1, alignItems: 'center', gap: 5 }}
                >
                  <Ionicons name="ellipsis-horizontal" size={23} color={c.primary} />
                  <Text style={{ color: c.text, fontSize: 12 }}>Plus</Text>
                </Pressable>
                {idOf(selectedMessage.sender) === user?._id && selectedMessage.text ? (
                  <Pressable
                    onPress={() => beginEdit(selectedMessage)}
                    accessibilityRole="button"
                    style={{ flex: 1, alignItems: 'center', gap: 5 }}
                  >
                    <Ionicons name="create-outline" size={23} color={c.primary} />
                    <Text style={{ color: c.text, fontSize: 12 }}>Modifier</Text>
                  </Pressable>
                ) : null}
                {idOf(selectedMessage.sender) === user?._id ? (
                  <Pressable
                    onPress={() => {
                      const message = selectedMessage;
                      closeMessageActions();
                      deleteMessage(message);
                    }}
                    accessibilityRole="button"
                    style={{ flex: 1, alignItems: 'center', gap: 5 }}
                  >
                    <Ionicons name="trash-outline" size={23} color={c.danger} />
                    <Text style={{ color: c.danger, fontSize: 12 }}>Supprimer</Text>
                  </Pressable>
                ) : null}
              </View>
              {showMessageMenu ? (
                <View
                  style={{
                    position: 'absolute',
                    left: 12,
                    right: 12,
                    bottom: 86 + insets.bottom,
                    padding: 8,
                    borderRadius: 16,
                    borderWidth: 1,
                    borderColor: c.border,
                    backgroundColor: c.surface,
                    elevation: 14,
                  }}
                >
                  {(selectedMessage.image || selectedMessage.audio || selectedMessage.attachment?.url) ? (
                    <Pressable onPress={() => { downloadAndSaveMessageMedia(selectedMessage); closeMessageActions(); }} style={{ paddingVertical: 11, paddingHorizontal: 10 }}>
                      <Text style={{ color: c.text }}>Télécharger la pièce jointe</Text>
                    </Pressable>
                  ) : null}
                  <Pressable onPress={openForwardMessage} style={{ paddingVertical: 11, paddingHorizontal: 10 }}>
                    <Text style={{ color: c.text }}>Transférer</Text>
                  </Pressable>
                  <Pressable onPress={() => toggleMessagePin(selectedMessage)} style={{ paddingVertical: 11, paddingHorizontal: 10 }}>
                    <Text style={{ color: c.text }}>{selectedMessage.pinnedAt ? 'Désépingler' : 'Épingler'}</Text>
                  </Pressable>
                  {idOf(selectedMessage.sender) !== user?._id ? (
                    <Pressable onPress={() => reportMessage(selectedMessage)} style={{ paddingVertical: 11, paddingHorizontal: 10 }}>
                      <Text style={{ color: c.danger }}>Signaler</Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </Modal>
      <Modal
        visible={forwardVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setForwardVisible(false)}
      >
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <View style={{ maxHeight: '75%', padding: 16, paddingBottom: Math.max(insets.bottom, 16), borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: c.surface }}>
            <Text accessibilityRole="header" style={{ color: c.text, fontSize: 18, fontWeight: '800', marginBottom: 12 }}>Transférer vers...</Text>
            <TextInput
              value={forwardSearch}
              onChangeText={setForwardSearch}
              placeholder="Rechercher un contact ou un groupe"
              placeholderTextColor={c.muted}
              accessibilityLabel="Rechercher un destinataire"
              style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: c.text, marginBottom: 10 }}
            />
            {forwardError ? <Text accessibilityRole="alert" style={{ color: c.danger, marginBottom: 8 }}>{forwardError}</Text> : null}
            <FlatList
              data={[
                ...forwardTargets.contacts
                  .filter((target) => target.username?.toLowerCase().includes(forwardSearch.trim().toLowerCase()))
                  .map((target) => ({ ...target, targetGroup: false })),
                ...forwardTargets.groups
                  .filter((target) => target.name?.toLowerCase().includes(forwardSearch.trim().toLowerCase()))
                  .map((target) => ({ ...target, targetGroup: true })),
              ]}
              keyExtractor={(item) => `${item.targetGroup ? 'group' : 'user'}-${item._id}`}
              renderItem={({ item }) => {
                const label = item.targetGroup ? item.name : item.username;
                return (
                  <Pressable
                    onPress={() => forwardSelectedMessage(item, item.targetGroup)}
                    disabled={forwarding || forwardedToId === item._id}
                    accessibilityRole="button"
                    style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 6, gap: 10 }}
                  >
                    <Avatar name={label} group={item.targetGroup} image={item.avatar} size={36} />
                    <Text numberOfLines={1} style={{ flex: 1, color: c.text }}>{label}</Text>
                    {forwardedToId === item._id ? <Ionicons name="checkmark-circle" size={20} color={c.primary} /> : null}
                  </Pressable>
                );
              }}
              ListEmptyComponent={<Text style={{ color: c.muted, textAlign: 'center', padding: 18 }}>Aucun destinataire trouvé.</Text>}
            />
            <Pressable
              onPress={() => {
                setForwardVisible(false);
                if (forwardedToId) closeMessageActions();
              }}
              style={{ alignItems: 'center', padding: 12 }}
            >
              <Text style={{ color: c.primary, fontWeight: '700' }}>{forwardedToId ? 'Terminé' : 'Annuler'}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal
        visible={reportVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!reportBusy) {
            setReportVisible(false);
            setReportTargetId(null);
          }
        }}
      >
        <View style={{ flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <View style={{ padding: 18, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, gap: 14 }}>
            <Text accessibilityRole="header" style={{ color: c.text, fontSize: 19, fontWeight: '800' }}>
              {reportTargetId ? 'Signaler ce message' : 'Signaler ce contact'}
            </Text>
            <Text style={{ color: c.muted, lineHeight: 20 }}>
              {reportTargetId ? 'Le message et son auteur seront transmis pour examen.' : 'Choisis le motif. Ton signalement sera transmis pour examen.'}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {reportReasons.map((reason) => (
                <Pressable
                  key={reason.value}
                  onPress={() => setReportReason(reason.value)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: reportReason === reason.value }}
                  style={{
                    width: '48%',
                    alignItems: 'center',
                    paddingVertical: 10,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: reportReason === reason.value ? c.primary : c.border,
                    backgroundColor: reportReason === reason.value ? c.accent : c.bg,
                  }}
                >
                  <Text style={{ color: reportReason === reason.value ? c.primary : c.text, fontSize: 12, fontWeight: '700' }}>{reason.label}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={reportDetails}
              onChangeText={setReportDetails}
              placeholder="Détails facultatifs"
              placeholderTextColor={c.muted}
              accessibilityLabel="Détails facultatifs du signalement"
              multiline
              maxLength={500}
              style={{ minHeight: 86, borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 12, color: c.text, backgroundColor: c.bg, textAlignVertical: 'top' }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <Pressable
                onPress={() => {
                  setReportVisible(false);
                  setReportTargetId(null);
                }}
                disabled={reportBusy}
                accessibilityRole="button"
                style={{ paddingHorizontal: 12, paddingVertical: 10 }}
              >
                <Text style={{ color: c.muted, fontWeight: '700' }}>Annuler</Text>
              </Pressable>
              <Pressable
                onPress={submitReport}
                disabled={!reportReason || reportBusy}
                accessibilityRole="button"
                style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: c.primary, opacity: !reportReason || reportBusy ? 0.55 : 1 }}
              >
                {reportBusy
                  ? <ActivityIndicator size="small" color={c.onPrimary} />
                  : <Text style={{ color: c.onPrimary, fontWeight: '700' }}>Envoyer</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
