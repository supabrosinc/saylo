/**
 * Date and Time Formatting Utilities for Saylo Messages and Chats
 */

/**
 * Formats a message timestamp for chat list items:
 * - Today: '09:28 AM'
 * - Yesterday: 'Yesterday'
 * - Earlier this year: 'Oct 6'
 * - Previous years: 'Oct 6, 2025'
 */
export function formatChatListTime(
  timestamp: string | number | Date | null | undefined
): string {
  if (!timestamp) return '';

  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return '';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const diffTime = todayStart.getTime() - dStart.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    // Today -> show 12-hour time
    return d.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } else if (diffDays === 1) {
    // Yesterday
    return 'Yesterday';
  } else if (d.getFullYear() === now.getFullYear()) {
    // Same year -> 'Oct 6'
    return d.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });
  } else {
    // Previous year -> 'Oct 6, 2025'
    return d.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
}

/**
 * Formats message bubble time (e.g. '09:28 AM')
 */
export function formatMessageBubbleTime(
  timestamp: string | number | Date | null | undefined
): string {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return '';

  return d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Formats chat room date separators between message groups:
 * - Today -> 'Today'
 * - Yesterday -> 'Yesterday'
 * - This week / this year -> 'Wednesday, Oct 6' or 'Oct 6'
 * - Previous years -> 'Oct 6, 2025'
 */
export function formatChatDateSeparator(
  timestamp: string | number | Date | null | undefined
): string {
  if (!timestamp) return 'Today';
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return 'Today';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const diffTime = todayStart.getTime() - dStart.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  if (diffDays === 0) {
    return 'Today';
  } else if (diffDays === 1) {
    return 'Yesterday';
  } else if (diffDays < 7) {
    return d.toLocaleDateString([], {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  } else if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });
  } else {
    return d.toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
}

/**
 * Checks if two timestamps are on the same calendar day
 */
export function isSameDay(
  t1: string | number | Date | null | undefined,
  t2: string | number | Date | null | undefined
): boolean {
  if (!t1 || !t2) return false;
  const d1 = new Date(t1);
  const d2 = new Date(t2);
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return false;
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

