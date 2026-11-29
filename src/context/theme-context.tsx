import React, { createContext, useContext, useState } from 'react';

export interface ThemeColors {
  isDark: boolean;
  background: string;
  backgroundSecondary: string;
  card: string;
  cardBorder: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  dockBg: string;
  dockBorder: string;
  dockShadow: string;
  pillBtnBg: string;
  pillBtnText: string;
  statusBarStyle: 'dark' | 'light';
  tabActive: string;
  tabInactive: string;
  inputBg: string;
  chatBubbleMe: string;
  chatBubbleMeText: string;
  chatBubbleThem: string;
  chatBubbleThemText: string;
  chatBubbleThemBorder: string;
  actionCardBg: string;
  circleBtnBg: string;
  circleBtnBorder: string;
  statsCardBg: string;
  statsCardBorder: string;
  statDivider: string;
}

export const lightColors: ThemeColors = {
  isDark: false,
  background: '#FFFFFF',
  backgroundSecondary: '#F8FAFC',
  card: '#FFFFFF',
  cardBorder: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#E2E8F0',
  dockBg: '#FFFFFF',
  dockBorder: 'rgba(0, 0, 0, 0.04)',
  dockShadow: 'rgba(0, 0, 0, 0.12)',
  pillBtnBg: '#000000',
  pillBtnText: '#FFFFFF',
  statusBarStyle: 'dark',
  tabActive: '#0F172A',
  tabInactive: '#94A3B8',
  inputBg: '#F1F5F9',
  chatBubbleMe: '#0F172A',
  chatBubbleMeText: '#FFFFFF',
  chatBubbleThem: '#F1F5F9',
  chatBubbleThemText: '#0F172A',
  chatBubbleThemBorder: '#E2E8F0',
  actionCardBg: '#FFFFFF',
  circleBtnBg: '#F8FAFC',
  circleBtnBorder: '#E2E8F0',
  statsCardBg: '#F8FAFC',
  statsCardBorder: '#F1F5F9',
  statDivider: '#E2E8F0',
};

export const darkColors: ThemeColors = {
  isDark: true,
  background: '#080C14',
  backgroundSecondary: '#0F1523',
  card: '#131B2E',
  cardBorder: '#1E293D',
  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  border: '#1E293D',
  dockBg: '#131B2E',
  dockBorder: 'rgba(255, 255, 255, 0.09)',
  dockShadow: 'rgba(0, 0, 0, 0.5)',
  pillBtnBg: '#FFFFFF',
  pillBtnText: '#080C14',
  statusBarStyle: 'light',
  tabActive: '#FFFFFF',
  tabInactive: '#64748B',
  inputBg: '#1A233A',
  chatBubbleMe: '#2563EB',
  chatBubbleMeText: '#FFFFFF',
  chatBubbleThem: '#1E293B',
  chatBubbleThemText: '#F8FAFC',
  chatBubbleThemBorder: '#334155',
  actionCardBg: '#131B2E',
  circleBtnBg: '#131B2E',
  circleBtnBorder: '#1E293D',
  statsCardBg: '#131B2E',
  statsCardBorder: '#1E293D',
  statDivider: '#1E293D',
};

interface ThemeContextType {
  isDark: boolean;
  colors: ThemeColors;
  toggleTheme: () => void;
  setDarkMode: (value: boolean) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  isDark: false,
  colors: lightColors,
  toggleTheme: () => {},
  setDarkMode: () => {},
});

const STORAGE_KEY = 'saylo_dark_mode';

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      // Clear any legacy permanent dark mode so app starts fresh in light mode
      if (window.localStorage) {
        window.localStorage.removeItem(STORAGE_KEY);
      }
      if (window.sessionStorage) {
        const saved = window.sessionStorage.getItem(STORAGE_KEY);
        if (saved !== null) {
          return saved === 'true';
        }
      }
    }
    // On default the app should always start at light mode
    return false;
  });

  const setDarkMode = (val: boolean) => {
    setIsDark(val);
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(STORAGE_KEY, String(val));
    }
  };

  const toggleTheme = () => {
    setDarkMode(!isDark);
  };

  const colors = isDark ? darkColors : lightColors;

  return (
    <ThemeContext.Provider value={{ isDark, colors, toggleTheme, setDarkMode }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
