/**
 * Generates time-limited HMAC-SHA1 TURN credentials compatible with coturn's
 * `use-auth-secret` (REST API for Access to TURN Services, RFC 8489).
 *
 * Configure these Supabase Edge Function secrets for your self-hosted coturn server:
 *   TURN_SERVER_URLS  e.g. "turn:turn.yourdomain.com:3478?transport=udp,turn:turn.yourdomain.com:3478?transport=tcp,turns:turn.yourdomain.com:5349?transport=tcp"
 *   TURN_AUTH_SECRET  matching `static-auth-secret` in turnserver.conf
 */

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

const DEFAULT_STUN_SERVERS: IceServerConfig[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export async function generateIceServers(userId: string, ttlSeconds = 3600): Promise<IceServerConfig[]> {
  const servers: IceServerConfig[] = [...DEFAULT_STUN_SERVERS];

  const turnUrlsRaw = (Deno.env.get('TURN_SERVER_URLS') || '').trim();
  const turnSecret = (Deno.env.get('TURN_AUTH_SECRET') || '').trim();

  if (!turnUrlsRaw || !turnSecret) {
    return servers;
  }

  const urls = turnUrlsRaw
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  if (urls.length === 0) {
    return servers;
  }

  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  const username = `${expiry}:${userId}`;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(turnSecret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(username));
  const bytes = new Uint8Array(signature);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const credential = btoa(binary);

  servers.push({
    urls,
    username,
    credential,
  });

  return servers;
}
