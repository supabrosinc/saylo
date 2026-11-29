import AsyncStorage from '@react-native-async-storage/async-storage';
import { FormattedChat, fetchAllConversations, fetchStories } from '@/services/supabase-service';
import { formatChatListTime } from '@/utils/date-utils';

// v3 invalidates older badge values that were inflated by duplicate realtime events.
const CACHED_CHATS_PREFIX = '@saylo_cached_chats_v3_';
const CACHED_STORIES_KEY = '@saylo_cached_stories_v2';
const CACHE_TTL_MS = 30000; // 30 seconds freshness window for background revalidation

// Global In-Memory Singletons (instant 0ms response across tab switches and navigations)
const inMemoryChats: Record<string, FormattedChat[]> = {};
const inMemoryChatsTime: Record<string, number> = {};
let inMemoryStories: any[] | null = null;
let inMemoryStoriesTime = 0;

const chatListeners = new Set<(userId: string, chats: FormattedChat[]) => void>();
const storyListeners = new Set<(stories: any[]) => void>();

let isFetchingChats: Record<string, boolean> = {};
let isFetchingStories = false;

/**
 * Register a listener for real-time cache updates (e.g. incoming message in background)
 */
export function subscribeToCachedChats(listener: (userId: string, chats: FormattedChat[]) => void) {
  chatListeners.add(listener);
  return () => {
    chatListeners.delete(listener);
  };
}

export function subscribeToCachedStories(listener: (stories: any[]) => void) {
  storyListeners.add(listener);
  return () => {
    storyListeners.delete(listener);
  };
}

function notifyChatListeners(userId: string, chats: FormattedChat[]) {
  chatListeners.forEach((fn) => {
    try {
      fn(userId, chats);
    } catch (err) {
      console.warn('Error in chat cache listener:', err);
    }
  });
}

function notifyStoryListeners(stories: any[]) {
  storyListeners.forEach((fn) => {
    try {
      fn(stories);
    } catch (err) {
      console.warn('Error in story cache listener:', err);
    }
  });
}

/**
 * Get cached conversations immediately from in-memory cache (synchronous 0ms)
 */
export function getInMemoryChats(userId?: string): FormattedChat[] | null {
  if (!userId) return null;
  return inMemoryChats[userId] || null;
}

/**
 * Get cached stories immediately from in-memory cache (synchronous 0ms)
 */
export function getInMemoryStories(): any[] | null {
  return inMemoryStories;
}

/**
 * Load cached conversations from storage or in-memory
 */
export async function loadCachedConversations(userId: string): Promise<FormattedChat[] | null> {
  if (!userId) return null;

  // 1. Fast in-memory cache
  if (inMemoryChats[userId] && inMemoryChats[userId].length > 0) {
    return inMemoryChats[userId];
  }

  // 2. Persistent storage
  try {
    const raw = await AsyncStorage.getItem(CACHED_CHATS_PREFIX + userId);
    if (raw) {
      const parsed: FormattedChat[] = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryChats[userId] = parsed;
        inMemoryChatsTime[userId] = Date.now();
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading chats cache from AsyncStorage:', err);
  }

  return null;
}

/**
 * Save conversations to both in-memory cache and persistent storage
 */
export async function saveCachedConversations(userId: string, chats: FormattedChat[]): Promise<void> {
  if (!userId) return;

  inMemoryChats[userId] = chats;
  inMemoryChatsTime[userId] = Date.now();
  notifyChatListeners(userId, chats);

  try {
    await AsyncStorage.setItem(CACHED_CHATS_PREFIX + userId, JSON.stringify(chats));
  } catch (err) {
    console.warn('Error saving chats cache to AsyncStorage:', err);
  }
}

/**
 * Load cached stories from storage or in-memory
 */
export async function loadCachedStories(): Promise<any[] | null> {
  if (inMemoryStories && inMemoryStories.length > 0) {
    return inMemoryStories;
  }

  try {
    const raw = await AsyncStorage.getItem(CACHED_STORIES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        inMemoryStories = parsed;
        inMemoryStoriesTime = Date.now();
        return parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading stories cache from AsyncStorage:', err);
  }

  return null;
}

/**
 * Save stories to both in-memory cache and persistent storage
 */
export async function saveCachedStories(stories: any[]): Promise<void> {
  inMemoryStories = stories;
  inMemoryStoriesTime = Date.now();
  notifyStoryListeners(stories);

  try {
    await AsyncStorage.setItem(CACHED_STORIES_KEY, JSON.stringify(stories));
  } catch (err) {
    console.warn('Error saving stories cache to AsyncStorage:', err);
  }
}

/**
 * Stale-While-Revalidate fetch for conversations:
 * 1. Returns cached conversations immediately if available.
 * 2. Only fetches from Supabase if cache is missing, stale (>30s), or forced.
 * 3. Never blocks the UI with full-screen loading spinners if cache exists.
 */
export async function getConversationsWithCache(
  userId: string,
  options: { force?: boolean } = {}
): Promise<{ chats: FormattedChat[]; isFresh: boolean }> {
  if (!userId) return { chats: [], isFresh: true };

  const cached = await loadCachedConversations(userId);
  const now = Date.now();
  const lastFetched = inMemoryChatsTime[userId] || 0;
  const isStale = options.force || !cached || now - lastFetched > CACHE_TTL_MS;

  // If we have cached data and it is fresh, return immediately without network query!
  if (cached && !isStale) {
    return { chats: cached, isFresh: true };
  }

  // If we have cached data but it's stale, return cache immediately and revalidate in background
  if (cached && isStale) {
    if (!isFetchingChats[userId]) {
      isFetchingChats[userId] = true;
      fetchAllConversations(userId)
        .then(async (fresh) => {
          await saveCachedConversations(userId, fresh);
        })
        .catch((err) => {
          console.warn('Background refresh error in getConversationsWithCache:', err);
        })
        .finally(() => {
          isFetchingChats[userId] = false;
        });
    }
    return { chats: cached, isFresh: false };
  }

  // If already fetching in background, return cached data while in-flight
  if (isFetchingChats[userId]) {
    return { chats: cached || [], isFresh: false };
  }

  // Fetch in foreground only if there is no cache at all
  isFetchingChats[userId] = true;
  try {
    const fresh = await fetchAllConversations(userId);
    await saveCachedConversations(userId, fresh);
    return { chats: fresh, isFresh: true };
  } catch (err) {
    console.warn('Error in getConversationsWithCache:', err);
    return { chats: cached || [], isFresh: false };
  } finally {
    isFetchingChats[userId] = false;
  }
}

/**
 * Stale-While-Revalidate fetch for stories
 */
export async function getStoriesWithCache(
  options: { force?: boolean } = {}
): Promise<{ stories: any[]; isFresh: boolean }> {
  const cached = await loadCachedStories();
  const now = Date.now();
  const isStale = options.force || !cached || now - inMemoryStoriesTime > CACHE_TTL_MS;

  if (cached && !isStale) {
    return { stories: cached, isFresh: true };
  }

  if (cached && isStale) {
    if (!isFetchingStories) {
      isFetchingStories = true;
      fetchStories()
        .then(async (fresh) => {
          await saveCachedStories(fresh);
        })
        .catch((err) => {
          console.warn('Background refresh error in getStoriesWithCache:', err);
        })
        .finally(() => {
          isFetchingStories = false;
        });
    }
    return { stories: cached, isFresh: false };
  }

  if (isFetchingStories) {
    return { stories: cached || [], isFresh: false };
  }

  isFetchingStories = true;
  try {
    const fresh = await fetchStories();
    await saveCachedStories(fresh);
    return { stories: fresh, isFresh: true };
  } catch (err) {
    console.warn('Error in getStoriesWithCache:', err);
    return { stories: cached || [], isFresh: false };
  } finally {
    isFetchingStories = false;
  }
}


/**
 * Incrementally update conversation in cache when a new message is received or sent in realtime.
 * Avoids refetching all backend tables!
 */
export async function updateCachedConversationWithMessage(
  userId: string,
  message: {
    id?: string;
    chatId?: string;
    senderId: string;
    content: string;
    createdAt: string;
    isRead?: boolean;
    recipientId?: string;
    partnerName?: string;
    partnerHandle?: string;
  }
): Promise<void> {
  if (!userId) return;

  const currentChats = inMemoryChats[userId] || (await loadCachedConversations(userId)) || [];
  const timeStr = formatChatListTime(message.createdAt);
  const isMe = message.senderId === userId;

  let foundIndex = currentChats.findIndex(
    (c) =>
      (message.chatId && c.chatId === message.chatId) ||
      (message.recipientId && (c.id === message.recipientId || c.contactId === message.recipientId)) ||
      (!isMe && (c.id === message.senderId || c.contactId === message.senderId))
  );

  let updatedList: FormattedChat[];

  if (foundIndex >= 0) {
    const target = currentChats[foundIndex];
    // Realtime can deliver the same INSERT more than once (and may also
    // deliver a follow-up UPDATE). Never count one database message twice.
    if (message.id && target.lastMessageId === message.id) return;
    const newUnread = isMe ? target.unreadCount : (target.unreadCount || 0) + 1;

    const updatedItem: FormattedChat = {
      ...target,
      lastMessageId: message.id || target.lastMessageId,
      lastMessage: message.content,
      time: timeStr,
      hasCheckmarks: isMe,
      isLastMessageRead: isMe ? Boolean(message.isRead) : undefined,
      unreadCount: newUnread && newUnread > 0 ? newUnread : undefined,
    };

    // Remove from old position and place at top (index 0)
    updatedList = [updatedItem, ...currentChats.filter((_, i) => i !== foundIndex)];
  } else {
    // New conversation item
    const contactId = isMe ? (message.recipientId || message.chatId || 'contact') : message.senderId;
    const newItem: FormattedChat = {
      id: contactId,
      contactId,
      chatId: message.chatId,
      lastMessageId: message.id,
      name: message.partnerName || 'Saylo User',
      handle: message.partnerHandle || '',
      bgColor: '#EDE9FE',
      lastMessage: message.content,
      time: timeStr,
      hasCheckmarks: isMe,
      isLastMessageRead: isMe ? false : undefined,
      unreadCount: isMe ? undefined : 1,
    };
    updatedList = [newItem, ...currentChats];
  }

  await saveCachedConversations(userId, updatedList);
}

/**
 * Mark a chat as read in the local cache immediately
 */
export async function markCachedChatAsRead(userId: string, chatIdOrContactId: string): Promise<void> {
  if (!userId || !chatIdOrContactId) return;

  const currentChats = inMemoryChats[userId] || (await loadCachedConversations(userId)) || [];
  const updated = currentChats.map((c) => {
    if (c.chatId === chatIdOrContactId || c.id === chatIdOrContactId || c.contactId === chatIdOrContactId) {
      return {
        ...c,
        unreadCount: undefined,
      };
    }
    return c;
  });

  await saveCachedConversations(userId, updated);
}
