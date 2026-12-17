/**
 * WebRTC is a native module and is not included in Expo Go.
 * Keep the require lazy so importing the application/routes does not
 * execute react-native-webrtc before a native call is actually started.
 */
let cachedWebRTC = null;

export function loadWebRTCModule() {
  if (cachedWebRTC) return cachedWebRTC;
  // Deliberately lazy: in Expo Go this must only be called after the
  // caller has checked that it is running in a custom native build.
  cachedWebRTC = require('react-native-webrtc');
  return cachedWebRTC;
}

const ICE_SERVERS = [{ urls: ['stun:stun.l.google.com:19302'] }];

export async function requestCallMedia(video = false) {
  const { mediaDevices } = loadWebRTCModule();
  return mediaDevices.getUserMedia({
    audio: true,
    video: video ? { facingMode: 'user', width: 640, height: 480, frameRate: 24 } : false,
  });
}

export function createPeerConnection(socket, remoteUserId, onRemoteStream, onConnectionState) {
  const { RTCPeerConnection } = loadWebRTCModule();
  const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
  peer.onicecandidate = ({ candidate }) => {
    if (candidate) socket.emit('iceCandidate', { to: remoteUserId, candidate: candidate.toJSON() });
  };
  peer.ontrack = (event) => {
    const stream = event.streams?.[0];
    if (stream) onRemoteStream(stream);
  };
  peer.onconnectionstatechange = () => onConnectionState?.(peer.connectionState);
  return peer;
}

export async function addLocalTracks(peer, stream) {
  stream.getTracks().forEach((track) => peer.addTrack(track, stream));
}

export async function applyRemoteOffer(peer, offer) {
  const { RTCSessionDescription } = loadWebRTCModule();
  await peer.setRemoteDescription(new RTCSessionDescription(offer));
  return peer.createAnswer();
}

export async function applyRemoteAnswer(peer, answer) {
  const { RTCSessionDescription } = loadWebRTCModule();
  await peer.setRemoteDescription(new RTCSessionDescription(answer));
}

export async function applyRemoteCandidate(peer, candidate) {
  if (candidate) {
    const { RTCIceCandidate } = loadWebRTCModule();
    await peer.addIceCandidate(new RTCIceCandidate(candidate));
  }
}

export function stopCallMedia(peer, localStream) {
  try { peer?.close(); } catch {}
  localStream?.getTracks?.().forEach((track) => track.stop());
}
