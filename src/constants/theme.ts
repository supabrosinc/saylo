/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'PlusJakartaSans_400Regular',
    medium: 'PlusJakartaSans_500Medium',
    semiBold: 'PlusJakartaSans_600SemiBold',
    bold: 'PlusJakartaSans_700Bold',
    extraBold: 'PlusJakartaSans_800ExtraBold',
    serif: 'ui-serif',
    rounded: 'PlusJakartaSans_600SemiBold',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'PlusJakartaSans_400Regular',
    medium: 'PlusJakartaSans_500Medium',
    semiBold: 'PlusJakartaSans_600SemiBold',
    bold: 'PlusJakartaSans_700Bold',
    extraBold: 'PlusJakartaSans_800ExtraBold',
    serif: 'serif',
    rounded: 'PlusJakartaSans_600SemiBold',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    medium: 'var(--font-display)',
    semiBold: 'var(--font-display)',
    bold: 'var(--font-display)',
    extraBold: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Typography = {
  /** Logo/app name: Plus Jakarta Sans Bold */
  logo: {
    fontFamily: Fonts?.bold,
    fontWeight: '700' as const,
  },
  /** Large headings: Bold */
  largeHeading: {
    fontFamily: Fonts?.bold,
    fontWeight: '700' as const,
  },
  /** Chat names: SemiBold */
  chatName: {
    fontFamily: Fonts?.semiBold,
    fontWeight: '600' as const,
  },
  /** Buttons: SemiBold */
  button: {
    fontFamily: Fonts?.semiBold,
    fontWeight: '600' as const,
  },
  /** Messages: Regular */
  message: {
    fontFamily: Fonts?.sans,
    fontWeight: '400' as const,
  },
  /** Timestamps: Medium */
  timestamp: {
    fontFamily: Fonts?.medium,
    fontWeight: '500' as const,
  },
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

