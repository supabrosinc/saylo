/**
 * Agora cross-platform RTC engine for Voice & Video calls.
 */
import { Platform } from 'react-native';
import type { AgoraEngineCallbacks, JoinCallOptions } from './agora-engine.types';

const isBrowser =
  Platform.OS === 'web' ||
  (typeof window !== 'undefined' && typeof window.document !== 'undefined');

export const isCallSupported = isBrowser;
export const isVoiceCallingSupported = isBrowser;

let webClient: any = null;
let webLocalAudioTrack: any = null;
let webLocalVideoTrack: any = null;
let activeRemoteUsers: any[] = [];

async function loadWebSdk() {
  const AgoraRTC = (await import('agora-rtc-sdk-ng')).default;
  AgoraRTC.setLogLevel(3);
  return AgoraRTC;
}

export async function joinVoiceChannel(
  options: JoinCallOptions,
  callbacks: AgoraEngineCallbacks
): Promise<void> {
  const isWebEnvironment =
    Platform.OS === 'web' ||
    (typeof window !== 'undefined' && typeof window.document !== 'undefined');

  if (isWebEnvironment) {
    await leaveVoiceChannel();
    activeRemoteUsers = [];

    const AgoraRTC = await loadWebSdk();
    const rtcClient = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
    webClient = rtcClient;

    rtcClient.on('user-joined', (user: any) => {
      callbacks.onRemoteJoined?.(user.uid);
    });

    rtcClient.on('user-published', async (user: any, mediaType: 'audio' | 'video') => {
      try {
        await rtcClient.subscribe(user, mediaType);
        if (mediaType === 'audio') {
          user.audioTrack?.play();
        } else if (mediaType === 'video') {
          if (!activeRemoteUsers.find((u) => u.uid === user.uid)) {
            activeRemoteUsers.push(user);
          }
          callbacks.onRemoteVideoPublished?.(user);
        }
      } catch (err) {
        console.warn('[agora] Failed to subscribe to remote track:', err);
      }
    });

    rtcClient.on('user-unpublished', (user: any, mediaType: string) => {
      if (mediaType === 'audio') {
        user.audioTrack?.stop();
      } else if (mediaType === 'video') {
        activeRemoteUsers = activeRemoteUsers.filter((u) => u.uid !== user.uid);
        callbacks.onRemoteVideoUnpublished?.(user);
      }
    });

    rtcClient.on('user-left', (user: any) => {
      activeRemoteUsers = activeRemoteUsers.filter((u) => u.uid !== user.uid);
      callbacks.onRemoteLeft?.(user.uid);
    });

    rtcClient.on('connection-state-change', (state: string) => {
      callbacks.onConnectionStateChange?.(state);
    });

    await rtcClient.join(options.appId, options.channel, options.token, options.uid);

    if (webClient !== rtcClient) {
      await rtcClient.leave().catch(() => {});
      return;
    }

    // Initialize microphone audio track
    webLocalAudioTrack = await AgoraRTC.createMicrophoneAudioTrack({
      AEC: true,
      ANS: true,
      AGC: true,
    });

    const tracksToPublish = [webLocalAudioTrack];

    // If video call requested, also create camera track
    if (options.isVideo) {
      try {
        webLocalVideoTrack = await AgoraRTC.createCameraVideoTrack({
          encoderConfig: '720p_1',
        });
        tracksToPublish.push(webLocalVideoTrack);
      } catch (err) {
        console.warn('[agora] Could not access camera for video call:', err);
      }
    }

    if (webClient !== rtcClient) {
      webLocalAudioTrack?.close();
      webLocalVideoTrack?.close();
      webLocalAudioTrack = null;
      webLocalVideoTrack = null;
      return;
    }

    await rtcClient.publish(tracksToPublish);
    return;
  }

  // Native mobile development build check (react-native-agora)
  try {
    const agoraModule = await import('react-native-agora');
    if (agoraModule && typeof agoraModule.createAgoraRtcEngine === 'function') {
      const engine = agoraModule.createAgoraRtcEngine();
      engine.initialize({ appId: options.appId });
      engine.enableAudio();
      if (options.isVideo) {
        engine.enableVideo();
      }
      engine.joinChannel(options.token || '', options.channel, options.uid, {});
      return;
    }
  } catch {
    // Handled below for Expo Go
  }

  throw new Error('On mobile (iOS/Android), calls require a development build (`npx expo run:android` or `eas build --profile development`). On Web browsers, calling runs out of the box.');
}

export function playLocalVideo(domElementId: string | HTMLElement) {
  if (webLocalVideoTrack) {
    try {
      webLocalVideoTrack.play(domElementId);
    } catch (e) {
      console.warn('[agora] Error playing local video:', e);
    }
  }
}

export function playRemoteVideo(user: any, domElementId: string | HTMLElement) {
  if (user && user.videoTrack) {
    try {
      user.videoTrack.play(domElementId);
    } catch (e) {
      console.warn('[agora] Error playing remote video:', e);
    }
  }
}

export async function setMicMuted(muted: boolean): Promise<void> {
  if (webLocalAudioTrack) {
    try {
      await webLocalAudioTrack.setEnabled(!muted);
    } catch (err) {
      console.warn('[agora] Failed to toggle microphone:', err);
    }
  }
}

export async function setCameraMuted(muted: boolean): Promise<void> {
  if (webLocalVideoTrack) {
    try {
      await webLocalVideoTrack.setEnabled(!muted);
    } catch (err) {
      console.warn('[agora] Failed to toggle camera:', err);
    }
  }
}

export async function leaveVoiceChannel(): Promise<void> {
  const audioTrack = webLocalAudioTrack;
  const videoTrack = webLocalVideoTrack;
  const rtcClient = webClient;

  webLocalAudioTrack = null;
  webLocalVideoTrack = null;
  webClient = null;
  activeRemoteUsers = [];

  try {
    if (audioTrack) {
      audioTrack.stop();
      audioTrack.close();
    }
    if (videoTrack) {
      videoTrack.stop();
      videoTrack.close();
    }
    if (rtcClient) {
      rtcClient.removeAllListeners();
      await rtcClient.leave();
    }
  } catch (err) {
    console.warn('[agora] Error while leaving channel:', err);
  }
}
