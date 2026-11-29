/**
 * Self-hosted WebRTC Call Signaling over Supabase Realtime Broadcast.
 *
 * Carries call lifecycle events (`invite`, `accept`, `decline`, `cancel`, `end`, `busy`)
 * AND WebRTC negotiation payloads (`offer`, `answer`, `ice-candidate`) over per-user inbox channels.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { WebRtcIceCandidate, WebRtcSessionDescription } from './webrtc-engine.types';

export type CallSignalType =
  | 'invite'
  | 'accept'
  | 'decline'
  | 'cancel'
  | 'end'
  | 'busy'
  | 'offer'
  | 'answer'
  | 'ice-candidate';

export interface CallParticipant {
  id: string;
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
}

export interface CallSignal {
  type: CallSignalType;
  callId: string;
  channelName: string;
  callType?: 'audio' | 'video';
  from: CallParticipant;
  sdp?: WebRtcSessionDescription;
  candidate?: WebRtcIceCandidate;
  sentAt: string;
}

type SignalListener = (signal: CallSignal) => void;

const CALL_EVENT = 'call_signal';

function inboxTopic(userId: string) {
  return `call_inbox_${userId}`;
}

const activeChannels = new Map<string, RealtimeChannel>();
const listeners = new Set<SignalListener>();

/**
 * Listen for call signals addressed to the current user.
 */
export function subscribeToCallInbox(userId: string, onSignal: SignalListener) {
  if (!isSupabaseConfigured || !userId) {
    return { unsubscribe: () => {} };
  }

  const topic = inboxTopic(userId);
  let channel = activeChannels.get(topic);

  if (!channel) {
    channel = supabase.channel(topic, { config: { broadcast: { self: false } } });
    activeChannels.set(topic, channel);

    channel
      .on('broadcast', { event: CALL_EVENT }, ({ payload }) => {
        if (payload && payload.type && payload.callId) {
          listeners.forEach((listener) => listener(payload as CallSignal));
        }
      })
      .subscribe((status, err) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          activeChannels.delete(topic);
          if (err && !String(err).includes('1006')) {
            console.warn('[call-signaling] Inbox subscription status:', status, err);
          }
        }
      });
  }

  listeners.add(onSignal);

  return {
    unsubscribe: () => {
      listeners.delete(onSignal);
    },
  };
}

/**
 * Send a call signal (lifecycle or WebRTC SDP/ICE) to another user's inbox.
 */
export async function sendCallSignal(
  toUserId: string,
  signal: Omit<CallSignal, 'sentAt'>
): Promise<boolean> {
  if (!isSupabaseConfigured || !toUserId) return false;

  const payload: CallSignal = { ...signal, sentAt: new Date().toISOString() };
  const topic = inboxTopic(toUserId);

  let channel = activeChannels.get(topic);

  if (!channel) {
    channel = supabase.channel(topic, { config: { broadcast: { self: false } } });
    activeChannels.set(topic, channel);
  }

  if (String((channel as any).state) !== 'joined') {
    const subscribed = await new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (value: boolean) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      try {
        channel!.subscribe((status) => {
          if (status === 'SUBSCRIBED') finish(true);
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') finish(false);
        });
      } catch (err) {
        console.warn('[call-signaling] Failed to subscribe to recipient inbox:', err);
        finish(false);
      }
      setTimeout(() => finish(String((channel as any).state) === 'joined'), 10_000);
    });

    if (!subscribed) {
      activeChannels.delete(topic);
      await supabase.removeChannel(channel);
      return false;
    }
  }

  try {
    const res = await channel.send({ type: 'broadcast', event: CALL_EVENT, payload });
    return res === 'ok';
  } catch (err) {
    console.warn('[call-signaling] Failed to send signal:', err);
    return false;
  }
}
