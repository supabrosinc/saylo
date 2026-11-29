/**
 * Emoji utility helpers (Telegram / ICQ style jumbo emoji detection).
 */

const EMOJI_SEGMENT_REGEX =
  /(\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*)/gu;

/**
 * Returns true if the message consists exclusively of 1 to 3 emojis (and optional whitespace),
 * allowing the chat UI to render them large ("jumbo") like Telegram and ICQ.
 */
export function isJumboEmojiOnly(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 24) return false;
  const withoutSpaces = trimmed.replace(/\s+/g, '');
  const matches = withoutSpaces.match(EMOJI_SEGMENT_REGEX);
  if (!matches || matches.length < 1 || matches.length > 3) return false;
  return matches.join('') === withoutSpaces;
}

export const QUICK_REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '👍', '🔥'] as const;
