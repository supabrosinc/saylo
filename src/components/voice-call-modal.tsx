import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Image,
  Pressable,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useCall } from '@/context/call-context';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const mm = m < 10 ? `0${m}` : `${m}`;
  const ss = s < 10 ? `0${s}` : `${s}`;
  return `${mm}:${ss}`;
}

export function VoiceCallOverlay() {
  const insets = useSafeAreaInsets();
  const {
    activeCall,
    callDuration,
    isMuted,
    isCameraOff,
    isSpeakerOn,
    localStream,
    remoteStream,
    acceptCall,
    declineCall,
    endCall,
    toggleMute,
    toggleCamera,
    toggleSpeaker,
    flipCamera,
    attachLocalVideo,
    attachRemoteVideo,
  } = useCall();

  const [pulseAnim] = useState(() => new Animated.Value(1));
  const [NativeRtcView, setNativeRtcView] = useState<any>(null);
  const localVideoRef = useRef<any>(null);
  const remoteVideoRef = useRef<any>(null);

  const isVideo = activeCall?.callType === 'video';
  const isIncoming = activeCall?.isIncoming && activeCall.status === 'incoming';
  const isConnected = activeCall?.status === 'connected';

  // Load RTCView on native platforms if react-native-webrtc is installed in dev build
  useEffect(() => {
    if (Platform.OS !== 'web' && isVideo && !NativeRtcView) {
      const modName = 'react-native-webrtc';
      import(/* @vite-ignore */ modName)
        .then((mod) => {
          if (mod?.RTCView) {
            setNativeRtcView(() => mod.RTCView);
          }
        })
        .catch(() => {});
    }
  }, [isVideo, NativeRtcView]);

  useEffect(() => {
    if (activeCall) {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.15,
            duration: 1000,
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: Platform.OS !== 'web',
          }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
  }, [activeCall, pulseAnim]);

  // Attach WebRTC MediaStreams to HTML <video> elements on Web
  useEffect(() => {
    if (Platform.OS === 'web' && isVideo) {
      if (localVideoRef.current && localStream && !isCameraOff) {
        attachLocalVideo(localVideoRef.current);
      }
      if (remoteVideoRef.current && remoteStream) {
        attachRemoteVideo(remoteVideoRef.current);
      }
    }
  }, [isVideo, isConnected, isCameraOff, localStream, remoteStream, attachLocalVideo, attachRemoteVideo]);

  if (!activeCall) return null;

  const remote = activeCall.remoteUser;
  const initial = (remote.name ? remote.name.charAt(0) : 'U').toUpperCase();

  const getStatusText = () => {
    switch (activeCall.status) {
      case 'outgoing':
        return isVideo ? 'Video Calling...' : 'Calling...';
      case 'incoming':
        return isVideo ? 'Incoming Video Call...' : 'Incoming Voice Call...';
      case 'connecting':
        return 'Connecting...';
      case 'connected':
        return formatDuration(callDuration);
      case 'ended':
        return 'Call Ended';
      default:
        return '';
    }
  };

  const nativeRemoteUrl =
    Platform.OS !== 'web' && remoteStream && typeof remoteStream.toURL === 'function'
      ? remoteStream.toURL()
      : null;
  const nativeLocalUrl =
    Platform.OS !== 'web' && localStream && typeof localStream.toURL === 'function'
      ? localStream.toURL()
      : null;

  return (
    <Modal visible={Boolean(activeCall)} transparent animationType="fade">
      <View style={styles.overlay}>
        {/* Full-bleed background */}
        <LinearGradient
          colors={['#0F172A', '#1E1B4B', '#020617']}
          style={StyleSheet.absoluteFill}
        />

        {/* Video Mode: Remote & Local Video Viewports */}
        {isVideo && (
          <View style={StyleSheet.absoluteFill}>
            {Platform.OS === 'web' ? (
              <>
                {/* Remote Video Stream (Web) */}
                <video
                  ref={(el) => {
                    remoteVideoRef.current = el;
                    if (el && remoteStream) attachRemoteVideo(el);
                  }}
                  autoPlay
                  playsInline
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    backgroundColor: '#020617',
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    display: isConnected && remoteStream ? 'block' : 'none',
                  }}
                />

                {/* Local Video Picture-in-Picture / Viewfinder (Web) */}
                <video
                  ref={(el) => {
                    localVideoRef.current = el;
                    if (el && localStream && !isCameraOff) attachLocalVideo(el);
                  }}
                  autoPlay
                  playsInline
                  muted
                  style={
                    isConnected
                      ? {
                          width: 112,
                          height: 158,
                          objectFit: 'cover',
                          position: 'absolute',
                          top: Math.max(insets.top + 70, 90),
                          right: 20,
                          borderRadius: 16,
                          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
                          border: '2px solid rgba(255, 255, 255, 0.25)',
                          backgroundColor: '#1E293B',
                          zIndex: 20,
                          display: isCameraOff ? 'none' : 'block',
                        }
                      : {
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          backgroundColor: '#0F172A',
                          zIndex: 5,
                          display: isCameraOff ? 'none' : 'block',
                        }
                  }
                />
              </>
            ) : NativeRtcView ? (
              <>
                {isConnected && nativeRemoteUrl && (
                  <NativeRtcView
                    streamURL={nativeRemoteUrl}
                    style={StyleSheet.absoluteFill}
                    objectFit="cover"
                  />
                )}
                {!isCameraOff && nativeLocalUrl && (
                  <NativeRtcView
                    streamURL={nativeLocalUrl}
                    zOrder={1}
                    mirror
                    objectFit="cover"
                    style={
                      isConnected
                        ? [styles.nativeLocalPip, { top: Math.max(insets.top + 70, 90) }]
                        : StyleSheet.absoluteFill
                    }
                  />
                )}
              </>
            ) : (
              <View style={StyleSheet.absoluteFill} />
            )}
          </View>
        )}

        {/* Top bar info */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top + 20, 40) }]}>
          <View style={styles.secureBadge}>
            <Ionicons
              name={isVideo ? 'videocam' : 'shield-checkmark'}
              size={14}
              color="#38BDF8"
              style={{ marginRight: 6 }}
            />
            <Text style={styles.secureText}>
              {isVideo ? 'DTLS-SRTP Encrypted Video' : 'DTLS-SRTP Encrypted Voice'}
            </Text>
          </View>
        </View>

        {/* Center avatar & info (shown when in audio call or connecting) */}
        {(!isVideo || !isConnected) && (
          <View style={styles.centerSection}>
            <Animated.View style={[styles.avatarPulseWrapper, { transform: [{ scale: pulseAnim }] }]}>
              <View style={styles.avatarRingOuter}>
                <View style={styles.avatarRingInner}>
                  {remote.avatarUrl ? (
                    <Image source={{ uri: remote.avatarUrl }} style={styles.avatarImg} />
                  ) : (
                    <View style={styles.avatarFallback}>
                      <Text style={styles.avatarInitial}>{initial}</Text>
                    </View>
                  )}
                </View>
              </View>
            </Animated.View>

            <Text style={styles.remoteName}>{remote.name}</Text>
            <Text style={styles.callStatus}>{getStatusText()}</Text>
          </View>
        )}

        {/* In Video Call Connected Overlay HUD */}
        {isVideo && isConnected && (
          <View style={[styles.videoCallHeader, { top: Math.max(insets.top + 75, 95) }]}>
            <Text style={styles.videoRemoteName}>{remote.name}</Text>
            <Text style={styles.videoDuration}>{formatDuration(callDuration)}</Text>
          </View>
        )}

        {/* Bottom controls */}
        <View style={[styles.bottomControls, { paddingBottom: Math.max(insets.bottom + 30, 40) }]}>
          {isIncoming ? (
            <View style={styles.incomingButtonsRow}>
              <Pressable style={[styles.actionBtn, styles.declineBtn]} onPress={declineCall}>
                <Ionicons name="call" size={28} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
                <Text style={styles.actionBtnLabel}>Decline</Text>
              </Pressable>

              <Pressable style={[styles.actionBtn, styles.acceptBtn]} onPress={acceptCall}>
                <Ionicons name={isVideo ? 'videocam' : 'call'} size={28} color="#FFFFFF" />
                <Text style={styles.actionBtnLabel}>Accept</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.inCallControlsWrapper}>
              <View style={styles.inCallRow}>
                {/* Mute Mic */}
                <Pressable
                  style={[styles.smallBtn, isMuted && styles.smallBtnActive]}
                  onPress={toggleMute}>
                  <Ionicons
                    name={isMuted ? 'mic-off' : 'mic'}
                    size={24}
                    color={isMuted ? '#EF4444' : '#FFFFFF'}
                  />
                  <Text style={styles.smallBtnLabel}>{isMuted ? 'Unmute' : 'Mute'}</Text>
                </Pressable>

                {/* Camera Toggle & Flip */}
                {isVideo && (
                  <>
                    <Pressable
                      style={[styles.smallBtn, isCameraOff && styles.smallBtnActive]}
                      onPress={toggleCamera}>
                      <Ionicons
                        name={isCameraOff ? 'videocam-off' : 'videocam'}
                        size={24}
                        color={isCameraOff ? '#EF4444' : '#FFFFFF'}
                      />
                      <Text style={styles.smallBtnLabel}>{isCameraOff ? 'Cam Off' : 'Cam On'}</Text>
                    </Pressable>

                    <Pressable style={styles.smallBtn} onPress={() => void flipCamera()}>
                      <Ionicons name="camera-reverse-outline" size={24} color="#FFFFFF" />
                      <Text style={styles.smallBtnLabel}>Flip</Text>
                    </Pressable>
                  </>
                )}

                {/* Speaker */}
                <Pressable
                  style={[styles.smallBtn, isSpeakerOn && styles.smallBtnActive]}
                  onPress={toggleSpeaker}>
                  <Ionicons
                    name={isSpeakerOn ? 'volume-high' : 'volume-medium'}
                    size={24}
                    color="#FFFFFF"
                  />
                  <Text style={styles.smallBtnLabel}>Speaker</Text>
                </Pressable>
              </View>

              {/* End Call */}
              <Pressable style={[styles.actionBtn, styles.endCallBtn]} onPress={endCall}>
                <Ionicons name="call" size={30} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: '#0F172A',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nativeLocalPip: {
    width: 112,
    height: 158,
    position: 'absolute',
    right: 20,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    backgroundColor: '#1E293B',
    zIndex: 20,
  },
  topBar: {
    alignItems: 'center',
    width: '100%',
    zIndex: 30,
  },
  secureBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  secureText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  videoCallHeader: {
    position: 'absolute',
    left: 24,
    zIndex: 25,
  },
  videoRemoteName: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  videoDuration: {
    fontSize: 14,
    fontWeight: '600',
    color: '#38BDF8',
    marginTop: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  centerSection: {
    alignItems: 'center',
    zIndex: 15,
  },
  avatarPulseWrapper: {
    marginBottom: 24,
  },
  avatarRingOuter: {
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarRingInner: {
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: 'rgba(99, 102, 241, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: 120,
    height: 120,
    borderRadius: 60,
  },
  avatarFallback: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#6366F1',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: {
    fontSize: 48,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  remoteName: {
    fontSize: 26,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  callStatus: {
    fontSize: 16,
    fontWeight: '500',
    color: '#94A3B8',
  },
  bottomControls: {
    width: '100%',
    paddingHorizontal: 24,
    alignItems: 'center',
    zIndex: 30,
  },
  incomingButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
  },
  inCallControlsWrapper: {
    width: '100%',
    alignItems: 'center',
    gap: 28,
  },
  inCallRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  smallBtn: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  smallBtnLabel: {
    color: '#E2E8F0',
    fontSize: 11,
    marginTop: 4,
    fontWeight: '500',
  },
  actionBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  acceptBtn: {
    backgroundColor: '#10B981',
  },
  declineBtn: {
    backgroundColor: '#EF4444',
  },
  endCallBtn: {
    backgroundColor: '#EF4444',
  },
  actionBtnLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
  },
});
