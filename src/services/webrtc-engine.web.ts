/**
 * Self-hosted WebRTC Engine for Web (webrtc-engine.web.ts).
 * Uses native browser RTCPeerConnection + getUserMedia with STUN/TURN (coturn).
 * Zero third-party per-minute SaaS fees, DTLS-SRTP encrypted by default.
 */
import type {
  StartPeerOptions,
  WebRtcEngineCallbacks,
  WebRtcIceCandidate,
  WebRtcSessionDescription,
} from './webrtc-engine.types';

export const isWebRtcSupported =
  typeof window !== 'undefined' &&
  typeof RTCPeerConnection !== 'undefined' &&
  typeof navigator !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia);

let peerConnection: RTCPeerConnection | null = null;
let localStream: MediaStream | null = null;
let remoteStream: MediaStream | null = null;
let pendingIceCandidates: WebRtcIceCandidate[] = [];
let currentFacingMode: 'user' | 'environment' = 'user';
let remoteAudioElement: HTMLAudioElement | null = null;

function playRemoteAudio(stream: MediaStream) {
  if (typeof document === 'undefined') return;
  try {
    if (!remoteAudioElement) {
      remoteAudioElement = document.createElement('audio');
      remoteAudioElement.autoplay = true;
      (remoteAudioElement as any).playsInline = true;
      remoteAudioElement.style.display = 'none';
      document.body.appendChild(remoteAudioElement);
    }
    remoteAudioElement.srcObject = stream;
    void remoteAudioElement.play().catch(() => {});
  } catch (err) {
    console.warn('[webrtc-web] Audio playback warning:', err);
  }
}

async function flushPendingIceCandidates() {
  if (!peerConnection || !peerConnection.remoteDescription) return;
  const queued = [...pendingIceCandidates];
  pendingIceCandidates = [];
  for (const candidate of queued) {
    try {
      await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (err) {
      console.warn('[webrtc-web] Failed adding queued ICE candidate:', err);
    }
  }
}

export async function startPeerConnection(
  options: StartPeerOptions,
  callbacks: WebRtcEngineCallbacks
): Promise<MediaStream> {
  closePeerConnection();

  if (!isWebRtcSupported) {
    throw new Error('WebRTC is not supported in this browser.');
  }

  currentFacingMode = 'user';
  const constraints: MediaStreamConstraints = {
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: options.isVideo
      ? {
          facingMode: currentFacingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }
      : false,
  };

  localStream = await navigator.mediaDevices.getUserMedia(constraints);
  callbacks.onLocalStream?.(localStream);

  const pc = new RTCPeerConnection({
    iceServers: options.iceServers as RTCIceServer[],
    iceCandidatePoolSize: 4,
  });
  peerConnection = pc;

  remoteStream = new MediaStream();

  localStream.getTracks().forEach((track) => {
    pc.addTrack(track, localStream!);
  });

  pc.ontrack = (event) => {
    if (event.streams && event.streams[0]) {
      remoteStream = event.streams[0];
    } else if (event.track) {
      remoteStream?.addTrack(event.track);
    }
    if (remoteStream) {
      playRemoteAudio(remoteStream);
      callbacks.onRemoteStream?.(remoteStream);
    }
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      callbacks.onIceCandidate?.({
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid,
        sdpMLineIndex: event.candidate.sdpMLineIndex,
      });
    }
  };

  pc.onconnectionstatechange = () => {
    const state = pc.connectionState;
    callbacks.onConnectionStateChange?.(state);
    if (state === 'failed' || state === 'closed') {
      callbacks.onDisconnected?.();
    }
  };

  return localStream;
}

export async function createWebRtcOffer(): Promise<WebRtcSessionDescription> {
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
  if (!peerConnection) throw new Error('Peer connection not initialized');
  await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
  await flushPendingIceCandidates();
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  return { type: 'answer', sdp: answer.sdp || '' };
}

export async function handleWebRtcAnswer(answer: WebRtcSessionDescription): Promise<void> {
  if (!peerConnection) return;
  if (peerConnection.signalingState !== 'have-local-offer') return;
  await peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
  await flushPendingIceCandidates();
}

export async function addWebRtcIceCandidate(candidate: WebRtcIceCandidate): Promise<void> {
  if (!peerConnection) {
    pendingIceCandidates.push(candidate);
    return;
  }
  if (!peerConnection.remoteDescription) {
    pendingIceCandidates.push(candidate);
    return;
  }
  try {
    await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (err) {
    console.warn('[webrtc-web] Failed adding ICE candidate:', err);
  }
}

export async function setMicMuted(muted: boolean): Promise<void> {
  localStream?.getAudioTracks().forEach((track) => {
    track.enabled = !muted;
  });
}

export async function setCameraMuted(muted: boolean): Promise<void> {
  localStream?.getVideoTracks().forEach((track) => {
    track.enabled = !muted;
  });
}

export async function setSpeakerEnabled(enabled: boolean): Promise<void> {
  if (remoteAudioElement) {
    remoteAudioElement.volume = enabled ? 1.0 : 0.65;
  }
}

export async function switchCamera(): Promise<MediaStream | null> {
  if (!localStream || !peerConnection) return null;
  const currentVideoTrack = localStream.getVideoTracks()[0];
  if (!currentVideoTrack) return localStream;

  const nextFacing = currentFacingMode === 'user' ? 'environment' : 'user';
  try {
    const newStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: nextFacing } },
      audio: false,
    });
    const newVideoTrack = newStream.getVideoTracks()[0];
    if (!newVideoTrack) return localStream;

    const sender = peerConnection.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) {
      await sender.replaceTrack(newVideoTrack);
    }

    currentVideoTrack.stop();
    localStream.removeTrack(currentVideoTrack);
    localStream.addTrack(newVideoTrack);
    currentFacingMode = nextFacing;
    return localStream;
  } catch (err) {
    console.warn('[webrtc-web] Could not switch camera:', err);
    return localStream;
  }
}

export function attachStreamToVideo(stream: any, videoElement: HTMLVideoElement | null) {
  if (!videoElement || !stream) return;
  if (videoElement.srcObject !== stream) {
    videoElement.srcObject = stream;
  }
  void videoElement.play().catch(() => {});
}

export function getLocalStream() {
  return localStream;
}

export function getRemoteStream() {
  return remoteStream;
}

export function closePeerConnection(): void {
  pendingIceCandidates = [];
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  remoteStream = null;
  if (remoteAudioElement) {
    remoteAudioElement.pause();
    remoteAudioElement.srcObject = null;
    remoteAudioElement.remove();
    remoteAudioElement = null;
  }
  if (peerConnection) {
    try {
      peerConnection.ontrack = null;
      peerConnection.onicecandidate = null;
      peerConnection.onconnectionstatechange = null;
      peerConnection.close();
    } catch {
      // ignore
    }
    peerConnection = null;
  }
}
