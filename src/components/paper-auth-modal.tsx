import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Platform,
  useWindowDimensions,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';

import { useAuth } from '@/context/auth-context';
import { supabase } from '@/lib/supabase';
import { SayloLogo } from '@/components/saylo-logo';

function GoogleIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <Path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <Path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <Path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </Svg>
  );
}

// Glassmorphism Container: Transparent inside, subtle specular lines & glass border
interface GlassViewProps {
  children?: React.ReactNode;
  style?: any;
  borderRadius?: number;
}

function GlassView({ children, style, borderRadius = 20 }: GlassViewProps) {
  return (
    <View style={[styles.glassCardBase, { borderRadius }, style]}>
      {/* Top 1px Specular Line */}
      <LinearGradient
        colors={['transparent', 'rgba(255, 255, 255, 0.85)', 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.glassSpecularTop}
        pointerEvents="none"
      />
      {/* Left 1px Specular Line */}
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.85)', 'transparent', 'rgba(255, 255, 255, 0.25)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.glassSpecularLeft}
        pointerEvents="none"
      />
      {children}
    </View>
  );
}

interface PaperAuthModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function PaperAuthModal({ visible, onClose, onSuccess }: PaperAuthModalProps) {
  const { width: windowWidth } = useWindowDimensions();
  const { signInWithPassword, signUpWithPassword, signInWithOAuth, isConfigured } = useAuth();

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [identifier, setIdentifier] = useState('');
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleTabChange = (mode: 'signin' | 'signup') => {
    setAuthMode(mode);
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleForgotPassword = async () => {
    const email = identifier.trim();
    if (!email || !email.includes('@')) {
      setErrorMessage('Please enter your email above to receive a reset link');
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      if (isConfigured) {
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        if (error) {
          setErrorMessage(error.message);
        } else {
          setSuccessMessage('Password reset link sent to your email!');
        }
      } else {
        setErrorMessage('Password reset service is currently not configured.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not send reset email');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const email = identifier.trim();
    if (!email) {
      setErrorMessage('Please enter your email address');
      return;
    }
    if (!email.includes('@')) {
      setErrorMessage('Please enter a valid email address (e.g. name@example.com)');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters');
      return;
    }

    if (authMode === 'signup') {
      if (!name.trim()) {
        setErrorMessage('Please enter your full name');
        return;
      }
    }

    setLoading(true);
    try {
      if (authMode === 'signin') {
        const { error } = await signInWithPassword(email, password);
        if (error) {
          setErrorMessage(error.message);
          setLoading(false);
          return;
        }
        setSuccessMessage('Welcome back! Signed in.');
      } else {
        let cleanHandle = handle.trim();
        if (!cleanHandle) {
          cleanHandle = `@${email.split('@')[0]}`;
        } else if (!cleanHandle.startsWith('@')) {
          cleanHandle = `@${cleanHandle}`;
        }

        const { error } = await signUpWithPassword(
          email,
          password,
          name.trim(),
          cleanHandle,
          'manual'
        );
        if (error) {
          setErrorMessage(error.message);
          setLoading(false);
          return;
        }
        setSuccessMessage('Account created! Signing you in...');
      }

      setLoading(false);
      setTimeout(() => {
        if (onSuccess) {
          onSuccess();
        } else {
          onClose();
        }
      }, 500);
    } catch (err: any) {
      setLoading(false);
      setErrorMessage(err?.message || 'Authentication failed. Please try again.');
    }
  };

  if (!visible) return null;

  const cardWidth = Math.min(windowWidth - 32, 390);

  return (
    <Modal
      transparent
      animationType="fade"
      visible={visible}
      onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        {/* Backdrop dismiss */}
        <Pressable
          style={styles.backdropPressable}
          onPress={onClose}
          accessibilityLabel="Close"
        />

        <KeyboardAvoidingView
          style={styles.keyboardContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <GlassView
            borderRadius={32}
            style={[styles.modalCard, { width: cardWidth }]}>
            {/* Background Gradient inside card */}
            <LinearGradient
              colors={['#EDF3FD', '#E5EDFA', '#D9E6F7']}
              style={StyleSheet.absoluteFill}
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
            />

            {/* Close Button top-right */}
            <Pressable
              style={styles.closeButton}
              onPress={onClose}
              accessibilityLabel="Close">
              <Ionicons name="close" size={18} color="#64748B" />
            </Pressable>

            {/* Non-scrollable Single-Page Form Content */}
            <View style={styles.contentWrapper}>
              {/* 3D Elevated Glassmorphic Wave Logo Badge */}
              <GlassView borderRadius={28} style={styles.logoCard}>
                <SayloLogo size={76} />
              </GlassView>

              {/* Title & Spaced Subtitle */}
              <Text style={styles.headingTitle}>
                {authMode === 'signin' ? 'Welcome Back' : 'Create Account'}
              </Text>
              <Text style={styles.headingSubtitle}>
                {authMode === 'signin'
                  ? 'S I G N   I N   T O   C O N T I N U E'
                  : 'S I G N   U P   T O   C O N T I N U E'}
              </Text>

              {/* Segmented Switcher: Sign In / Sign Up */}
              <GlassView borderRadius={16} style={styles.tabSegmentContainer}>
                <Pressable
                  style={[
                    styles.tabSegmentButton,
                    authMode === 'signin' && styles.tabActiveBlack,
                  ]}
                  onPress={() => handleTabChange('signin')}>
                  <Text
                    style={[
                      styles.tabSegmentText,
                      authMode === 'signin'
                        ? styles.tabTextActiveWhite
                        : styles.tabTextInactive,
                    ]}>
                    Sign In
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.tabSegmentButton,
                    authMode === 'signup' && styles.tabActiveBlack,
                  ]}
                  onPress={() => handleTabChange('signup')}>
                  <Text
                    style={[
                      styles.tabSegmentText,
                      authMode === 'signup'
                        ? styles.tabTextActiveWhite
                        : styles.tabTextInactive,
                    ]}>
                    Sign Up
                  </Text>
                </Pressable>
              </GlassView>

              {/* Sign Up Fields: Full Name & Handle */}
              {authMode === 'signup' && (
                <>
                  <GlassView borderRadius={20} style={styles.inputFieldContainer}>
                    <Ionicons
                      name="person-outline"
                      size={18}
                      color="#7B8CA7"
                      style={styles.fieldLeftIcon}
                    />
                    <TextInput
                      style={styles.inputControl}
                      placeholder="Full Name"
                      placeholderTextColor="#94A3B8"
                      value={name}
                      onChangeText={setName}
                      autoCapitalize="words"
                    />
                  </GlassView>

                  <GlassView borderRadius={20} style={styles.inputFieldContainer}>
                    <Ionicons
                      name="at-outline"
                      size={18}
                      color="#7B8CA7"
                      style={styles.fieldLeftIcon}
                    />
                    <TextInput
                      style={styles.inputControl}
                      placeholder="Saylo Handle (@username)"
                      placeholderTextColor="#94A3B8"
                      value={handle}
                      onChangeText={setHandle}
                      autoCapitalize="none"
                    />
                  </GlassView>
                </>
              )}

              {/* Email / Username Input */}
              <GlassView borderRadius={20} style={styles.inputFieldContainer}>
                <Ionicons
                  name="person-outline"
                  size={18}
                  color="#7B8CA7"
                  style={styles.fieldLeftIcon}
                />
                <TextInput
                  style={styles.inputControl}
                  placeholder={
                    authMode === 'signin' ? 'Username or Email' : 'Email Address'
                  }
                  placeholderTextColor="#94A3B8"
                  value={identifier}
                  onChangeText={setIdentifier}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
              </GlassView>

              {/* Password Input */}
              <GlassView borderRadius={20} style={styles.inputFieldContainer}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color="#7B8CA7"
                  style={styles.fieldLeftIcon}
                />
                <TextInput
                  style={styles.inputControl}
                  placeholder="Password"
                  placeholderTextColor="#94A3B8"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                />
                <Pressable
                  style={styles.eyeToggleButton}
                  onPress={() => setShowPassword(!showPassword)}
                  accessibilityLabel="Toggle password visibility">
                  <Ionicons
                    name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                    size={18}
                    color="#7B8CA7"
                  />
                </Pressable>
              </GlassView>

              {/* Options Row */}
              <View style={styles.optionsRow}>
                <Pressable
                  style={styles.checkboxContainer}
                  onPress={() => setRememberMe(!rememberMe)}
                  accessibilityLabel="Remember Me checkbox">
                  <View
                    style={[
                      styles.checkboxBox,
                      rememberMe && styles.checkboxBoxChecked,
                    ]}>
                    {rememberMe && (
                      <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                    )}
                  </View>
                  <Text style={styles.checkboxLabel}>Remember Me</Text>
                </Pressable>

                {authMode === 'signin' && (
                  <Pressable onPress={handleForgotPassword}>
                    <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
                  </Pressable>
                )}
              </View>

              {/* Error Message Alert */}
              {errorMessage && (
                <View style={styles.errorAlert}>
                  <Ionicons name="alert-circle" size={15} color="#DC2626" />
                  <Text style={styles.errorAlertText}>{errorMessage}</Text>
                </View>
              )}

              {/* Success Message Alert */}
              {successMessage && (
                <View style={styles.successAlert}>
                  <Ionicons name="checkmark-circle" size={15} color="#059669" />
                  <Text style={styles.successAlertText}>{successMessage}</Text>
                </View>
              )}

              {/* SOLID BLACK ACTION BUTTON */}
              <Pressable
                onPress={handleSubmit}
                disabled={loading}
                style={({ pressed }) => [
                  styles.blackButtonWrapper,
                  pressed && styles.blackButtonPressed,
                  loading && styles.blackButtonLoading,
                ]}
                accessibilityRole="button">
                <LinearGradient
                  colors={['transparent', 'rgba(255, 255, 255, 0.45)', 'transparent']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.glassSpecularTop}
                  pointerEvents="none"
                />

                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <View style={styles.blackButtonContent}>
                    <Text style={styles.blackButtonText}>
                      {authMode === 'signin' ? 'Login' : 'Create Account'}
                    </Text>
                    <View style={styles.blackButtonArrowBadge}>
                      <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                    </View>
                  </View>
                )}
              </Pressable>

              {/* Divider */}
              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR CONTINUE WITH</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* 2 Glass Social Buttons: Google and Apple (App Store) */}
              <View style={styles.socialButtonsRow}>
                {/* Google */}
                <Pressable
                  onPress={async () => {
                    setSuccessMessage('Signing in with Google...');
                    try {
                      if (!isConfigured || !signInWithOAuth) {
                        setErrorMessage('Google sign in is currently not configured.');
                        return;
                      }
                      const { error } = await signInWithOAuth('google');
                      if (error) {
                        setErrorMessage(error.message);
                        return;
                      }
                      setTimeout(() => {
                        if (onSuccess) onSuccess();
                        else onClose();
                      }, 600);
                    } catch (err: any) {
                      setErrorMessage(err?.message || 'Failed to sign in with Google');
                    }
                  }}
                  style={({ pressed }) => [pressed && styles.socialButtonPressed]}
                  accessibilityLabel="Sign in with Google">
                  <GlassView borderRadius={16} style={styles.socialButton}>
                    <GoogleIcon />
                  </GlassView>
                </Pressable>

                {/* Apple (App Store) */}
                <Pressable
                  onPress={async () => {
                    setSuccessMessage('Signing in with Apple...');
                    try {
                      if (!isConfigured || !signInWithOAuth) {
                        setErrorMessage('Apple sign in is currently not configured.');
                        return;
                      }
                      const { error } = await signInWithOAuth('apple');
                      if (error) {
                        setErrorMessage(error.message);
                        return;
                      }
                      setTimeout(() => {
                        if (onSuccess) onSuccess();
                        else onClose();
                      }, 600);
                    } catch (err: any) {
                      setErrorMessage(err?.message || 'Failed to sign in with Apple');
                    }
                  }}
                  style={({ pressed }) => [pressed && styles.socialButtonPressed]}
                  accessibilityLabel="Sign in with Apple">
                  <GlassView borderRadius={16} style={styles.socialButton}>
                    <Ionicons name="logo-apple" size={22} color="#000000" />
                  </GlassView>
                </Pressable>
              </View>

              {/* Switch Prompt */}
              <Pressable
                style={styles.switchModePrompt}
                onPress={() =>
                  handleTabChange(authMode === 'signin' ? 'signup' : 'signin')
                }>
                <Text style={styles.switchPromptText}>
                  {authMode === 'signin'
                    ? "Don't have an account? "
                    : 'Already have an account? '}
                  <Text style={styles.switchPromptAction}>
                    {authMode === 'signin' ? 'Sign Up' : 'Sign In'}
                  </Text>
                </Text>
              </Pressable>
            </View>
          </GlassView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 16, 30, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(8px)',
      },
    }),
  },
  backdropPressable: {
    ...StyleSheet.absoluteFill,
  },
  keyboardContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassCardBase: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.45)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.7)',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        boxShadow:
          '0 8px 32px 0 rgba(31, 38, 135, 0.08), inset 0 1px 1px 0 rgba(255, 255, 255, 0.95)',
      },
      default: {
        shadowColor: '#284880',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.1,
        shadowRadius: 10,
        elevation: 2,
      },
    }),
  },
  glassSpecularTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    zIndex: 10,
  },
  glassSpecularLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1.5,
    bottom: 0,
    zIndex: 10,
  },
  modalCard: {
    width: '100%',
    position: 'relative',
  },
  closeButton: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  contentWrapper: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 20,
  },
  logoCard: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoImage: {
    width: 50,
    height: 50,
  },
  headingTitle: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 2,
    textAlign: 'center',
    color: '#0F1B3B',
  },
  headingSubtitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 10,
    textAlign: 'center',
    color: '#7584A2',
  },
  tabSegmentContainer: {
    flexDirection: 'row',
    padding: 3,
    marginBottom: 11,
    width: '100%',
    maxWidth: 240,
  },
  tabSegmentButton: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  tabActiveBlack: {
    backgroundColor: '#000000',
  },
  tabSegmentText: {
    fontSize: 12,
    fontWeight: '600',
  },
  tabTextActiveWhite: {
    fontWeight: '700',
    color: '#FFFFFF',
  },
  tabTextInactive: {
    color: '#7584A2',
  },
  inputFieldContainer: {
    width: '100%',
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    borderColor: 'rgba(255, 255, 255, 0.75)',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        boxShadow:
          '0 6px 20px 0 rgba(0, 0, 0, 0.05), inset 0 1px 1px 0 rgba(255, 255, 255, 0.95)',
      },
      default: {
        shadowColor: '#1E293B',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
        elevation: 2,
      },
    }),
  },
  fieldLeftIcon: {
    marginRight: 9,
  },
  inputControl: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#0F1B3B',
    height: '100%',
    padding: 0,
  },
  eyeToggleButton: {
    padding: 5,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  optionsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 1,
    marginBottom: 11,
    paddingHorizontal: 2,
  },
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.6,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 7,
    backgroundColor: 'transparent',
  },
  checkboxBoxChecked: {
    backgroundColor: '#000000',
    borderColor: '#000000',
  },
  checkboxLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  forgotPasswordText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#000000',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  errorAlert: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(254, 242, 242, 0.85)',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 6,
    marginBottom: 8,
  },
  errorAlertText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#B91C1C',
    lineHeight: 15,
  },
  successAlert: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(240, 253, 244, 0.85)',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 6,
    marginBottom: 8,
  },
  successAlertText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '600',
    color: '#15803D',
    lineHeight: 15,
  },
  blackButtonWrapper: {
    width: '100%',
    height: 48,
    borderRadius: 24,
    backgroundColor: '#000000',
    overflow: 'hidden',
    marginBottom: 11,
    position: 'relative',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow:
          '0 8px 20px rgba(0, 0, 0, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.3)',
      },
      default: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
        elevation: 6,
      },
    }),
  },
  blackButtonPressed: {
    transform: [{ scale: 0.98 }],
    backgroundColor: '#1E1E24',
  },
  blackButtonLoading: {
    opacity: 0.8,
  },
  blackButtonContent: {
    width: '100%',
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    position: 'relative',
  },
  blackButtonText: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  blackButtonArrowBadge: {
    position: 'absolute',
    right: 11,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dividerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 9,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(110, 140, 190, 0.22)',
  },
  dividerText: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.6,
    color: '#7584A2',
    marginHorizontal: 10,
  },
  socialButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 9,
  },
  socialButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  socialButtonPressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.85,
  },
  switchModePrompt: {
    marginBottom: 2,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  switchPromptText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7584A2',
  },
  switchPromptAction: {
    color: '#000000',
    fontWeight: '700',
  },
});
