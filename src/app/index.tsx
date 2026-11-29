import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlobeVideo } from '@/components/globe-video';
import { PaperAuthModal } from '@/components/paper-auth-modal';
import { useAuth } from '@/context/auth-context';
import { Typography } from '@/constants/theme';

export default function LandingScreen() {
  const insets = useSafeAreaInsets();
  const { isAuthenticated, isLoading } = useAuth();
  const [authModalVisible, setAuthModalVisible] = useState(false);

  // If already authenticated, redirect straight to chats
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace('/chats');
    }
  }, [isAuthenticated, isLoading]);

  const handleGetStarted = () => {
    router.push('/auth');
  };

  // Prevent flash of the startup screen when already authenticated or loading auth state
  if (isLoading || isAuthenticated) {
    return <View style={styles.screen} />;
  }

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      {/* The rotating globe video displayed smoothly in the background */}
      <GlobeVideo />

      {/* Foreground Content */}
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top + 16, 28),
            paddingBottom: Math.max(insets.bottom + 28, 36),
            paddingLeft: Math.max(insets.left + 24, 28),
            paddingRight: Math.max(insets.right + 24, 28),
          },
        ]}>
        {/* Top Header with App Logo */}
        <View style={styles.topBar}>
          <Text style={styles.wordmark}>Saylo</Text>
        </View>

        {/* Flexible center space allowing the rotating globe video to shine through */}
        <View style={styles.centerSpace} />

        {/* Bottom Text Content & Black Get Started Button */}
        <View style={styles.bottomSection}>
          <Text style={styles.mainTitle}>
            Connect with Your Friends{'\n'}Anytime, Anywhere
          </Text>

          {/* Black Get Started Button */}
          <Pressable
            onPress={handleGetStarted}
            style={({ pressed }) => [
              styles.blackButton,
              pressed && styles.blackButtonPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Get Started">
            <Text style={styles.blackButtonText}>Get Started</Text>
          </Pressable>
        </View>
      </View>

      {/* Pinned Paper Note Authentication Modal with hero-chat-girl.jpg in background */}
      <PaperAuthModal
        visible={authModalVisible}
        onClose={() => setAuthModalVisible(false)}
        onSuccess={() => {
          setAuthModalVisible(false);
          router.replace('/chats');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#FFFFFF',
    position: 'relative',
    overflow: 'hidden',
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 540,
    marginHorizontal: 'auto',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
  },
  wordmark: {
    ...Typography.logo,
    fontSize: 30,
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -1,
    ...Platform.select({
      web: { textShadow: '0 2px 8px rgba(0, 0, 0, 0.45)' },
      default: {
        textShadowColor: 'rgba(0, 0, 0, 0.45)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
      },
    }),
  },
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoChit: {
    ...Typography.logo,
    fontSize: 28,
    color: '#FFFFFF',
    letterSpacing: -0.5,
    ...Platform.select({
      web: {
        textShadow: '0 2px 8px rgba(0, 0, 0, 0.45)',
      },
      default: {
        textShadowColor: 'rgba(0, 0, 0, 0.45)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
      },
    }),
  },
  logoChat: {
    ...Typography.logo,
    fontSize: 28,
    color: '#000000',
    letterSpacing: -0.5,
  },
  centerSpace: {
    flex: 1,
    width: '100%',
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
  },
  mainTitle: {
    ...Typography.largeHeading,
    fontSize: 28,
    color: '#111827',
    textAlign: 'center',
    lineHeight: 36,
    letterSpacing: -0.5,
    marginBottom: 26,
    ...Platform.select({
      web: {
        textShadow: '0 2px 8px rgba(255, 255, 255, 0.8)',
      },
    }),
  },
  blackButton: {
    width: '100%',
    height: 58,
    borderRadius: 29,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 12px 28px rgba(0, 0, 0, 0.25)',
      },
      default: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.3,
        shadowRadius: 16,
        elevation: 8,
      },
    }),
  },
  blackButtonPressed: {
    transform: [{ scale: 0.97 }],
    backgroundColor: '#222226',
  },
  blackButtonText: {
    ...Typography.button,
    fontSize: 16.5,
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
