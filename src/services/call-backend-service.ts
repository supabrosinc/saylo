/**
 * Saylo Self-Hosted Calling Backend Client.
 * Talks to Supabase Edge Functions (`call-alloc`, `call-respond`) modeled after
 * ICQ's /webrtc/alloc & Telegram's phone.requestCall / phone.acceptCall.
 *
 * Gracefully falls back to public STUN servers if Edge Functions aren't deployed yet,
 * so P2P WebRTC calls work immediately on Web and local networks.
 */
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { IceServerConfig } from './webrtc-engine.types';

export const FALLBACK_ICE_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

function getOptionalEnvTurnServers(): IceServerConfig[] {
  const url = process.env.EXPO_PUBLIC_TURN_SERVER_URL || '';
  const username = process.env.EXPO_PUBLIC_TURN_USERNAME || '';
  const credential = process.env.EXPO_PUBLIC_TURN_PASSWORD || '';
  if (url && username && credential) {
    return [...FALLBACK_ICE_SERVERS, { urls: url, username, credential }];
  }
  return FALLBACK_ICE_SERVERS;
}

export interface AllocatedCallResult {
  callId: string;
  roomName: string;
  iceServers: IceServerConfig[];
  errorCode?: 'BLOCKED' | 'BUSY';
  errorMessage?: string;
}

/**
 * Allocate a new outgoing call on the backend and receive ephemeral TURN credentials.
 */
export async function allocateOutgoingCall(
  calleeId: string,
  callType: 'audio' | 'video'
): Promise<AllocatedCallResult> {
  const localCallId = `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const localRoom = `saylo_${localCallId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 32)}`;

  if (!isSupabaseConfigured) {
    return {
      callId: localCallId,
      roomName: localRoom,
      iceServers: getOptionalEnvTurnServers(),
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke('call-alloc', {
      body: { calleeId, callType },
    });

    if (error) {
      // Check structured HTTP errors (blocked / busy)
      const status = (error as any)?.context?.status;
      if (status === 403) {
        return {
          callId: localCallId,
          roomName: localRoom,
          iceServers: getOptionalEnvTurnServers(),
          errorCode: 'BLOCKED',
          errorMessage: 'You cannot call this user.',
        };
      }
      if (status === 409) {
        return {
          callId: localCallId,
          roomName: localRoom,
          iceServers: getOptionalEnvTurnServers(),
          errorCode: 'BUSY',
          errorMessage: 'User is currently busy on another call.',
        };
      }
      // Edge function not yet deployed -> seamless fallback to public STUN + Realtime signaling
      console.warn('[call-backend] call-alloc unavailable, falling back to direct STUN:', error.message);
      return {
        callId: localCallId,
        roomName: localRoom,
        iceServers: getOptionalEnvTurnServers(),
      };
    }

    if (data?.success && data?.call) {
      return {
        callId: data.call.id,
        roomName: data.call.room_name || localRoom,
        iceServers:
          Array.isArray(data.iceServers) && data.iceServers.length > 0
            ? data.iceServers
            : getOptionalEnvTurnServers(),
      };
    }
  } catch (err) {
    console.warn('[call-backend] call-alloc fallback:', err);
  }

  return {
    callId: localCallId,
    roomName: localRoom,
    iceServers: getOptionalEnvTurnServers(),
  };
}

/**
 * Notify the backend of call state transitions (`accept`, `decline`, `cancel`, `missed`, `busy`, `end`).
 * When accepting, returns fresh ephemeral TURN `iceServers` for the callee.
 */
export async function respondToCallOnBackend(
  callId: string,
  action: 'accept' | 'decline' | 'cancel' | 'missed' | 'busy' | 'end'
): Promise<{ iceServers: IceServerConfig[] }> {
  const fallback = { iceServers: getOptionalEnvTurnServers() };
  if (!isSupabaseConfigured || callId.startsWith('call_')) {
    return fallback;
  }

  try {
    const { data, error } = await supabase.functions.invoke('call-respond', {
      body: { callId, action },
    });

    if (!error && data?.success) {
      return {
        iceServers:
          Array.isArray(data.iceServers) && data.iceServers.length > 0
            ? data.iceServers
            : fallback.iceServers,
      };
    }
  } catch (err) {
    console.warn('[call-backend] call-respond fallback:', err);
  }

  return fallback;
}

export function describeWebRtcError(err: any): string {
  const name = String(err?.name || '');
  const message = String(err?.message || err || '');

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /permission/i.test(message)) {
    return 'Camera or microphone access was denied. Please allow permissions and try again.';
  }
  if (name === 'NotFoundError' || /device not found/i.test(message)) {
    return 'No microphone or camera was found on this device.';
  }
  if (name === 'NotReadableError') {
    return 'Your camera or microphone is already in use by another app.';
  }
  return message || 'Could not connect the call.';
}
