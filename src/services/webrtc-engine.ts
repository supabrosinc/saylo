/**
 * Self-hosted WebRTC Engine for Native (iOS / Android) + Web fallback.
 * Uses `react-native-webrtc` in native development builds, and delegates to
 * browser WebRTC when running on Web.
 */
import { Platform } from 'react-native';
import type {
  StartPeerOptions,
  WebRtcEngineCallbacks,
  WebRtcIceCandidate,
  WebRtcSessionDescription,
} from './webrtc-engine.types';
import * as WebEngine from './webrtc-engine.web';

const isWeb =
  Platform.OS === 'web' ||
  (typeof window !== 'undefined' && typeof window.document !== 'undefined');

export const isWebRtcSupported = isWeb ? WebEngine.isWebRtcSupported : true;

let rnWebRtcModule: any = null;
let peerConnection: any = null;
let localStream: any = null;
let remoteStream: any = null;
let pendingIceCandidates: WebRtcIceCandidate[] = [];

async function loadNativeWebRtc() {
  if (rnWebRtcModule) return rnWebRtcModule;
  try {
    // Dynamic require so Expo Go / Web bundles never crash when native module is absent
    const modName = 'react-native-webrtc';
    const mod = await import(/* @vite-ignore */ modName);
    if (mod && mod.RTCPeerConnection && mod.mediaDevices) {
      rnWebRtcModule = mod;
      return mod;
    }
  } catch {
    // Handled below
  }
  throw new Error(
    'Native calls require a development build with `react-native-webrtc` (`npx expo install react-native-webrtc` then `npx expo run:android` / `eas build --profile development`). On Web, self-hosted WebRTC calls work out of the box.'
  );
}

async function flushPendingNativeIceCandidates() {
  if (!peerConnection || !peerConnection.remoteDescription || !rnWebRtcModule) return;
  const queued = [...pendingIceCandidates];
  pendingIceCandidates = [];
  for (const candidate of queued) {
    try {
      await peerConnection.addIceCandidate(new rnWebRtcModule.RTCIceCandidate(candidate));
    } catch (err) {
      console.warn('[webrtc-native] Failed adding queued ICE candidate:', err);
    }
  }
}

export async function startPeerConnection(
  options: StartPeerOptions,
  callbacks: WebRtcEngineCallbacks
): Promise<any> {
  if (isWeb) return WebEngine.startPeerConnection(options, callbacks);

  closePeerConnection();
  const webrtc = await loadNativeWebRtc();

  localStream = await webrtc.mediaDevices.getUserMedia({
    audio: true,
    video: options.isVideo
      ? {
          facingMode: 'user',
          width: 1280,
          height: 720,
          frameRate: 30,
        }
      : false,
  });
  callbacks.onLocalStream?.(localStream);

  const pc = new webrtc.RTCPeerConnection({
    iceServers: options.iceServers,
    iceCandidatePoolSize: 4,
  });
  peerConnection = pc;

  localStream.getTracks().forEach((track: any) => {
    pc.addTrack(track, localStream);
  });

  pc.addEventListener('track', (event: any) => {
    if (event.streams && event.streams[0]) {
      remoteStream = event.streams[0];
      callbacks.onRemoteStream?.(remoteStream);
    }
  });

  pc.addEventListener('icecandidate', (event: any) => {
    if (event.candidate) {
      callbacks.onIceCandidate?.({
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid,
        sdpMLineIndex: event.candidate.sdpMLineIndex,
      });
    }
  });

  pc.addEventListener('connectionstatechange', () => {
    const state = pc.connectionState;
    callbacks.onConnectionStateChange?.(state);
    if (state === 'failed' || state === 'closed') {
      callbacks.onDisconnected?.();
    }
  });

  return localStream;
}

export async function createWebRtcOffer(): Promise<WebRtcSessionDescription> {
  if (isWeb) return WebEngine.createWebRtcOffer();
  if (!peerConnection) throw new Error('Peer connection not initialized');
  const offer = await peerConnection.createOffer({
    offerToReceiveAudio: true,
    offerToReceiveVideo: true,
  });
  await peerConnection.setLocalDescription(offer);
  return { type: 'offer', sdp: offer.sdp || '' };
}

export async function handleOfferAndCreateAnswer(
  offer: WebRtcSessionDescription
): Promise<WebRtcSessionDescription> {
  if (isWeb) return WebEngine.handleOfferAndCreateAnswer(offer);
  if (!peerConnection || !rnWebRtcModule) throw new Error('Peer connection not initialized');
  await peerConnection.setRemoteDescription(new rnWebRtcModule.RTCSessionDescription(offer));
  await flushPendingNativeIceCandidates();
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  return { type: 'answer', sdp: answer.sdp || '' };
}

export async function handleWebRtcAnswer(answer: WebRtcSessionDescription): Promise<void> {
  if (isWeb) return WebEngine.handleWebRtcAnswer(answer);
  if (!peerConnection || !rnWebRtcModule) return;
  if (peerConnection.signalingState !== 'have-local-offer') return;
  await peerConnection.setRemoteDescription(new rnWebRtcModule.RTCSessionDescription(answer));
  await flushPendingNativeIceCandidates();
}

export async function addWebRtcIceCandidate(candidate: WebRtcIceCandidate): Promise<void> {
  if (isWeb) return WebEngine.addWebRtcIceCandidate(candidate);
  if (!peerConnection || !peerConnection.remoteDescription || !rnWebRtcModule) {
    pendingIceCandidates.push(candidate);
    return;
  }
  try {
    await peerConnection.addIceCandidate(new rnWebRtcModule.RTCIceCandidate(candidate));
  } catch (err) {
    console.warn('[webrtc-native] Failed adding ICE candidate:', err);
  }
}

export async function setMicMuted(muted: boolean): Promise<void> {
  if (isWeb) return WebEngine.setMicMuted(muted);
  localStream?.getAudioTracks().forEach((track: any) => {
    track.enabled = !muted;
  });
}

export async function setCameraMuted(muted: boolean): Promise<void> {
  if (isWeb) return WebEngine.setCameraMuted(muted);
  localStream?.getVideoTracks().forEach((track: any) => {
    track.enabled = !muted;
  });
}

export async function setSpeakerEnabled(enabled: boolean): Promise<void> {
  if (isWeb) return WebEngine.setSpeakerEnabled(enabled);
  try {
    const incallName = 'react-native-incall-manager';
    const InCallManager = await import(/* @vite-ignore */ incallName).catch(() => null);
    if (InCallManager?.default?.setForceSpeakerphoneOn) {
      InCallManager.default.setForceSpeakerphoneOn(enabled);
    }
  } catch {
    // optional native module
  }
}

export async function switchCamera(): Promise<any> {
  if (isWeb) return WebEngine.switchCamera();
  const videoTrack = localStream?.getVideoTracks()?.[0];
  if (videoTrack && typeof videoTrack._switchCamera === 'function') {
    videoTrack._switchCamera();
  }
  return localStream;
}

export function attachStreamToVideo(stream: any, videoElement: any) {
  if (isWeb) {
    WebEngine.attachStreamToVideo(stream, videoElement);
  }
}

export function getLocalStream() {
  return isWeb ? WebEngine.getLocalStream() : localStream;
}

export function getRemoteStream() {
  return isWeb ? WebEngine.getRemoteStream() : remoteStream;
}

export function closePeerConnection(): void {
  if (isWeb) {
    WebEngine.closePeerConnection();
    return;
  }
  pendingIceCandidates = [];
  if (localStream) {
    localStream.getTracks().forEach((t: any) => t.stop());
    localStream = null;
  }
  remoteStream = null;
  if (peerConnection) {
    try {
      peerConnection.close();
    } catch {
      // ignore
    }
    peerConnection = null;
  }
}
