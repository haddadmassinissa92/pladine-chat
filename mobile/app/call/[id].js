import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, SafeAreaView, Text, View, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useAuthStore } from '../../src/store/auth';
import { useTheme } from '../../src/theme';
import { takePendingIncomingCall } from '../../src/calls/state';
import { loadWebRTCModule, requestCallMedia, createPeerConnection, addLocalTracks, applyRemoteOffer, applyRemoteAnswer, applyRemoteCandidate, stopCallMedia } from '../../src/calls/webrtc';

export default function CallScreen() {
  const { id, type = 'audio', incoming = '0', name = 'Contact' } = useLocalSearchParams();
  const socket = useAuthStore((s) => s.socket);
  const c = useTheme();
  const router = useRouter();
  const peerRef = useRef(null);
  const localRef = useRef(null);
  const mountedRef = useRef(true);
  const [remoteStream, setRemoteStream] = useState(null);
  const [RTCViewComponent, setRTCViewComponent] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(type !== 'video');
  const [status, setStatus] = useState(incoming === '1' ? 'Appel entrant…' : 'Appel en cours…');
  const video = type === 'video';

  const finish = (emit = true) => {
    if (emit && socket?.connected) socket.emit(incoming === '1' ? 'endCall' : 'endCall', { to: id });
    stopCallMedia(peerRef.current, localRef.current);
    peerRef.current = null;
    localRef.current = null;
    router.back();
  };

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    const setup = async () => {
      try {
        // Expo Go (Store Client) does not contain the native WebRTC module.
        // Do not load it there; calls remain available in custom dev/production builds.
        const isExpoGo = Constants.executionEnvironment === 'storeClient' || Constants.appOwnership === 'expo';
        if (isExpoGo) {
          Alert.alert('Appels indisponibles dans Expo Go', 'Les appels audio et vidéo nécessitent la version Android/iOS de PladiChat compilée avec le module natif WebRTC. Le reste de l’application reste utilisable dans Expo Go.');
          router.back();
          return;
        }
        const nativeWebRTC = loadWebRTCModule();
        setRTCViewComponent(() => nativeWebRTC.RTCView);
        const stream = await requestCallMedia(video);
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        localRef.current = stream;
        setLocalStream(stream);
        const peer = createPeerConnection(socket, id, setRemoteStream, (state) => {
          if (state === 'connected') setStatus('Connecté');
          if (state === 'failed' || state === 'disconnected') setStatus('Connexion instable…');
        });
        peerRef.current = peer;
        await addLocalTracks(peer, stream);
        if (incoming === '1') {
          const call = takePendingIncomingCall();
          if (!call?.offer) throw new Error('L’appel entrant a expiré.');
          const answer = await applyRemoteOffer(peer, call.offer);
          await peer.setLocalDescription(answer);
          socket.emit('answerCall', { to: id, answer });
          setStatus('Connexion…');
        } else {
          const offer = await peer.createOffer();
          await peer.setLocalDescription(offer);
          socket.emit('callUser', { to: id, offer, callType: type });
          setStatus('Appel envoyé, attente de réponse…');
        }
      } catch (error) {
        Alert.alert('Appel impossible', error?.message || 'Vérifie les autorisations du microphone et de la caméra.');
        router.back();
      }
    };
    if (!socket) { Alert.alert('Connexion indisponible', 'Connecte-toi pour passer un appel.'); router.back(); }
    else setup();
    const onAccepted = async ({ answer }) => { try { await applyRemoteAnswer(peerRef.current, answer); setStatus('Connexion…'); } catch {} };
    const onCandidate = ({ candidate }) => applyRemoteCandidate(peerRef.current, candidate).catch(() => {});
    const onRejected = () => { Alert.alert('Appel refusé', 'Ton contact a refusé l’appel.'); finish(false); };
    const onEnded = () => { Alert.alert('Appel terminé', 'Ton contact a raccroché.'); finish(false); };
    const onUnavailable = () => { Alert.alert('Contact indisponible', 'Ce contact est hors ligne ou ne peut pas recevoir l’appel.'); finish(false); };
    socket?.on('callAccepted', onAccepted); socket?.on('iceCandidate', onCandidate); socket?.on('callRejected', onRejected); socket?.on('callEnded', onEnded); socket?.on('callUnavailable', onUnavailable);
    return () => { cancelled = true; mountedRef.current = false; socket?.off('callAccepted', onAccepted); socket?.off('iceCandidate', onCandidate); socket?.off('callRejected', onRejected); socket?.off('callEnded', onEnded); socket?.off('callUnavailable', onUnavailable); stopCallMedia(peerRef.current, localRef.current); };
  }, [id, type, incoming, socket]);

  const toggleMute = () => { const next = !muted; localStream?.getAudioTracks().forEach((track) => { track.enabled = !next; }); setMuted(next); };
  const toggleCamera = () => { const next = !cameraOff; localStream?.getVideoTracks().forEach((track) => { track.enabled = !next; }); setCameraOff(next); socket?.emit('cameraToggled', { to: id, isCameraOff: next }); setCameraOff(next); };

  return <SafeAreaView style={{ flex: 1, backgroundColor: '#10121b', alignItems: 'center', justifyContent: 'center' }}>
    {RTCViewComponent && remoteStream && video ? <RTCViewComponent streamURL={remoteStream.toURL()} style={{ position: 'absolute', width: '100%', height: '100%' }} objectFit="cover" /> : null}
    {RTCViewComponent && localStream && video && !cameraOff ? <RTCViewComponent streamURL={localStream.toURL()} style={{ position: 'absolute', right: 18, top: 24, width: 110, height: 160, borderRadius: 14, overflow: 'hidden' }} mirror objectFit="cover" /> : null}
    <View style={{ alignItems: 'center', padding: 24 }}>
      <View style={{ width: 100, height: 100, borderRadius: 50, backgroundColor: '#4f46e5', alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}><Ionicons name={video ? 'videocam' : 'call'} size={40} color="white" /></View>
      <Text style={{ color: 'white', fontSize: 25, fontWeight: '800' }}>{name}</Text>
      <Text style={{ color: '#c7c9d4', fontSize: 15, marginTop: 9 }}>{status}</Text>
      {status.includes('attente') || status.includes('Connexion') ? <ActivityIndicator color="#a5b4fc" style={{ marginTop: 20 }} /> : null}
    </View>
    <View style={{ position: 'absolute', bottom: 42, flexDirection: 'row', gap: 20 }}>
      <Pressable onPress={toggleMute} style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: muted ? '#6366f1' : '#303341', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={muted ? 'mic-off' : 'mic'} size={25} color="white" /></Pressable>
      {video ? <Pressable onPress={toggleCamera} style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: cameraOff ? '#6366f1' : '#303341', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={cameraOff ? 'videocam-off' : 'videocam'} size={25} color="white" /></Pressable> : null}
      <Pressable onPress={() => finish(true)} style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#dc2626', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="call" size={27} color="white" /></Pressable>
    </View>
  </SafeAreaView>;
}
