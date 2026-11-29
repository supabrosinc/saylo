import React, { useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/context/theme-context';
import { Typography } from '@/constants/theme';

interface NewActionSheetProps {
  visible: boolean;
  onClose: () => void;
  onSelectOption: (option: 'new_chat' | 'new_contact' | 'new_community') => void;
}

export function NewActionSheet({ visible, onClose, onSelectOption }: NewActionSheetProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { isDark, colors } = useAppTheme();

  const opacity = useSharedValue(0);
  const translateY = useSharedValue(120);

  useEffect(() => {
    if (visible) {
      opacity.value = withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) });
      translateY.value = withSpring(0, { damping: 18, stiffness: 160 });
    } else {
      opacity.value = withTiming(0, { duration: 160 });
      translateY.value = 120;
    }
  }, [visible, opacity, translateY]);

  const animatedBackdropStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  if (!visible) return null;

  const cardWidth = Math.min(windowWidth - 40, 390);

  return (
    <Modal
      transparent
      animationType="none"
      visible={visible}
      onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        {/* Blurred / dimmed backdrop */}
        <Animated.View style={[styles.backdrop, animatedBackdropStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityLabel="Close action sheet"
          />
        </Animated.View>

        {/* Bottom Container holding the rounded card + Cancel button */}
        <Animated.View
          style={[
            styles.sheetContainer,
            { width: cardWidth, paddingBottom: Math.max(insets.bottom + 16, 24) },
            animatedSheetStyle,
          ]}>
          {/* Main Action Card */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
                borderWidth: isDark ? 1 : 0,
              },
            ]}>
            {/* Option 1: New Chat */}
            <Pressable
              style={({ pressed }) => [
                styles.optionRow,
                pressed && (isDark ? styles.optionRowPressedDark : styles.optionRowPressed),
              ]}
              onPress={() => {
                onSelectOption('new_chat');
                onClose();
              }}>
              <View style={styles.iconContainer}>
                <Ionicons name="chatbubble-outline" size={21} color={colors.text} />
              </View>
              <View style={styles.textContainer}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>New Chat</Text>
                <Text style={[styles.optionSubtitle, { color: colors.textSecondary }]}>
                  Send a message to your contact
                </Text>
              </View>
            </Pressable>

            <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

            {/* Option 2: New Contact */}
            <Pressable
              style={({ pressed }) => [
                styles.optionRow,
                pressed && (isDark ? styles.optionRowPressedDark : styles.optionRowPressed),
              ]}
              onPress={() => {
                onSelectOption('new_contact');
                onClose();
              }}>
              <View style={styles.iconContainer}>
                <Ionicons name="person-add-outline" size={20} color={colors.text} />
              </View>
              <View style={styles.textContainer}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>New Contact</Text>
                <Text style={[styles.optionSubtitle, { color: colors.textSecondary }]}>
                  Add a contact to be able to send message
                </Text>
              </View>
            </Pressable>

            <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

            {/* Option 3: New Community */}
            <Pressable
              style={({ pressed }) => [
                styles.optionRow,
                pressed && (isDark ? styles.optionRowPressedDark : styles.optionRowPressed),
              ]}
              onPress={() => {
                onSelectOption('new_community');
                onClose();
              }}>
              <View style={styles.iconContainer}>
                <Ionicons name="people-outline" size={22} color={colors.text} />
              </View>
              <View style={styles.textContainer}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>New Community</Text>
                <Text style={[styles.optionSubtitle, { color: colors.textSecondary }]}>
                  Join the community around you
                </Text>
              </View>
            </Pressable>
          </View>

          {/* Cancel Button below the card */}
          <Pressable
            style={({ pressed }) => [
              styles.cancelButton,
              {
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
                borderWidth: isDark ? 1 : 0,
              },
              pressed && (isDark ? styles.cancelButtonPressedDark : styles.cancelButtonPressed),
            ]}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Cancel">
            <Text style={[styles.cancelButtonText, { color: colors.text }]}>Cancel</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.42)',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(8px)',
      },
    }),
  },
  sheetContainer: {
    alignItems: 'center',
    zIndex: 20,
  },
  card: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 26,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginBottom: 16,
    ...Platform.select({
      web: {
        boxShadow: '0 18px 45px rgba(0, 0, 0, 0.18)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.18,
        shadowRadius: 20,
        elevation: 12,
      },
    }),
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 14,
  },
  optionRowPressed: {
    backgroundColor: 'rgba(0, 0, 0, 0.03)',
  },
  optionRowPressedDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  iconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  textContainer: {
    flex: 1,
  },
  optionTitle: {
    ...Typography.chatName,
    fontSize: 15.5,
    color: '#0F172A',
    marginBottom: 2,
    letterSpacing: -0.2,
  },
  optionSubtitle: {
    ...Typography.message,
    fontSize: 12.5,
    color: '#94A3B8',
    letterSpacing: -0.1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E2E8F0',
    marginLeft: 50,
  },
  cancelButton: {
    width: 140,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 6px 18px rgba(0, 0, 0, 0.12)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.14,
        shadowRadius: 10,
        elevation: 6,
      },
    }),
  },
  cancelButtonPressed: {
    backgroundColor: '#F8FAFC',
    transform: [{ scale: 0.98 }],
  },
  cancelButtonPressedDark: {
    backgroundColor: '#1E293B',
    transform: [{ scale: 0.98 }],
  },
  cancelButtonText: {
    ...Typography.button,
    fontSize: 15,
    color: '#0F172A',
  },
});
