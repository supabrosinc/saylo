import { Alert, Platform } from 'react-native';

/**
 * Copy text to clipboard on Web and Native (falls back gracefully if expo-clipboard is not installed).
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    }
    // Dynamic import so builds never break if native module isn't linked yet
    const Clipboard = await import('expo-clipboard').catch(() => null);
    if (Clipboard && typeof Clipboard.setStringAsync === 'function') {
      await Clipboard.setStringAsync(text);
      return true;
    }
  } catch (err) {
    console.warn('[clipboard] Failed to copy:', err);
  }
  return false;
}

/**
 * Cross-platform alert helper (avoids bare `alert()` on native).
 */
export function showAlert(title: string, message?: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message ? `${title}\n\n${message}` : title);
  } else {
    Alert.alert(title, message);
  }
}
