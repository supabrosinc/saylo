import React, { useEffect, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { G, Path } from 'react-native-svg';
import { useAppTheme } from '@/context/theme-context';

export interface TransactionStatusModalProps {
  visible: boolean;
  status: 'processing' | 'success';
  title?: string;
  subtitle?: string;
  buttonText?: string;
  onDone?: () => void;
  onClose?: () => void;
}

function ProcessingAirplane() {
  const [floatAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: 1,
          duration: 1100,
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1100,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim]);

  const translateY = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -6],
  });
  const translateX = floatAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 4],
  });

  return (
    <Animated.View style={{ transform: [{ translateY }, { translateX }] }}>
      <Svg width={104} height={82} viewBox="0 0 100 80" fill="none">
        {/* Motion lines behind tail */}
        <Path d="M 18 46 L 28 40" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
        <Path d="M 22 58 L 36 48" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
        <Path d="M 30 70 L 42 60" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
        <Path d="M 44 74 L 52 68" stroke="#22C55E" strokeWidth="2" strokeLinecap="round" />

        {/* Paper airplane facets */}
        {/* Main upper wing facet */}
        <Path d="M 90 18 L 32 44 L 58 54 Z" fill="#22C55E" />
        {/* Right fold facet */}
        <Path d="M 90 18 L 58 54 L 80 52 Z" fill="#15803D" />
        {/* Keel facet */}
        <Path d="M 58 54 L 54 66 L 68 56 Z" fill="#166534" />
      </Svg>
    </Animated.View>
  );
}

function SuccessRosette() {
  const [scaleAnim] = useState(() => new Animated.Value(0.65));

  useEffect(() => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      friction: 5.5,
      tension: 65,
      useNativeDriver: true,
    }).start();
  }, [scaleAnim]);

  const rosettePath =
    'M 50.0 23.0 Q 60.8 16.7, 65.9 28.2 Q 78.3 29.4, 75.7 41.7 Q 85.0 50.0, 75.7 58.3 Q 78.3 70.6, 65.9 71.8 Q 60.8 83.3, 50.0 77.0 Q 39.2 83.3, 34.1 71.8 Q 21.7 70.6, 24.3 58.3 Q 15.0 50.0, 24.3 41.7 Q 21.7 29.4, 34.1 28.2 Q 39.2 16.7, 50.0 23.0 Z';

  return (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <Svg width={96} height={96} viewBox="0 0 100 100" fill="none">
        {/* 3D Dark Green Offset Shadow */}
        <G transform="translate(0, 4)">
          <Path d={rosettePath} fill="#15803D" />
        </G>
        {/* Main Rosette Shape */}
        <Path d={rosettePath} fill="#22C55E" />
        {/* White Checkmark */}
        <Path
          d="M 38 50 L 46 58 L 62 42"
          stroke="#FFFFFF"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

export function TransactionStatusModal({
  visible,
  status,
  title,
  subtitle,
  buttonText = 'Nice one!',
  onDone,
  onClose,
}: TransactionStatusModalProps) {
  const insets = useSafeAreaInsets();
  const { isDark } = useAppTheme();

  const isSuccess = status === 'success';
  const defaultTitle = isSuccess ? 'Success!' : 'Processing...';
  const defaultSubtitle = isSuccess
    ? 'Your transfer was successful'
    : 'Your transfer is processing';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose || onDone}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={isSuccess ? (onDone || onClose) : undefined}
        />
        <View
          style={[
            styles.sheetContainer,
            {
              backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
              paddingBottom: Math.max(insets.bottom + 24, 38),
            },
          ]}>
          {/* Top handle pill */}
          <View
            style={[
              styles.handlePill,
              { backgroundColor: isDark ? '#475569' : '#E2E8F0' },
            ]}
          />

          {/* Icon Area */}
          <View style={styles.iconArea}>
            {isSuccess ? <SuccessRosette /> : <ProcessingAirplane />}
          </View>

          {/* Title & Subtitle */}
          <Text style={[styles.title, { color: isDark ? '#FFFFFF' : '#0F172A' }]}>
            {title || defaultTitle}
          </Text>
          <Text style={[styles.subtitle, { color: isDark ? '#94A3B8' : '#64748B' }]}>
            {subtitle || defaultSubtitle}
          </Text>

          {/* Success Action Button */}
          {isSuccess && (
            <Pressable
              style={({ pressed }) => [
                styles.actionBtn,
                { backgroundColor: isDark ? '#FFFFFF' : '#18181B' },
                pressed && { opacity: 0.88, transform: [{ scale: 0.98 }] },
              ]}
              onPress={onDone || onClose}
              accessibilityRole="button"
              accessibilityLabel={buttonText}>
              <Text
                style={[
                  styles.actionBtnText,
                  { color: isDark ? '#0F172A' : '#FFFFFF' },
                ]}>
                {buttonText}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    paddingHorizontal: 28,
    paddingTop: 12,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 12,
  },
  handlePill: {
    width: 44,
    height: 4.5,
    borderRadius: 2.5,
    marginBottom: 28,
  },
  iconArea: {
    height: 94,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 14.5,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
    maxWidth: 280,
  },
  actionBtn: {
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  actionBtnText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
