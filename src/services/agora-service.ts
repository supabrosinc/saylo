import { Platform } from 'react-native';
import { Buffer } from 'buffer';

if (typeof window !== 'undefined' && !(window as any).Buffer) {
  (window as any).Buffer = Buffer;
}
if (typeof globalThis !== 'undefined' && !(globalThis as any).Buffer) {
  (globalThis as any).Buffer = Buffer;
}

export const AGORA_APP_ID = process.env.EXPO_PUBLIC_AGORA_APP_ID || '';
export const AGORA_APP_CERTIFICATE = process.env.EXPO_PUBLIC_AGORA_APP_CERTIFICATE || '';

/**
 * Optional token endpoint if an external token server is used.
 */
const AGORA_TOKEN_URL = process.env.EXPO_PUBLIC_AGORA_TOKEN_URL || '';

export function isAgoraConfigured(): boolean {
  return AGORA_APP_ID.trim().length > 0;
}

/**
 * Deterministic 31-bit numeric UID derived from a Supabase user id,
 * so each participant has a stable, distinct Agora identity.
 */
export function agoraUidFromUserId(userId: string): number {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return (Math.abs(hash) % 2147483646) + 1;
}

/**
 * Unique, Agora-safe channel name for a single call (max 64 chars).
 */
export function createCallChannelName(callId: string): string {
  return `saylo_${callId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 40)}`;
}

/**
 * Fetch or build an RTC token.
 * 1. If an App Certificate is configured in .env, generates a standard RTC token dynamically (Web only).
 * 2. If a Token Server URL is configured, fetches from that server.
 * 3. Otherwise returns null (testing mode with App ID only).
 */
export async function fetchAgoraToken(channel: string, uid: number): Promise<string | null> {
  // Option 1: Direct token generation when App Certificate is provided (Web platform only, requires WebCrypto/Node polyfills)
  if (AGORA_APP_CERTIFICATE && Platform.OS === 'web') {
    try {
      // Ensure Buffer exists before calling agora-token
      if (typeof window !== 'undefined' && !(window as any).Buffer) {
        const { Buffer: Buf } = await import('buffer');
        (window as any).Buffer = Buf;
        (globalThis as any).Buffer = Buf;
      }

      const { RtcTokenBuilder, RtcRole } = await import('agora-token');
      const expireTime = 3600; // 1 hour validity

      // Agora Token007 (RtcTokenBuilder2) expects tokenExpire and privilegeExpire in seconds elapsed since now (e.g. 3600)
      let token = RtcTokenBuilder.buildTokenWithUid(
        AGORA_APP_ID,
        AGORA_APP_CERTIFICATE,
        channel,
        uid,
        RtcRole.PUBLISHER,
        expireTime,
        expireTime
      );

      // If token wasn't generated or empty, fallback to v1 token builder
      if (!token) {
        try {
          // @ts-ignore
          const { RtcTokenBuilder: BuilderV1 } = await import('agora-token/src/RtcTokenBuilder');
          const currentTs = Math.floor(Date.now() / 1000);
          token = BuilderV1.buildTokenWithUid(
            AGORA_APP_ID,
            AGORA_APP_CERTIFICATE,
            channel,
            uid,
            1, // PUBLISHER
            currentTs + expireTime
          );
        } catch {
          // ignore
        }
      }

      if (token) return token;
    } catch (err) {
      console.warn('[Agora] Could not generate dynamic token from certificate:', err);
    }
  }

  // Option 2: Remote token server
  if (AGORA_TOKEN_URL && AGORA_TOKEN_URL.startsWith('http')) {
    const url = `${AGORA_TOKEN_URL}${AGORA_TOKEN_URL.includes('?') ? '&' : '?'}channel=${encodeURIComponent(
      channel
    )}&uid=${uid}`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Token server responded with ${res.status}`);
    }
    const body = await res.json();
    if (!body?.token) {
      throw new Error('Token server did not return a token');
    }
    return body.token as string;
  }

  return null;
}

/**
 * Translate common Agora join errors into messages a user can act on.
 */
export function describeAgoraError(err: any): string {
  const code = String(err?.code || '');
  const message = String(err?.message || err || '');

  if (code === 'PERMISSION_DENIED' || /permission/i.test(message)) {
    return 'Camera or microphone access was blocked. Please allow browser permissions and try again.';
  }
  if (code === 'CAN_NOT_GET_GATEWAY_SERVER' || /invalid vendor key|dynamic use static key|token/i.test(message)) {
    return 'Agora rejected the App ID or token. Check your Agora App Certificate.';
  }
  if (code === 'NOT_SUPPORTED' || /not supported/i.test(message)) {
    return 'This browser does not support calls.';
  }
  return message || 'Could not connect the call.';
}
