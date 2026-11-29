import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '@/context/auth-context';
import {
  allocateOutgoingCall,
  respondToCallOnBackend,
  describeWebRtcError,
} from '@/services/call-backend-service';
import {
  startPeerConnection,
  createWebRtcOffer,
  handleOfferAndCreateAnswer,
  handleWebRtcAnswer,
  addWebRtcIceCandidate,
  setMicMuted,
  setCameraMuted,
  setSpeakerEnabled,
  switchCamera,
  attachStreamToVideo,
  closePeerConnection,
} from '@/services/webrtc-engine';
import type { WebRtcSessionDescription } from '@/services/webrtc-engine.types';
import {
  subscribeToCallInbox,
  sendCallSignal,
  CallSignal,
  CallParticipant,
} from '@/services/call-signaling-service';
import { ringtoneService } from '@/services/ringtone-service';
import { showAlert } from '@/utils/clipboard';

export type CallStatus = 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected' | 'ended';
export type CallType = 'audio' | 'video';

export interface ActiveCall {
  callId: string;
  channelName: string;
  callType: CallType;
  remoteUser: CallParticipant;
  isIncoming: boolean;
  status: CallStatus;
  startedAt?: number;
}

interface CallContextType {
  activeCall: ActiveCall | null;
  callDuration: number;
  isMuted: boolean;
  isCameraOff: boolean;
  isSpeakerOn: boolean;
  localStream: any;
  remoteStream: any;
  startCall: (user: CallParticipant, type?: CallType) => Promise<void>;
  startVoiceCall: (user: CallParticipant) => Promise<void>;
  startVideoCall: (user: CallParticipant) => Promise<void>;
  acceptCall: () => Promise<void>;
  declineCall: () => Promise<void>;
  endCall: () => Promise<void>;
  toggleMute: () => void;
  toggleCamera: () => void;
  toggleSpeaker: () => void;
  flipCamera: () => Promise<void>;
  attachLocalVideo: (element: any) => void;
  attachRemoteVideo: (element: any) => void;
}

const CallContext = createContext<CallContextType | null>(null);
const RING_TIMEOUT_MS = 40_000;

export function CallProvider({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const currentUserId = user?.id || profile?.id;
  const currentUserName = profile?.name || user?.user_metadata?.name || 'Saylo User';
  const currentUserAvatar = profile?.avatar_url || user?.user_metadata?.avatar_url || null;

  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const activeCallRef = useRef<ActiveCall | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [localStream, setLocalStream] = useState<any>(null);
  const [remoteStream, setRemoteStream] = useState<any>(null);

  const pendingOfferRef = useRef<{ callId: string; sdp: WebRtcSessionDescription } | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peerReadyRef = useRef(false);

  const clearRingTimeout = useCallback(() => {
    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
  }, []);

  const stopSounds = useCallback(() => {
    try {
      ringtoneService.stop();
    } catch (e) {
      console.warn('Error stopping sound:', e);
    }
  }, []);

  const cleanupMediaState = useCallback(() => {
    clearRingTimeout();
    peerReadyRef.current = false;
    pendingOfferRef.current = null;
    closePeerConnection();
    setLocalStream(null);
    setRemoteStream(null);
    setIsMuted(false);
    setIsCameraOff(false);
  }, [clearRingTimeout]);

  // End active call helper
  const endCall = useCallback(
    async (overrideAction?: 'cancel' | 'missed' | 'end') => {
      stopSounds();
      const current = activeCallRef.current;
      const action =
        overrideAction || (current?.status === 'outgoing' ? 'cancel' : 'end');

      if (current && currentUserId) {
        void sendCallSignal(current.remoteUser.id, {
          type: action === 'missed' ? 'cancel' : action,
          callId: current.callId,
          channelName: current.channelName,
          callType: current.callType,
          from: {
            id: currentUserId,
            name: currentUserName,
            avatarUrl: currentUserAvatar,
          },
        });
        void respondToCallOnBackend(current.callId, action);
      }

      setActiveCall((prev) => (prev ? { ...prev, status: 'ended' } : null));
      cleanupMediaState();
      setTimeout(() => {
        setActiveCall(null);
        setCallDuration(0);
      }, 600);
    },
    [cleanupMediaState, currentUserAvatar, currentUserId, currentUserName, stopSounds]
  );

  // Sound effects & timer for connected duration
  useEffect(() => {
    if (activeCall?.status === 'outgoing') {
      ringtoneService.startOutgoingRingtone();
    } else if (activeCall?.status === 'incoming') {
      ringtoneService.startIncomingRingtone();
    } else if (activeCall?.status === 'connected') {
      ringtoneService.playConnectedChime();
    } else {
      ringtoneService.stop();
    }

    if (activeCall?.status !== 'connected') {
      return;
    }

    const timer = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);

    return () => {
      clearInterval(timer);
    };
  }, [activeCall?.status]);

  // Subscribe to caller inbox for incoming calls & WebRTC SDP/ICE signaling
  useEffect(() => {
    if (!currentUserId) return;

    const sub = subscribeToCallInbox(currentUserId, async (signal: CallSignal) => {
      const current = activeCallRef.current;

      if (signal.type === 'invite') {
        if (current && current.status !== 'idle' && current.status !== 'ended') {
          void sendCallSignal(signal.from.id, {
            type: 'busy',
            callId: signal.callId,
            channelName: signal.channelName,
            callType: signal.callType || 'audio',
            from: {
              id: currentUserId,
              name: currentUserName,
              avatarUrl: currentUserAvatar,
            },
          });
          return;
        }

        setCallDuration(0);
        setActiveCall({
          callId: signal.callId,
          channelName: signal.channelName,
          callType: signal.callType || 'audio',
          remoteUser: signal.from,
          isIncoming: true,
          status: 'incoming',
        });
      } else if (signal.type === 'accept') {
        // Caller receives callee's accept -> create and send WebRTC SDP Offer
        if (current && current.callId === signal.callId && !current.isIncoming) {
          clearRingTimeout();
          stopSounds();
          setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : null));
          try {
            const offer = await createWebRtcOffer();
            await sendCallSignal(current.remoteUser.id, {
              type: 'offer',
              callId: current.callId,
              channelName: current.channelName,
              callType: current.callType,
              sdp: offer,
              from: {
                id: currentUserId,
                name: currentUserName,
                avatarUrl: currentUserAvatar,
              },
            });
          } catch (err) {
            console.warn('[Call] Failed creating WebRTC offer:', err);
            void endCall('end');
          }
        }
      } else if (signal.type === 'offer' && signal.sdp) {
        if (current && current.callId === signal.callId) {
          if (!peerReadyRef.current) {
            pendingOfferRef.current = { callId: signal.callId, sdp: signal.sdp };
            return;
          }
          try {
            const answer = await handleOfferAndCreateAnswer(signal.sdp);
            await sendCallSignal(current.remoteUser.id, {
              type: 'answer',
              callId: current.callId,
              channelName: current.channelName,
              callType: current.callType,
              sdp: answer,
              from: {
                id: currentUserId,
                name: currentUserName,
                avatarUrl: currentUserAvatar,
              },
            });
          } catch (err) {
            console.warn('[Call] Failed handling WebRTC offer:', err);
          }
        }
      } else if (signal.type === 'answer' && signal.sdp) {
        if (current && current.callId === signal.callId) {
          try {
            await handleWebRtcAnswer(signal.sdp);
            setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
          } catch (err) {
            console.warn('[Call] Failed handling WebRTC answer:', err);
          }
        }
      } else if (signal.type === 'ice-candidate' && signal.candidate) {
        if (current && current.callId === signal.callId) {
          await addWebRtcIceCandidate(signal.candidate);
        }
      } else if (
        signal.type === 'decline' ||
        signal.type === 'cancel' ||
        signal.type === 'busy' ||
        signal.type === 'end'
      ) {
        if (current && current.callId === signal.callId) {
          stopSounds();
          setActiveCall((prev) => (prev ? { ...prev, status: 'ended' } : null));
          cleanupMediaState();
          setTimeout(() => {
            setActiveCall(null);
            setCallDuration(0);
          }, 1200);
        }
      }
    });

    return () => {
      sub.unsubscribe();
    };
  }, [cleanupMediaState, clearRingTimeout, currentUserAvatar, currentUserId, currentUserName, endCall, stopSounds]);

  // Start outgoing call (Self-Hosted WebRTC + coturn)
  const startCall = useCallback(
    async (remoteUser: CallParticipant, type: CallType = 'audio') => {
      if (!currentUserId) {
        showAlert('Sign In Required', `Please sign in to make ${type} calls.`);
        return;
      }

      const allocated = await allocateOutgoingCall(remoteUser.id, type);
      if (allocated.errorCode) {
        showAlert('Cannot Place Call', allocated.errorMessage || 'User is unavailable.');
        return;
      }

      const { callId, roomName: channelName, iceServers } = allocated;

      setCallDuration(0);
      setIsMuted(false);
      setIsCameraOff(false);
      setRemoteStream(null);

      setActiveCall({
        callId,
        channelName,
        callType: type,
        remoteUser,
        isIncoming: false,
        status: 'outgoing',
      });

      try {
        const stream = await startPeerConnection(
          { isVideo: type === 'video', iceServers },
          {
            onLocalStream: (s) => setLocalStream(s),
            onRemoteStream: (s) => {
              setRemoteStream(s);
              stopSounds();
              setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
            },
            onIceCandidate: (candidate) => {
              void sendCallSignal(remoteUser.id, {
                type: 'ice-candidate',
                callId,
                channelName,
                callType: type,
                candidate,
                from: {
                  id: currentUserId,
                  name: currentUserName,
                  avatarUrl: currentUserAvatar,
                },
              });
            },
            onConnectionStateChange: (state) => {
              if (state === 'connected') {
                stopSounds();
                setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
              }
            },
            onDisconnected: () => {
              void endCall('end');
            },
          }
        );
        setLocalStream(stream);
        peerReadyRef.current = true;
      } catch (err: any) {
        console.warn('[Call] Caller WebRTC init failed:', err);
        stopSounds();
        showAlert('Call Error', describeWebRtcError(err));
        void endCall('cancel');
        return;
      }

      const sent = await sendCallSignal(remoteUser.id, {
        type: 'invite',
        callId,
        channelName,
        callType: type,
        from: {
          id: currentUserId,
          name: currentUserName,
          avatarUrl: currentUserAvatar,
        },
      });

      if (!sent) {
        console.warn('[Call] Could not deliver call signal to recipient');
      }

      // Auto-timeout if recipient doesn't answer within 40s
      clearRingTimeout();
      ringTimeoutRef.current = setTimeout(() => {
        if (activeCallRef.current?.callId === callId && activeCallRef.current?.status === 'outgoing') {
          void endCall('missed');
        }
      }, RING_TIMEOUT_MS);
    },
    [clearRingTimeout, currentUserAvatar, currentUserId, currentUserName, endCall, stopSounds]
  );

  const startVoiceCall = useCallback(
    (userParticipant: CallParticipant) => startCall(userParticipant, 'audio'),
    [startCall]
  );

  const startVideoCall = useCallback(
    (userParticipant: CallParticipant) => startCall(userParticipant, 'video'),
    [startCall]
  );

  // Accept incoming call
  const acceptCall = useCallback(async () => {
    stopSounds();
    const current = activeCallRef.current;
    if (!current || !currentUserId) return;

    setActiveCall((prev) => (prev ? { ...prev, status: 'connecting' } : null));

    try {
      const { iceServers } = await respondToCallOnBackend(current.callId, 'accept');

      const stream = await startPeerConnection(
        { isVideo: current.callType === 'video', iceServers },
        {
          onLocalStream: (s) => setLocalStream(s),
          onRemoteStream: (s) => {
            setRemoteStream(s);
            setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
          },
          onIceCandidate: (candidate) => {
            void sendCallSignal(current.remoteUser.id, {
              type: 'ice-candidate',
              callId: current.callId,
              channelName: current.channelName,
              callType: current.callType,
              candidate,
              from: {
                id: currentUserId,
                name: currentUserName,
                avatarUrl: currentUserAvatar,
              },
            });
          },
          onConnectionStateChange: (state) => {
            if (state === 'connected') {
              setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
            }
          },
          onDisconnected: () => {
            void endCall('end');
          },
        }
      );

      setLocalStream(stream);
      peerReadyRef.current = true;

      // Tell caller we accepted so they send the SDP Offer
      await sendCallSignal(current.remoteUser.id, {
        type: 'accept',
        callId: current.callId,
        channelName: current.channelName,
        callType: current.callType,
        from: {
          id: currentUserId,
          name: currentUserName,
          avatarUrl: currentUserAvatar,
        },
      });

      // If an offer already arrived while setting up local media, answer it immediately
      if (pendingOfferRef.current && pendingOfferRef.current.callId === current.callId) {
        const offer = pendingOfferRef.current.sdp;
        pendingOfferRef.current = null;
        const answer = await handleOfferAndCreateAnswer(offer);
        await sendCallSignal(current.remoteUser.id, {
          type: 'answer',
          callId: current.callId,
          channelName: current.channelName,
          callType: current.callType,
          sdp: answer,
          from: {
            id: currentUserId,
            name: currentUserName,
            avatarUrl: currentUserAvatar,
          },
        });
      }
    } catch (err: any) {
      console.warn('[Call] Receiver error joining WebRTC call:', err);
      showAlert('Call Error', describeWebRtcError(err));
      void endCall('end');
    }
  }, [currentUserAvatar, currentUserId, currentUserName, endCall, stopSounds]);

  // Decline incoming call
  const declineCall = useCallback(async () => {
    stopSounds();
    const current = activeCallRef.current;
    if (!current || !currentUserId) return;

    await sendCallSignal(current.remoteUser.id, {
      type: 'decline',
      callId: current.callId,
      channelName: current.channelName,
      callType: current.callType,
      from: {
        id: currentUserId,
        name: currentUserName,
        avatarUrl: currentUserAvatar,
      },
    });
    void respondToCallOnBackend(current.callId, 'decline');

    cleanupMediaState();
    setActiveCall(null);
    setCallDuration(0);
  }, [cleanupMediaState, currentUserAvatar, currentUserId, currentUserName, stopSounds]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      void setMicMuted(next);
      return next;
    });
  }, []);

  const toggleCamera = useCallback(() => {
    setIsCameraOff((prev) => {
      const next = !prev;
      void setCameraMuted(next);
      return next;
    });
  }, []);

  const toggleSpeaker = useCallback(() => {
    setIsSpeakerOn((prev) => {
      const next = !prev;
      void setSpeakerEnabled(next);
      return next;
    });
  }, []);

  const flipCamera = useCallback(async () => {
    const updated = await switchCamera();
    if (updated) {
      setLocalStream(updated);
    }
  }, []);

  const attachLocalVideo = useCallback(
    (domElement: any) => {
      if (localStream) {
        attachStreamToVideo(localStream, domElement);
      }
    },
    [localStream]
  );

  const attachRemoteVideo = useCallback(
    (domElement: any) => {
      if (remoteStream) {
        attachStreamToVideo(remoteStream, domElement);
      }
    },
    [remoteStream]
  );

  return (
    <CallContext.Provider
      value={{
        activeCall,
        callDuration,
        isMuted,
        isCameraOff,
        isSpeakerOn,
        localStream,
        remoteStream,
        startCall,
        startVoiceCall,
        startVideoCall,
        acceptCall,
        declineCall,
        endCall: () => endCall(),
        toggleMute,
        toggleCamera,
        toggleSpeaker,
        flipCamera,
        attachLocalVideo,
        attachRemoteVideo,
      }}>
      {children}
    </CallContext.Provider>
  );
}

export function useCall() {
  const context = useContext(CallContext);
  if (!context) {
    throw new Error('useCall must be used within a CallProvider');
  }
  return context;
}
