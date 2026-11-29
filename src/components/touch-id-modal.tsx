import React, { useState, useEffect, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  withSequence,
  Easing,
  interpolate,
} from 'react-native-reanimated';

interface TouchIdModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function TouchIdModal({ visible, onClose, onSuccess }: TouchIdModalProps) {
  const [status, setStatus] = useState<'idle' | 'scanning' | 'success'>('idle');

  // Reanimated values
  const scale = useSharedValue(0.92);
  const opacity = useSharedValue(0);
  const pulse = useSharedValue(1);

  // Entrance / exit animations
  useEffect(() => {
    if (visible) {
      scale.value = withTiming(1, { duration: 250, easing: Easing.out(Easing.cubic) });
      opacity.value = withTiming(1, { duration: 200 });
    } else {
      scale.value = 0.92;
      opacity.value = 0;
    }
  }, [visible, opacity, scale]);

  // Pulse animation during scanning
  useEffect(() => {
    if (status === 'scanning') {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.15, { duration: 550, easing: Easing.inOut(Easing.quad) }),
          withTiming(1.0, { duration: 550, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        true
      );

      const timer = setTimeout(() => {
        pulse.value = 1;
        setStatus('success');

        const proceedTimer = setTimeout(() => {
          if (onSuccess) {
            onSuccess();
          } else {
            onClose();
            router.push('/explore');
          }
        }, 1200);

        return () => clearTimeout(proceedTimer);
      }, 1600);

      return () => {
        clearTimeout(timer);
      };
    } else {
      pulse.value = 1;
    }
  }, [status, onClose, onSuccess, pulse]);

  const animatedCardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const animatedPulseStyle = useAnimatedStyle(() => {
    const ringOpacity = interpolate(pulse.value, [1, 1.15], [0.6, 0.1]);
    return {
      transform: [{ scale: pulse.value }],
      opacity: ringOpacity,
    };
  });

  const handleStartScan = useCallback(() => {
    setStatus('scanning');
  }, []);

  const handleClose = useCallback(() => {
    setStatus('idle');
    onClose();
  }, [onClose]);

  if (!visible) return null;

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={status === 'scanning' ? undefined : handleClose}>
        <Animated.View style={[styles.card, animatedCardStyle]}>
          {/* Header pill */}
          <View style={styles.dragPill} />

          <Text style={styles.title}>Touch ID Verification</Text>
          <Text style={styles.subtitle}>
            {status === 'idle' && 'Tap the fingerprint sensor below to authenticate transaction'}
            {status === 'scanning' && 'Scanning biometric signature...'}
            {status === 'success' && 'Identity confirmed! Proceeding...'}
          </Text>

          {/* Sensor button with pulse ring */}
          <View style={styles.sensorContainer}>
            {status === 'scanning' && (
              <Animated.View style={[styles.pulseRing, animatedPulseStyle]} />
            )}

            <Pressable
              onPress={handleStartScan}
              style={({ pressed }) => [
                styles.sensorButton,
                status === 'scanning' && styles.sensorButtonScanning,
                status === 'success' && styles.sensorButtonSuccess,
                pressed && status === 'idle' && styles.sensorButtonPressed,
              ]}>
              {status === 'idle' && (
                <Ionicons name="finger-print" size={54} color="#5232A4" />
              )}
              {status === 'scanning' && (
                <Ionicons name="finger-print" size={54} color="#7F53EB" />
              )}
              {status === 'success' && (
                <Ionicons name="checkmark-circle" size={56} color="#10B981" />
              )}
            </Pressable>
          </View>

          {/* Status badge */}
          <View
            style={[
              styles.statusBadge,
              status === 'success' ? styles.statusBadgeSuccess : styles.statusBadgeNormal,
            ]}>
            <View
              style={[
                styles.dot,
                status === 'success'
                  ? styles.dotSuccess
                  : status === 'scanning'
                  ? styles.dotScanning
                  : styles.dotIdle,
              ]}
            />
            <Text
              style={[
                styles.statusText,
                status === 'success' && styles.statusTextSuccess,
              ]}>
              {status === 'idle' && 'Touch ID Ready'}
              {status === 'scanning' && 'Verifying...'}
              {status === 'success' && 'Transaction Approved'}
            </Text>
          </View>

          {/* Actions */}
          <View style={styles.buttonRow}>
            {status !== 'success' && (
              <Pressable style={styles.cancelBtn} onPress={handleClose}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            )}

            {status === 'idle' && (
              <Pressable style={styles.scanBtn} onPress={handleStartScan}>
                <Text style={styles.scanBtnText}>Verify Now</Text>
              </Pressable>
            )}
          </View>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 8, 38, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1E1738',
    borderRadius: 28,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    ...Platform.select({
      web: {
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.4,
        shadowRadius: 24,
        elevation: 12,
      },
    }),
  },
  dragPill: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    color: '#B6ACDE',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 26,
    paddingHorizontal: 12,
  },
  sensorContainer: {
    width: 104,
    height: 104,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    position: 'relative',
  },
  pulseRing: {
    position: 'absolute',
    width: 124,
    height: 124,
    borderRadius: 62,
    backgroundColor: '#8259EE',
  },
  sensorButton: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      web: {
        boxShadow: '0 8px 24px rgba(74, 38, 155, 0.35)',
      },
      default: {
        shadowColor: '#5232A4',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 16,
        elevation: 8,
      },
    }),
  },
  sensorButtonScanning: {
    backgroundColor: '#F3EEFF',
    borderWidth: 2,
    borderColor: '#7F53EB',
  },
  sensorButtonSuccess: {
    backgroundColor: '#ECFDF5',
    borderWidth: 2,
    borderColor: '#10B981',
  },
  sensorButtonPressed: {
    transform: [{ scale: 0.94 }],
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    marginBottom: 24,
  },
  statusBadgeNormal: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  statusBadgeSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotIdle: {
    backgroundColor: '#A78BFA',
  },
  dotScanning: {
    backgroundColor: '#F59E0B',
  },
  dotSuccess: {
    backgroundColor: '#10B981',
  },
  statusText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#D4CCF1',
  },
  statusTextSuccess: {
    color: '#34D399',
  },
  buttonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#B6ACDE',
  },
  scanBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#7F53EB',
    alignItems: 'center',
  },
  scanBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
