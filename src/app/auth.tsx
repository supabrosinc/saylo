import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Platform,
  useWindowDimensions,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Keyboard,
  Animated,
  Modal,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { showAlert } from '@/utils/clipboard';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/context/auth-context';
import { Typography } from '@/constants/theme';
import { SayloLogo } from '@/components/saylo-logo';

const HERO_IMAGE = require('@/assets/images/hero-chat-girl.jpg');

// Multi-color Google G Icon
function GoogleIcon() {
  return (
    <Svg width={18} height={18} viewBox="0 0 48 48">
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

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function isoDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateFromIso(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
}

function formatDob(value: string) {
  const date = dateFromIso(value);
  return date ? date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

function DobCalendar({
  visible,
  value,
  onClose,
  onSelect,
}: {
  visible: boolean;
  value: string;
  onClose: () => void;
  onSelect: (value: string) => void;
}) {
  const today = new Date();
  const [monthDate, setMonthDate] = useState(new Date(today.getFullYear() - 18, today.getMonth(), 1));
  const [draft, setDraft] = useState(value);
  const [showYearPicker, setShowYearPicker] = useState(false);
  const overlayAnim = useRef(new Animated.Value(0)).current;
  const cardAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    const selected = dateFromIso(value);
    setDraft(value);
    setShowYearPicker(false);
    setMonthDate(selected ? new Date(selected.getFullYear(), selected.getMonth(), 1) : new Date(today.getFullYear() - 18, today.getMonth(), 1));
    overlayAnim.setValue(0);
    cardAnim.setValue(0);
    Animated.parallel([
      Animated.timing(overlayAnim, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(cardAnim, { toValue: 1, tension: 70, friction: 9, useNativeDriver: true }),
    ]).start();
  }, [visible, value]);

  const firstDay = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).getDay();
  const daysInMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDay + 1;
    return day > 0 && day <= daysInMonth ? new Date(monthDate.getFullYear(), monthDate.getMonth(), day) : null;
  });
  const canGoNext = monthDate.getFullYear() < today.getFullYear() || monthDate.getMonth() < today.getMonth();
  const years = Array.from({ length: today.getFullYear() - 1899 }, (_, index) => today.getFullYear() - index);

  const close = () => onClose();
  const confirm = () => {
    if (draft) onSelect(draft);
    close();
  };

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={close}>
      <Animated.View style={[styles.calendarOverlay, { opacity: overlayAnim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <Animated.View style={[styles.calendarCard, { transform: [{ translateY: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [48, 0] }) }, { scale: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}>
          <View style={styles.calendarHandle} />
          <View style={styles.calendarHeader}>
            <View>
              <Text style={styles.calendarEyebrow}>YOUR BIRTHDAY</Text>
              <Text style={styles.calendarTitle}>When were you born?</Text>
            </View>
            <Pressable onPress={close} style={styles.calendarClose} accessibilityLabel="Close calendar">
              <Ionicons name="close" size={19} color="#CBD5E1" />
            </Pressable>
          </View>
          <Pressable style={styles.calendarMonthRow} onPress={() => setShowYearPicker((current) => !current)} accessibilityRole="button" accessibilityLabel="Choose birth year">
            <View style={styles.calendarArrowPlaceholder} />
            <View style={styles.calendarMonthLabel}>
              <Text style={styles.calendarMonth}>{showYearPicker ? 'Choose your birth year' : `${MONTH_NAMES[monthDate.getMonth()]} ${monthDate.getFullYear()}`}</Text>
              <Ionicons name={showYearPicker ? 'chevron-up' : 'chevron-down'} size={16} color="#FF8A6D" />
            </View>
            <View style={styles.calendarArrowPlaceholder} />
          </Pressable>
          {showYearPicker ? (
            <ScrollView style={styles.calendarYearScroll} contentContainerStyle={styles.calendarYearGrid} showsVerticalScrollIndicator={false}>
              {years.map((year) => {
                const isSelectedYear = monthDate.getFullYear() === year;
                return (
                  <Pressable key={year} onPress={() => { setMonthDate(new Date(year, monthDate.getMonth(), 1)); setShowYearPicker(false); }} style={[styles.calendarYear, isSelectedYear && styles.calendarYearSelected]}>
                    <Text style={[styles.calendarYearText, isSelectedYear && styles.calendarYearTextSelected]}>{year}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <>
              <View style={styles.calendarMonthNavRow}>
                <Pressable onPress={() => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1))} style={styles.calendarArrow}>
                  <Ionicons name="chevron-back" size={18} color="#FFFFFF" />
                </Pressable>
                <Text style={styles.calendarNavHint}>Choose a month</Text>
                <Pressable disabled={!canGoNext} onPress={() => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1))} style={[styles.calendarArrow, !canGoNext && styles.calendarArrowDisabled]}>
                  <Ionicons name="chevron-forward" size={18} color={canGoNext ? '#FFFFFF' : '#475569'} />
                </Pressable>
              </View>
              <View style={styles.calendarWeekRow}>{WEEKDAYS.map((day, index) => <Text key={`${day}-${index}`} style={styles.calendarWeekday}>{day}</Text>)}</View>
              <View style={styles.calendarGrid}>
                {cells.map((date, index) => {
                  if (!date) return <View key={`empty-${index}`} style={styles.calendarDay} />;
                  const valueForDay = isoDate(date);
                  const isSelected = draft === valueForDay;
                  const isToday = isoDate(today) === valueForDay;
                  const isFuture = date > today;
                  return (
                    <Pressable key={valueForDay} disabled={isFuture} onPress={() => setDraft(valueForDay)} style={[styles.calendarDay, isSelected && styles.calendarDaySelected, isToday && !isSelected && styles.calendarDayToday, isFuture && styles.calendarDayDisabled]}>
                      <Text style={[styles.calendarDayText, isSelected && styles.calendarDayTextSelected, isFuture && styles.calendarDayTextDisabled]}>{date.getDate()}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
          <View style={styles.calendarFooter}>
            <Text style={styles.calendarHint}>{draft ? formatDob(draft) : 'Select your date of birth'}</Text>
            <Pressable disabled={!draft} onPress={confirm} style={({ pressed }) => [styles.calendarDone, !draft && styles.calendarDoneDisabled, pressed && styles.calendarDonePressed]}>
              <Text style={styles.calendarDoneText}>Confirm date</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

export default function AuthScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const {
    sendOtp,
    verifyOtp,
    completeRegistration,
    signInWithOAuth,
    isConfigured,
    isAuthenticated,
    isRegistrationPending,
  } = useAuth();

  useEffect(() => {
    if (isAuthenticated && !isRegistrationPending) {
      router.replace('/chats');
    }
  }, [isAuthenticated, isRegistrationPending]);

  // Screen view state: 'landing' (social buttons) or 'email' (in-page email OTP area)
  const [viewMode, setViewMode] = useState<'landing' | 'email'>('landing');

  // Manual registration adds a profile step after email verification.
  const [otpStep, setOtpStep] = useState<'enter_email' | 'enter_otp' | 'complete_profile'>('enter_email');
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [username, setUsername] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [isDobCalendarVisible, setIsDobCalendarVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<'apple' | 'google' | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState(false);

  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const otpInputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  // Animations
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const successScaleAnim = useRef(new Animated.Value(0)).current;

  const triggerShake = () => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 8, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  };

  const triggerSuccessAnim = () => {
    setIsVerified(true);
    Animated.spring(successScaleAnim, {
      toValue: 1,
      tension: 60,
      friction: 6,
      useNativeDriver: true,
    }).start();
  };

  // Auto-scroll input above the keyboard whenever keyboard appears or field is focused
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        setKeyboardVisible(true);
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 80);
      }
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setKeyboardVisible(false);
      }
    );

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleInputFocus = (field: 'email' | 'otp') => {
    setFocusedField(field);
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 120);
  };

  const handleSocialAuth = async (provider: 'Apple' | 'Google') => {
    const method = provider.toLowerCase() as 'google' | 'apple';
    setSocialLoading(method);
    setErrorMessage(null);
    try {
      if (!isConfigured || !signInWithOAuth) {
        setErrorMessage(`${provider} sign in is currently not configured.`);
        setSocialLoading(null);
        return;
      }

      const { error } = await signInWithOAuth(method);
      if (error) {
        setErrorMessage(error.message);
        setSocialLoading(null);
        return;
      }

      setSocialLoading(null);
    } catch (err: any) {
      setErrorMessage(err?.message || `Failed to sign in with ${provider}`);
      setSocialLoading(null);
    }
  };

  // Step 1: Send OTP to email
  const handleSendEmailOtp = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address');
      return;
    }

    setLoading(true);
    try {
      const { error } = await sendOtp(cleanEmail);
      if (error) {
        setErrorMessage(error.message || 'Could not send verification code.');
        setLoading(false);
        return;
      }

      setSuccessMessage(`We sent a 6-digit verification code to ${cleanEmail}`);
      setOtpStep('enter_otp');
      setLoading(false);
    } catch (err: any) {
      setLoading(false);
      setErrorMessage(err?.message || 'Failed to send OTP code. Please try again.');
    }
  };

  // Step 2: Verify OTP and log user in
  const executeVerification = async (codeToVerify: string) => {
    setErrorMessage(null);
    setSuccessMessage(null);

    const cleanCode = codeToVerify.trim();
    if (!cleanCode || cleanCode.length < 6) {
      setErrorMessage('Please enter the 6-digit code sent to your email');
      triggerShake();
      return;
    }

    setLoading(true);
    try {
      const { error } = await verifyOtp(email.trim(), cleanCode, authMode);
      if (error) {
        setErrorMessage(error.message || 'Invalid or expired code. Please try again.');
        setLoading(false);
        triggerShake();
        return;
      }

      setLoading(false);
      if (authMode === 'register') {
        setOtpStep('complete_profile');
        return;
      }

      triggerSuccessAnim();
    } catch (err: any) {
      setLoading(false);
      setErrorMessage(err?.message || 'Verification failed. Please check the code.');
      triggerShake();
    }
  };

  const handleCompleteRegistration = async () => {
    setErrorMessage(null);
    const cleanUsername = username.trim().replace(/^@+/, '');
    const cleanDate = dateOfBirth.trim();

    if (!/^[a-zA-Z0-9_]{3,24}$/.test(cleanUsername)) {
      setErrorMessage('Choose a username with 3–24 letters, numbers, or underscores.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate) || Number.isNaN(Date.parse(cleanDate))) {
      setErrorMessage('Enter your date of birth in YYYY-MM-DD format.');
      return;
    }

    setLoading(true);
    const { error } = await completeRegistration(cleanUsername, `@${cleanUsername}`, cleanDate);
    setLoading(false);
    if (error) {
      setErrorMessage(error.message);
      return;
    }
    triggerSuccessAnim();
  };

  const handleOtpChange = (val: string) => {
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setOtpCode(cleaned);
    setErrorMessage(null);

    // Auto verify once 6th digit is entered
    if (cleaned.length === 6) {
      executeVerification(cleaned);
    }
  };

  const handleVerifyOtp = async () => {
    executeVerification(otpCode);
  };

  const handleResendOtp = async () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setLoading(true);
    try {
      const { error } = await sendOtp(email.trim());
      if (error) {
        setErrorMessage(error.message || 'Could not resend code');
      } else {
        setSuccessMessage('A new verification code has been sent!');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not resend code');
    } finally {
      setLoading(false);
    }
  };

  const maxContentWidth = Math.min(windowWidth - 48, 380);

  const startEmailFlow = (mode: 'signin' | 'register') => {
    setAuthMode(mode);
    setViewMode('email');
    setOtpStep('enter_email');
    setOtpCode('');
    setUsername('');
    setDateOfBirth('');
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="light" />

      {/* Layer 1: Ambient Top Hero Image */}
      <View style={[styles.heroImageContainer, { height: windowHeight * 0.52 }]}>
        <ExpoImage
          source={HERO_IMAGE}
          style={styles.heroImage}
          contentFit="cover"
          priority="high"
        />

        {/* Ambient Darkened Color Overlay */}
        <View style={styles.heroVeil} />

        {/* Vertical Fade Gradient to deep black background */}
        <LinearGradient
          colors={['transparent', 'rgba(10, 10, 12, 0.45)', 'rgba(10, 10, 12, 0.88)', '#0A0A0C']}
          locations={[0, 0.45, 0.78, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      </View>

      {/* Back button when inside email view */}
      {viewMode === 'email' && (
        <View style={[styles.backButtonContainer, { top: Math.max(insets.top + 10, 18) }]}>
          <Pressable
            style={({ pressed }) => [styles.backButton, pressed && styles.backButtonPressed]}
            onPress={() => {
              if (otpStep === 'complete_profile') {
                setOtpStep('enter_otp');
                setErrorMessage(null);
              } else if (otpStep === 'enter_otp') {
                setOtpStep('enter_email');
                setOtpCode('');
                setErrorMessage(null);
                setSuccessMessage(null);
              } else {
                setViewMode('landing');
                setErrorMessage(null);
                setSuccessMessage(null);
              }
            }}
            accessibilityRole="button"
            accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </Pressable>
        </View>
      )}

      {/* Foreground Content Drawer */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 10 : 0}
        style={styles.keyboardAvoid}>
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={[
            styles.scrollContent,
            (viewMode === 'email' && otpStep !== 'enter_otp' && !keyboardVisible) && styles.scrollContentActive,
            {
              paddingTop: Math.max(insets.top + 20, 24),
              paddingBottom: keyboardVisible
                ? Math.max(insets.bottom + 16, 20)
                : Math.max(insets.bottom + 12, 16),
              paddingLeft: Math.max(insets.left + 20, 20),
              paddingRight: Math.max(insets.right + 20, 20),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          bounces={false}
          showsVerticalScrollIndicator={false}>
          <View style={[styles.contentBlock, { maxWidth: maxContentWidth }, (viewMode === 'email' && otpStep === 'enter_otp') && styles.contentBlockBottom]}>
            {/* Brand Identity: Official Logo Badge (hidden during OTP entry so card stays grounded at bottom) */}
            {!(viewMode === 'email' && otpStep === 'enter_otp') && (
              <View style={styles.brandSection}>
                <View style={styles.logoBadge}>
                  <SayloLogo size={44} />
                </View>
              </View>
            )}

            {viewMode === 'landing' ? (
              /* VIEW A: Landing Screen with Apple, Google, sign in and registration */
              <View style={styles.viewBlock}>
                <View style={styles.actionsColumn}>
                  {/* 1. Continue with Apple */}
                  <Pressable
                    style={({ pressed }) => [
                      styles.whitePillButton,
                      pressed && styles.pillButtonPressed,
                    ]}
                    onPress={() => handleSocialAuth('Apple')}
                    disabled={socialLoading !== null}
                    accessibilityRole="button"
                    accessibilityLabel="Continue with Apple">
                    {socialLoading === 'apple' ? (
                      <ActivityIndicator size="small" color="#000000" />
                    ) : (
                      <View style={styles.pillButtonContent}>
                        <Ionicons name="logo-apple" size={19} color="#000000" style={styles.pillLeftIcon} />
                        <Text style={styles.whitePillText}>Continue with Apple</Text>
                      </View>
                    )}
                  </Pressable>

                  {/* 2. Continue with Google */}
                  <Pressable
                    style={({ pressed }) => [
                      styles.whitePillButton,
                      pressed && styles.pillButtonPressed,
                    ]}
                    onPress={() => handleSocialAuth('Google')}
                    disabled={socialLoading !== null}
                    accessibilityRole="button"
                    accessibilityLabel="Continue with Google">
                    {socialLoading === 'google' ? (
                      <ActivityIndicator size="small" color="#000000" />
                    ) : (
                      <View style={styles.pillButtonContent}>
                        <View style={styles.pillLeftIcon}>
                          <GoogleIcon />
                        </View>
                        <Text style={styles.whitePillText}>Continue with Google</Text>
                      </View>
                    )}
                  </Pressable>

                  {/* 3. Sign in with email */}
                  <Pressable
                    style={({ pressed }) => [
                      styles.darkPillButton,
                      pressed && styles.pillButtonPressed,
                    ]}
                    onPress={() => startEmailFlow('signin')}
                    accessibilityRole="button"
                    accessibilityLabel="Continue with email">
                    <View style={styles.pillButtonContent}>
                      <Ionicons name="mail-outline" size={17} color="#FFFFFF" style={styles.pillLeftIcon} />
                      <Text style={styles.darkPillText}>Sign in with email</Text>
                    </View>
                  </Pressable>

                  {/* 4. Manual registration */}
                  <Pressable
                    style={({ pressed }) => [
                      styles.outlinePillButton,
                      pressed && styles.pillButtonPressed,
                    ]}
                    onPress={() => startEmailFlow('register')}
                    accessibilityRole="button"
                    accessibilityLabel="Register with email">
                    <View style={styles.pillButtonContent}>
                      <Ionicons name="person-add-outline" size={17} color="#FFFFFF" style={styles.pillLeftIcon} />
                      <Text style={styles.darkPillText}>Register with email</Text>
                    </View>
                  </Pressable>
                </View>

                {/* Social error alert if any */}
                {errorMessage && (
                  <View style={styles.socialErrorAlert}>
                    <Ionicons name="alert-circle" size={14} color="#F87171" />
                    <Text style={styles.socialErrorText}>{errorMessage}</Text>
                  </View>
                )}

                {/* Legal Links Footer */}
                <View style={styles.footerRow}>
                  <Pressable
                    onPress={() => showAlert('Privacy Policy', 'Saylo protects your account and messages with encrypted transport and strict access controls.')}
                    accessibilityRole="link">
                    <Text style={styles.footerLink}>Privacy policy</Text>
                  </Pressable>
                  <View style={styles.footerDot} />
                  <Pressable
                    onPress={() => showAlert('Terms of Service', 'By using Saylo, you agree to our community safety and respectful communication guidelines.')}
                    accessibilityRole="link">
                    <Text style={styles.footerLink}>Terms of service</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              /* VIEW B: Email OTP and manual registration details */
              <View style={styles.viewBlock}>
                {otpStep === 'enter_email' ? (
                  <>
                    <Text style={styles.otpHeaderTitle}>Enter your email</Text>
                    <Text style={styles.otpHeaderSubtitle}>
                      {authMode === 'register'
                        ? 'Verify your email first, then choose your Saylo username.'
                        : 'We will send a one-time code to verify and log you in.'}
                    </Text>

                    {/* Email Input Field */}
                    <View
                      style={[
                        styles.inputBox,
                        focusedField === 'email' && styles.inputBoxFocused,
                      ]}>
                      <Ionicons
                        name="mail-outline"
                        size={17}
                        color={focusedField === 'email' ? '#FFFFFF' : '#64748B'}
                        style={styles.inputLeftIcon}
                      />
                      <TextInput
                        style={styles.inputField}
                        placeholder="name@example.com"
                        placeholderTextColor="#64748B"
                        value={email}
                        onChangeText={setEmail}
                        onFocus={() => handleInputFocus('email')}
                        onBlur={() => setFocusedField(null)}
                        autoCapitalize="none"
                        keyboardType="email-address"
                        autoCorrect={false}
                      />
                    </View>

                    {/* Error message */}
                    {errorMessage && (
                      <View style={styles.alertError}>
                        <Ionicons name="alert-circle" size={14} color="#F87171" />
                        <Text style={styles.alertErrorText}>{errorMessage}</Text>
                      </View>
                    )}

                    {/* Send OTP Button */}
                    <Pressable
                      style={({ pressed }) => [
                        styles.whitePillButton,
                        pressed && styles.pillButtonPressed,
                      ]}
                      onPress={handleSendEmailOtp}
                      disabled={loading}
                      accessibilityRole="button"
                      accessibilityLabel="Continue">
                      {loading ? (
                        <ActivityIndicator size="small" color="#000000" />
                      ) : (
                        <Text style={styles.whitePillText}>Continue</Text>
                      )}
                    </Pressable>
                  </>
                ) : otpStep === 'complete_profile' ? (
                  <View style={styles.profileFormCard}>
                    <Text style={styles.pinCardTitle}>Finish your Saylo profile</Text>
                    <Text style={styles.pinCardSubtitle}>
                      Your email is confirmed. Add a username and date of birth to create your account.
                    </Text>

                    <Text style={styles.profileFieldLabel}>Username</Text>
                    <View style={styles.inputBox}>
                      <Ionicons name="at-outline" size={17} color="#64748B" style={styles.inputLeftIcon} />
                      <TextInput
                        style={styles.inputField}
                        placeholder="your_username"
                        placeholderTextColor="#64748B"
                        value={username}
                        onChangeText={setUsername}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                    </View>

                    <Text style={styles.profileFieldLabel}>Date of birth</Text>
                    <Pressable
                      style={({ pressed }) => [styles.inputBox, pressed && styles.inputBoxPressed]}
                      onPress={() => setIsDobCalendarVisible(true)}
                      accessibilityRole="button"
                      accessibilityLabel="Choose date of birth">
                      <Ionicons name="calendar-outline" size={17} color="#64748B" style={styles.inputLeftIcon} />
                      <Text style={[styles.datePickerValue, !dateOfBirth && styles.datePickerPlaceholder]}>
                        {dateOfBirth ? formatDob(dateOfBirth) : 'Choose your date of birth'}
                      </Text>
                      <Ionicons name="chevron-down" size={16} color="#94A3B8" />
                    </Pressable>

                    {errorMessage && (
                      <View style={styles.alertError}>
                        <Ionicons name="alert-circle" size={14} color="#F87171" />
                        <Text style={styles.alertErrorText}>{errorMessage}</Text>
                      </View>
                    )}

                    <Pressable
                      style={({ pressed }) => [styles.whitePillButton, pressed && styles.pillButtonPressed]}
                      onPress={handleCompleteRegistration}
                      disabled={loading}>
                      {loading ? <ActivityIndicator size="small" color="#000000" /> : (
                        <Text style={styles.whitePillText}>Create my Saylo account</Text>
                      )}
                    </Pressable>
                  </View>
                ) : isVerified ? (
                  /* VIEW C: Pinterest "Verified successfully" Success Card with Glowing Orange Checkmark */
                  <Animated.View
                    style={[
                      styles.verifiedCard,
                      {
                        opacity: successScaleAnim,
                        transform: [{ scale: successScaleAnim }],
                      },
                    ]}>
                    <Text style={styles.verifiedTitle}>Verified successfully</Text>
                    <View style={styles.glowBoxWrapper}>
                      <LinearGradient
                        colors={['#FF6B4A', '#E04F2E', '#C23818']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.glowBoxInner}>
                        <Ionicons name="checkmark" size={28} color="#FFFFFF" />
                      </LinearGradient>
                    </View>
                  </Animated.View>
                ) : (
                  /* VIEW B: Pinterest Sleek Modern Dark Verification Card */
                  <Animated.View
                    style={[
                      styles.pinCard,
                      {
                        transform: [{ translateX: shakeAnim }],
                      },
                    ]}>
                    {/* Pull bar indicator */}
                    <View style={styles.cardPullBar} />

                    <Text style={styles.pinCardTitle}>{"Let's verify your email"}</Text>
                    <Text style={styles.pinCardSubtitle}>
                      {"We've sent a 6-digit code to "}
                      <Text style={styles.pinCardEmail}>{email}</Text>
                      {".\nIt'll auto-verify once entered."}
                    </Text>

                    {/* Hidden Actual Input */}
                    <TextInput
                      ref={otpInputRef}
                      style={styles.hiddenOtpInput}
                      value={otpCode}
                      onChangeText={handleOtpChange}
                      keyboardType="number-pad"
                      maxLength={6}
                      autoFocus
                      caretHidden
                    />

                    {/* 6 Modern Dark Digit Boxes matching the reference */}
                    <Pressable
                      style={styles.otpBoxesRow}
                      onPress={() => otpInputRef.current?.focus()}
                      accessibilityRole="button"
                      accessibilityLabel="Enter verification code">
                      {[0, 1, 2, 3, 4, 5].map((index) => {
                        const digit = otpCode[index] || '';
                        const isCurrentActive =
                          (otpCode.length === index) || (otpCode.length === 6 && index === 5);

                        return (
                          <View
                            key={index}
                            style={[
                              styles.otpDigitBox,
                              digit ? styles.otpDigitBoxFilled : null,
                              isCurrentActive ? styles.otpDigitBoxActive : null,
                            ]}>
                            <Text style={styles.otpDigitText}>{digit}</Text>
                          </View>
                        );
                      })}
                    </Pressable>

                    {/* Error message if invalid */}
                    {errorMessage && (
                      <View style={styles.alertError}>
                        <Ionicons name="alert-circle" size={14} color="#F87171" />
                        <Text style={styles.alertErrorText}>{errorMessage}</Text>
                      </View>
                    )}

                    {/* Loading spinner during verification */}
                    {loading && (
                      <View style={styles.verifyingLoader}>
                        <ActivityIndicator size="small" color="#FF6B4A" />
                        <Text style={styles.verifyingText}>Verifying code...</Text>
                      </View>
                    )}

                    {/* Resend Action: "Didn't receive the code? Resend" */}
                    <View style={styles.pinResendRow}>
                      <Text style={styles.pinResendLabel}>{"Didn't receive the code? "}</Text>
                      <Pressable
                        onPress={handleResendOtp}
                        disabled={loading}
                        hitSlop={8}
                        accessibilityRole="button">
                        <Text style={styles.pinResendAction}>Resend</Text>
                      </Pressable>
                    </View>

                    {/* Back to all options */}
                    <Pressable
                      style={styles.otherOptionsBtn}
                      onPress={() => {
                        setViewMode('landing');
                        setOtpStep('enter_email');
                        setOtpCode('');
                        setErrorMessage(null);
                        setSuccessMessage(null);
                      }}>
                      <Text style={styles.otherOptionsText}>All sign in options</Text>
                    </Pressable>
                  </Animated.View>
                )}
                <DobCalendar
                  visible={isDobCalendarVisible}
                  value={dateOfBirth}
                  onClose={() => setIsDobCalendarVisible(false)}
                  onSelect={setDateOfBirth}
                />
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#0A0A0C',
    position: 'relative',
    overflow: 'hidden',
  },
  // Top Hero image section
  heroImageContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    width: '100%',
    zIndex: 1,
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: '100%',
    opacity: 0.78,
  },
  heroVeil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(10, 10, 14, 0.32)',
    zIndex: 2,
  },
  backButtonContainer: {
    position: 'absolute',
    left: 20,
    zIndex: 30,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        backdropFilter: 'blur(12px)',
      },
    }),
  },
  backButtonPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.96 }],
  },
  keyboardAvoid: {
    flex: 1,
    width: '100%',
    zIndex: 10,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  scrollContentActive: {
    justifyContent: 'center',
  },
  contentBlock: {
    width: '100%',
    alignItems: 'center',
  },
  contentBlockBottom: {
    marginTop: 'auto',
    justifyContent: 'flex-end',
    width: '100%',
  },
  viewBlock: {
    width: '100%',
    alignItems: 'center',
  },
  brandSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
      },
      default: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 6,
      },
    }),
  },
  logoImage: {
    width: 44,
    height: 44,
  },
  otpHeaderTitle: {
    ...Typography.largeHeading,
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    marginBottom: 6,
    textAlign: 'center',
  },
  otpHeaderSubtitle: {
    fontSize: 13.5,
    color: '#94A3B8',
    marginBottom: 20,
    textAlign: 'center',
    lineHeight: 19,
    paddingHorizontal: 12,
  },
  boldEmail: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  actionsColumn: {
    width: '100%',
    gap: 12,
    marginBottom: 24,
  },
  whitePillButton: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.2)',
      },
      default: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 6,
        elevation: 3,
      },
    }),
  },
  darkPillButton: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
      },
    }),
  },
  outlinePillButton: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillButtonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  pillButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillLeftIcon: {
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whitePillText: {
    ...Typography.button,
    fontSize: 15,
    fontWeight: '700',
    color: '#000000',
    letterSpacing: -0.2,
  },
  darkPillText: {
    ...Typography.button,
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  inputBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 14,
    marginBottom: 16,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        transition: 'all 0.2s ease',
      },
    }),
  },
  inputBoxFocused: {
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  inputBoxPressed: {
    borderColor: '#FF6B4A',
    backgroundColor: 'rgba(255, 107, 74, 0.12)',
    transform: [{ scale: 0.99 }],
  },
  inputLeftIcon: {
    marginRight: 10,
  },
  inputField: {
    flex: 1,
    fontSize: 15,
    color: '#FFFFFF',
    height: '100%',
    padding: 0,
    ...Platform.select({
      web: { outlineWidth: 0 },
    }),
  },
  datePickerValue: {
    flex: 1,
    fontSize: 15,
    color: '#FFFFFF',
  },
  datePickerPlaceholder: {
    color: '#64748B',
  },
  calendarOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(2, 6, 23, 0.72)',
    padding: 16,
  },
  calendarCard: {
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    backgroundColor: '#16171B',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -8 },
    shadowOpacity: 0.35,
    shadowRadius: 28,
    elevation: 14,
    ...Platform.select({
      web: { boxShadow: '0 -12px 40px rgba(0,0,0,0.35)' },
    }),
  },
  calendarHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#475569',
    alignSelf: 'center',
    marginBottom: 22,
  },
  calendarHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 22,
  },
  calendarEyebrow: {
    color: '#FF8A6D',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginBottom: 6,
  },
  calendarTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  calendarClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  calendarMonth: {
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
  },
  calendarMonthLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  calendarArrowPlaceholder: {
    width: 34,
    height: 34,
  },
  calendarMonthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  calendarNavHint: {
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
  },
  calendarArrow: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarArrowDisabled: {
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  calendarWeekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  calendarWeekday: {
    width: '14.2857%',
    color: '#64748B',
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'center',
  },
  calendarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  calendarDay: {
    width: '14.2857%',
    aspectRatio: 1,
    maxHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    marginVertical: 2,
  },
  calendarDaySelected: {
    backgroundColor: '#FF6243',
    shadowColor: '#FF6243',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  calendarDayToday: {
    borderWidth: 1,
    borderColor: '#FF6243',
  },
  calendarDayDisabled: {
    opacity: 0.3,
  },
  calendarDayText: {
    color: '#E2E8F0',
    fontSize: 14,
    fontWeight: '600',
  },
  calendarDayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  calendarDayTextDisabled: {
    color: '#64748B',
  },
  calendarYearScroll: {
    height: 300,
  },
  calendarYearGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  calendarYear: {
    width: '31%',
    height: 48,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  calendarYearSelected: {
    backgroundColor: '#FF6243',
    shadowColor: '#FF6243',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  calendarYearText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '700',
  },
  calendarYearTextSelected: {
    color: '#FFFFFF',
  },
  calendarFooter: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.08)',
    marginTop: 16,
    paddingTop: 16,
    gap: 12,
  },
  calendarHint: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
  },
  calendarDone: {
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FF6243',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  calendarDoneDisabled: {
    opacity: 0.45,
  },
  calendarDonePressed: {
    transform: [{ scale: 0.98 }],
  },
  calendarDoneText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  otpInputField: {
    letterSpacing: 6,
    fontSize: 18,
    fontWeight: '700',
  },
  resendBtn: {
    alignSelf: 'center',
    marginBottom: 16,
    marginTop: -4,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  resendBtnText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '500',
  },
  alertError: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 14,
  },
  alertErrorText: {
    flex: 1,
    fontSize: 12.5,
    color: '#F87171',
    fontWeight: '500',
  },
  alertSuccess: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(34, 197, 94, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    marginBottom: 14,
  },
  alertSuccessText: {
    flex: 1,
    fontSize: 12.5,
    color: '#4ADE80',
    fontWeight: '500',
  },
  otherOptionsBtn: {
    marginTop: 18,
    paddingVertical: 8,
    paddingHorizontal: 16,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  otherOptionsText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '500',
  },
  profileFormCard: {
    width: '100%',
    backgroundColor: '#16171B',
    borderRadius: 28,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  profileFieldLabel: {
    width: '100%',
    marginBottom: 7,
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
  },
  socialErrorAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 16,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  socialErrorText: {
    fontSize: 12,
    color: '#F87171',
    fontWeight: '500',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  footerLink: {
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
    letterSpacing: -0.1,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  footerDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: '#475569',
  },

  // Pinterest OTP verification card design
  pinCard: {
    width: '100%',
    backgroundColor: '#16171B',
    borderRadius: 28,
    paddingTop: 14,
    paddingBottom: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.45,
    shadowRadius: 28,
    elevation: 12,
  },
  cardPullBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    marginBottom: 20,
  },
  pinCardTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    textAlign: 'center',
    marginBottom: 8,
  },
  pinCardSubtitle: {
    fontSize: 13.5,
    color: '#8E8E93',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 26,
    paddingHorizontal: 10,
  },
  pinCardEmail: {
    color: '#E2E8F0',
    fontWeight: '600',
  },
  hiddenOtpInput: {
    position: 'absolute',
    opacity: 0.01,
    width: 1,
    height: 1,
  },
  otpBoxesRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 26,
    paddingHorizontal: 4,
  },
  otpDigitBox: {
    flex: 1,
    maxWidth: 50,
    height: 56,
    borderRadius: 16,
    backgroundColor: '#1E1F24',
    borderWidth: 1.5,
    borderColor: '#2A2B32',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitBoxFilled: {
    backgroundColor: '#222329',
    borderColor: '#383A44',
  },
  otpDigitBoxActive: {
    borderColor: '#FF5E3A',
    backgroundColor: 'rgba(255, 94, 58, 0.06)',
    shadowColor: '#FF5E3A',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 10,
    elevation: 4,
  },
  otpDigitText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    includeFontPadding: false,
    lineHeight: 28,
  },
  verifyingLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  verifyingText: {
    fontSize: 13,
    color: '#FF6B4A',
    fontWeight: '500',
  },
  pinResendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 8,
  },
  pinResendLabel: {
    fontSize: 13,
    color: '#8E8E93',
  },
  pinResendAction: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
    textDecorationLine: 'underline',
  },

  // Pinterest "Verified successfully" Success Card
  verifiedCard: {
    width: '100%',
    backgroundColor: '#16171B',
    borderRadius: 28,
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.45,
    shadowRadius: 28,
    elevation: 12,
  },
  verifiedTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    marginBottom: 24,
    textAlign: 'center',
  },
  glowBoxWrapper: {
    width: 68,
    height: 68,
    borderRadius: 20,
    padding: 3,
    backgroundColor: 'rgba(255, 94, 58, 0.15)',
    borderWidth: 1.5,
    borderColor: '#FF5E3A',
    shadowColor: '#FF5E3A',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 16,
    elevation: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowBoxInner: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
