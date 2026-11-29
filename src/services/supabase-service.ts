import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { MessageRow, StoryRow, ProfileRow, WalletRow, WalletTransactionRow, UserBankAccountRow } from '@/types/database.types';
import { formatChatListTime, formatMessageBubbleTime } from '@/utils/date-utils';

export interface SendMessageParams {
  chatId?: string;
  recipientId?: string;
  senderId: string;
  content: string;
  mediaUrl?: string;
}

export interface CreateStoryParams {
  userId: string;
  mediaUrl: string;
  mediaType: 'image' | 'video' | 'gradient';
  caption?: string;
}

export interface FormattedChat {
  id: string;
  chatId?: string;
  contactId: string;
  name: string;
  handle: string;
  avatarUrl?: string | null;
  avatarKey?: string;
  bgColor: string;
  lastMessage: string;
  lastMessageId?: string;
  time: string;
  unreadCount?: number;
  hasCheckmarks?: boolean;
  isLastMessageRead?: boolean;
  isFavorite?: boolean;
  isGroup?: boolean;
}

export interface FormattedMessage {
  id: string;
  chatId?: string;
  sender: 'me' | 'them';
  senderId: string;
  text: string;
  mediaUrl?: string | null;
  time: string;
  isRead?: boolean;
  createdAt: string;
  failed?: boolean;
}

/**
 * Validate that a string matches UUID format
 */
export function isValidUuid(str?: string | null): boolean {
  if (!str || typeof str !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
}

/**
 * Helper to get or create a direct 1-on-1 chat between two users
 */
export async function getOrCreateDirectChat(
  currentUserId: string,
  recipientId: string
): Promise<string | null> {
  if (!isSupabaseConfigured) return null;

  if (!isValidUuid(currentUserId) || !isValidUuid(recipientId)) {
    return null;
  }

  try {
    // 1. Client-side check for existing shared chat
    const { data: myMemberships, error: memErr } = await supabase
      .from('chat_members')
      .select('chat_id')
      .eq('user_id', currentUserId);

    if (memErr && memErr.code === '42P17') {
      console.warn('Supabase RLS infinite recursion (42P17) on chat_members. Please execute supabase-fix-rls.sql in Supabase SQL editor.');
      return null;
    }

    if (myMemberships && myMemberships.length > 0) {
      const myChatIds = myMemberships.map((m) => m.chat_id);
      const { data: otherMemberships } = await supabase
        .from('chat_members')
        .select('chat_id')
        .eq('user_id', recipientId)
        .in('chat_id', myChatIds);

      if (otherMemberships && otherMemberships.length > 0) {
        return otherMemberships[0].chat_id;
      }
    }

    // 2. Create a new direct chat with client-generated UUID
    // This avoids .select('id').single() failing when RLS select policies evaluate
    const newChatId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          });

    const { error: chatErr } = await supabase
      .from('chats')
      .insert({ id: newChatId, is_group: false });

    if (chatErr) {
      console.warn('Error creating new chat:', chatErr.message || chatErr);
      return null;
    }

    const { error: memberErr } = await supabase.from('chat_members').insert([
      { chat_id: newChatId, user_id: currentUserId },
      { chat_id: newChatId, user_id: recipientId },
    ]);

    if (memberErr) {
      console.warn('Error adding members to chat:', memberErr.message || memberErr);
    }

    return newChatId;
  } catch (err) {
    console.warn('Error in getOrCreateDirectChat:', err);
    return null;
  }
}

/**
 * Fetch all registered users in the database (excluding current user)
 * Used to start new conversations
 */
export async function fetchRegisteredProfiles(currentUserId?: string): Promise<ProfileRow[]> {
  if (!isSupabaseConfigured) return [];

  try {
    let query = supabase.from('profiles').select('*').order('name', { ascending: true });
    if (currentUserId && isValidUuid(currentUserId)) {
      query = query.neq('id', currentUserId);
    }
    const { data, error } = await query;
    if (error) {
      console.warn('Error fetching registered profiles:', error);
      return [];
    }
    return data || [];
  } catch (err) {
    console.warn('Error in fetchRegisteredProfiles:', err);
    return [];
  }
}

/**
 * Fetch actual user conversations from Supabase database
 * Returns real chat records where the user is a member
 */
export async function fetchAllConversations(currentUserId?: string): Promise<FormattedChat[]> {
  if (!isSupabaseConfigured || !currentUserId || !isValidUuid(currentUserId)) return [];

  try {
    // 1. Fetch chat memberships for current user
    const { data: myMemberships, error: memberErr } = await supabase
      .from('chat_members')
      .select('chat_id')
      .eq('user_id', currentUserId);

    if (memberErr) {
      if (memberErr.code === '42P17') {
        console.warn('Supabase RLS infinite recursion (42P17) detected on chat_members. Please execute supabase-fix-rls.sql in Supabase SQL editor.');
      } else {
        console.warn('Error loading chat memberships from Supabase:', memberErr.message || memberErr);
      }
      return [];
    }

    if (!myMemberships || myMemberships.length === 0) {
      return [];
    }

    const chatIds = myMemberships.map((m) => m.chat_id);

    // 2. Fetch chats metadata
    const { data: chatsList, error: chatsErr } = await supabase
      .from('chats')
      .select('*')
      .in('id', chatIds);

    if (chatsErr) {
      console.warn('Error loading chats from Supabase:', chatsErr);
      return [];
    }

    // 3. Fetch all members for these chats to identify participants
    const { data: allMembers } = await supabase
      .from('chat_members')
      .select('chat_id, user_id')
      .in('chat_id', chatIds);

    const otherUserIds = Array.from(
      new Set(
        (allMembers || [])
          .filter((m) => m.user_id !== currentUserId)
          .map((m) => m.user_id)
      )
    );

    // 4. Fetch profiles for other users
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .in('id', otherUserIds.length > 0 ? otherUserIds : [currentUserId]);

    const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

    // 5. Fetch recent messages for these chats
    const { data: recentMessages } = await supabase
      .from('messages')
      .select('*')
      .in('chat_id', chatIds)
      .order('created_at', { ascending: false });

    const colors = ['#FEE2E2', '#E0F2FE', '#DCFCE7', '#FFE4E6', '#FEF3C7', '#EDE9FE'];

    // 6. Fetch favorite contacts to mark and pin favorites at the top
    const favoriteContactIds = await getFavoriteContacts(currentUserId);
    const favoritesSet = new Set(favoriteContactIds);

    // Map each chat record to a formatted conversation item
    const formatted: FormattedChat[] = chatIds
      .map((chatId, index) => {
        const chat = chatsList?.find((c) => c.id === chatId);
        const otherMember = allMembers?.find(
          (m) => m.chat_id === chatId && m.user_id !== currentUserId
        );
        const partnerProfile = otherMember ? profileMap.get(otherMember.user_id) : undefined;
        const latestMsg = recentMessages?.find((m) => m.chat_id === chatId);
        const unreadCount = recentMessages?.filter(
          (m) => m.chat_id === chatId && !m.is_read && m.sender_id !== currentUserId
        ).length;

        const name = chat?.is_group
          ? chat.name || 'Group Chat'
          : partnerProfile?.name || 'Saylo User';
        const handle = partnerProfile?.handle || '';
        const contactId = otherMember?.user_id || chatId;
        const lastMessage = latestMsg
          ? latestMsg.content
          : chat?.is_group
          ? 'Group created'
          : 'Conversation started';

        const timeSource = latestMsg?.created_at || chat?.updated_at || chat?.created_at;
        const timeStr = formatChatListTime(timeSource);

        return {
          id: contactId,
          contactId,
          chatId,
          name,
          handle,
          avatarUrl: partnerProfile?.avatar_url,
          bgColor: colors[index % colors.length],
          lastMessage,
          lastMessageId: latestMsg?.id,
          time: timeStr,
          unreadCount: unreadCount && unreadCount > 0 ? unreadCount : undefined,
          hasCheckmarks: latestMsg?.sender_id === currentUserId,
          isLastMessageRead: latestMsg?.sender_id === currentUserId ? Boolean(latestMsg?.is_read) : undefined,
          isFavorite: favoritesSet.has(contactId) || (chatId ? favoritesSet.has(chatId) : false),
          isGroup: Boolean(chat?.is_group),
          _timestamp: timeSource ? new Date(timeSource).getTime() : 0,
        };
      })
      .sort((a, b) => {
        // Keep favorites at the very top of the list!
        if (a.isFavorite && !b.isFavorite) return -1;
        if (!a.isFavorite && b.isFavorite) return 1;
        return (b as any)._timestamp - (a as any)._timestamp;
      })
      .map(({ _timestamp, ...rest }: any) => rest);

    return formatted;
  } catch (err) {
    console.warn('Error loading conversations from Supabase:', err);
    return [];
  }
}

/**
 * Fetch actual messages for a conversation between current user and contact
 */
export async function fetchConversationMessages(
  chatId: string | undefined,
  contactId: string,
  currentUserId: string
): Promise<FormattedMessage[]> {
  if (!isSupabaseConfigured) return [];

  if (!isValidUuid(currentUserId)) {
    return [];
  }

  if (chatId && !isValidUuid(chatId)) {
    return [];
  }

  try {
    let resolvedChatId = chatId;

    if (!resolvedChatId && contactId && isValidUuid(contactId) && isValidUuid(currentUserId)) {
      resolvedChatId = (await getOrCreateDirectChat(currentUserId, contactId)) || undefined;
    }

    // If no chat exists or could not be created/found, there are no messages
    if (!resolvedChatId || !isValidUuid(resolvedChatId)) {
      return [];
    }

    const { data: messages, error } = await supabase
      .from('messages')
      .select('*')
      .eq('chat_id', resolvedChatId)
      .order('created_at', { ascending: true });

    if (error) {
      if (error.code === '42P17') {
        console.warn('Supabase RLS infinite recursion (42P17) detected on chat_members. Please execute supabase-fix-rls.sql in Supabase SQL editor.');
      } else {
        console.warn('Error fetching messages from Supabase:', error.message || error);
      }
      return [];
    }

    if (!messages || messages.length === 0) return [];

    // If there are unread messages sent by the other user, mark them as read in Supabase
    const hasUnread = messages.some((m) => m.sender_id !== currentUserId && !m.is_read);
    if (hasUnread) {
      markChatMessagesAsRead(resolvedChatId, currentUserId);
    }

    return messages.map((m) => {
      const isMe = m.sender_id === currentUserId;
      const time = formatMessageBubbleTime(m.created_at);

      return {
        id: m.id,
        chatId: m.chat_id,
        sender: isMe ? 'me' : 'them',
        senderId: m.sender_id,
        text: m.content,
        mediaUrl: m.media_url,
        time,
        isRead: isMe ? Boolean(m.is_read) : true,
        createdAt: m.created_at,
      };
    });
  } catch (err) {
    console.warn('Error in fetchConversationMessages:', err);
    return [];
  }
}

/**
 * Mark all unread messages in a chat as read for the current user
 */
export async function markChatMessagesAsRead(
  chatId: string,
  currentUserId: string
): Promise<boolean> {
  if (!isSupabaseConfigured || !isValidUuid(chatId) || !isValidUuid(currentUserId)) {
    return false;
  }

  try {
    const { error } = await supabase
      .from('messages')
      .update({ is_read: true })
      .eq('chat_id', chatId)
      .neq('sender_id', currentUserId)
      .or('is_read.eq.false,is_read.is.null');

    if (error) {
      console.warn('Error marking messages as read in chat:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error in markChatMessagesAsRead:', err);
    return false;
  }
}

/**
 * Mark messages from a contact as read, resolving the chat ID if not provided
 */
export async function markMessagesAsReadForContact(
  contactId: string,
  currentUserId: string,
  chatId?: string
): Promise<boolean> {
  if (!isSupabaseConfigured || !isValidUuid(currentUserId)) {
    return false;
  }

  let targetChatId = chatId;
  if (!targetChatId && contactId && isValidUuid(contactId)) {
    targetChatId = (await getOrCreateDirectChat(currentUserId, contactId)) || undefined;
  }

  if (targetChatId && isValidUuid(targetChatId)) {
    return markChatMessagesAsRead(targetChatId, currentUserId);
  }

  return false;
}

/**
 * Mark all unread messages across all chats as read for the current user
 */
export async function markAllMessagesAsRead(currentUserId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !isValidUuid(currentUserId)) {
    return false;
  }

  try {
    // 1. Find all chats current user is in
    const { data: memberRows, error: memberErr } = await supabase
      .from('chat_members')
      .select('chat_id')
      .eq('user_id', currentUserId);

    if (memberErr || !memberRows || memberRows.length === 0) {
      return false;
    }

    const chatIds = memberRows.map((m) => m.chat_id).filter(isValidUuid);
    if (chatIds.length === 0) return true;

    // 2. Update all unread messages sent to current user in those chats
    const { error: updateErr } = await supabase
      .from('messages')
      .update({ is_read: true })
      .in('chat_id', chatIds)
      .neq('sender_id', currentUserId)
      .or('is_read.eq.false,is_read.is.null');

    if (updateErr) {
      console.warn('Error marking all messages as read:', updateErr.message || updateErr);
      return false;
    }

    return true;
  } catch (err) {
    console.warn('Error in markAllMessagesAsRead:', err);
    return false;
  }
}

/**
 * Send a chat message directly via Supabase client (reliable, avoids Edge Function CORS failures)
 */
export async function sendChatMessage(params: SendMessageParams): Promise<FormattedMessage | null> {
  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (!isSupabaseConfigured) {
    return {
      id: Date.now().toString(),
      chatId: params.chatId,
      sender: 'me',
      senderId: params.senderId,
      text: params.content,
      time,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
  }

  if (!isValidUuid(params.senderId)) {
    console.warn('sendChatMessage skipped: invalid senderId UUID:', params.senderId);
    return null;
  }
  if (params.chatId && !isValidUuid(params.chatId)) {
    console.warn('sendChatMessage skipped: invalid chatId UUID:', params.chatId);
    return null;
  }
  if (params.recipientId && !isValidUuid(params.recipientId)) {
    console.warn('sendChatMessage skipped: invalid recipientId UUID:', params.recipientId);
    return null;
  }

  try {
    // 1. Resolve or create chat ID
    let resolvedChatId = params.chatId;
    if (!resolvedChatId && params.recipientId) {
      resolvedChatId = (await getOrCreateDirectChat(params.senderId, params.recipientId)) || undefined;
    }

    if (!resolvedChatId || !isValidUuid(resolvedChatId)) {
      console.warn('Cannot send message without a valid chatId or recipientId');
      return null;
    }

    // 2. Direct database insert via Supabase client with client-generated UUID
    const messageId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          });
    const nowIso = new Date().toISOString();

    const { error: insertError } = await supabase
      .from('messages')
      .insert({
        id: messageId,
        chat_id: resolvedChatId,
        sender_id: params.senderId,
        content: params.content.trim(),
        media_url: params.mediaUrl || null,
        is_read: false,
      });

    if (insertError) {
      if (insertError?.code === '42P17') {
        console.warn('Supabase RLS infinite recursion (42P17) detected on chat_members. Please execute supabase-fix-rls.sql in Supabase SQL editor.');
      } else {
        console.warn('Error inserting message into Supabase:', insertError?.message || insertError);
      }
      return null;
    }

    return {
      id: messageId,
      chatId: resolvedChatId,
      sender: 'me',
      senderId: params.senderId,
      text: params.content.trim(),
      mediaUrl: params.mediaUrl || null,
      time,
      isRead: false,
      createdAt: nowIso,
    };
  } catch (err) {
    console.warn('Error in sendChatMessage:', err);
    return null;
  }
}

/**
 * Subscribe to realtime incoming messages for a specific chat
 */
export function subscribeToChatMessages(
  chatId: string | undefined,
  currentUserId: string,
  onNewMessage: (msg: FormattedMessage) => void,
  onMessageUpdated?: (msg: FormattedMessage) => void
) {
  if (!isSupabaseConfigured) {
    return { unsubscribe: () => {} };
  }

  const suffix = `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const channelName = chatId ? `chat:${chatId}:${suffix}` : `chat:global:${currentUserId}:${suffix}`;

  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: chatId ? `chat_id=eq.${chatId}` : undefined,
      },
      (payload) => {
        const m = payload.new as MessageRow;
        if (m) {
          const isMe = m.sender_id === currentUserId;
          const time = formatMessageBubbleTime(m.created_at);
          onNewMessage({
            id: m.id,
            chatId: m.chat_id,
            sender: isMe ? 'me' : 'them',
            senderId: m.sender_id,
            text: m.content,
            mediaUrl: m.media_url,
            time,
            isRead: isMe ? Boolean(m.is_read) : true,
            createdAt: m.created_at,
          });
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: chatId ? `chat_id=eq.${chatId}` : undefined,
      },
      (payload) => {
        const m = payload.new as MessageRow;
        if (m && onMessageUpdated) {
          const isMe = m.sender_id === currentUserId;
          const time = formatMessageBubbleTime(m.created_at);
          onMessageUpdated({
            id: m.id,
            chatId: m.chat_id,
            sender: isMe ? 'me' : 'them',
            senderId: m.sender_id,
            text: m.content,
            mediaUrl: m.media_url,
            time,
            isRead: isMe ? Boolean(m.is_read) : true,
            createdAt: m.created_at,
          });
        }
      }
    )
    .subscribe();

  return {
    unsubscribe: () => {
      supabase.removeChannel(channel);
    },
  };
}

/**
 * Update (edit) a chat message sent by the current user
 */
export async function updateChatMessage(
  messageId: string,
  senderId: string,
  newContent: string
): Promise<boolean> {
  if (!isSupabaseConfigured || !isValidUuid(messageId) || !isValidUuid(senderId)) {
    return false;
  }
  const trimmed = newContent.trim();
  if (!trimmed) return false;
  try {
    const { error } = await supabase
      .from('messages')
      .update({ content: trimmed })
      .eq('id', messageId)
      .eq('sender_id', senderId);
    if (error) {
      console.warn('Error updating message:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error in updateChatMessage:', err);
    return false;
  }
}

export interface CallHistoryItem {
  id: string;
  callType: 'audio' | 'video';
  status: string;
  direction: 'outgoing' | 'incoming';
  durationSeconds: number;
  createdAt: string;
  peerId: string;
  peerName: string;
  peerHandle?: string | null;
  peerAvatarUrl?: string | null;
}

/**
 * Fetch recent voice & video call history for the current user from the `calls` table
 */
export async function fetchCallHistory(currentUserId: string): Promise<CallHistoryItem[]> {
  if (!isSupabaseConfigured || !isValidUuid(currentUserId)) return [];
  try {
    const { data: rows, error } = await (supabase as any)
      .from('calls')
      .select('*')
      .or(`caller_id.eq.${currentUserId},callee_id.eq.${currentUserId}`)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error || !Array.isArray(rows) || rows.length === 0) {
      return [];
    }

    const peerIds = Array.from(
      new Set(
        rows.map((r: any) => (r.caller_id === currentUserId ? r.callee_id : r.caller_id)).filter(Boolean)
      )
    );

    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, name, handle, avatar_url')
      .in('id', peerIds as string[]);

    const profileMap = new Map((profiles || []).map((p) => [p.id, p]));

    return rows.map((r: any) => {
      const isOutgoing = r.caller_id === currentUserId;
      const peerId = isOutgoing ? r.callee_id : r.caller_id;
      const p = profileMap.get(peerId);
      return {
        id: r.id,
        callType: r.call_type === 'video' ? 'video' : 'audio',
        status: r.status || 'ended',
        direction: isOutgoing ? 'outgoing' : 'incoming',
        durationSeconds: Number(r.duration_seconds || 0),
        createdAt: r.created_at || new Date().toISOString(),
        peerId,
        peerName: p?.name || 'Saylo User',
        peerHandle: p?.handle || null,
        peerAvatarUrl: p?.avatar_url || null,
      };
    });
  } catch (err) {
    console.warn('Error fetching call history:', err);
    return [];
  }
}

/**
 * Delete a chat message sent by the current user
 */
export async function deleteChatMessage(messageId: string, senderId: string): Promise<boolean> {
  if (!isSupabaseConfigured || !isValidUuid(messageId) || !isValidUuid(senderId)) {
    return false;
  }
  try {
    const { error } = await supabase
      .from('messages')
      .delete()
      .eq('id', messageId)
      .eq('sender_id', senderId);
    if (error) {
      console.warn('Error deleting message:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Error in deleteChatMessage:', err);
    return false;
  }
}

export interface ChatPresenceState {
  onlineUserIds: string[];
  typingUserIds: string[];
}

/**
 * Subscribe to real-time online presence and typing indicators for a chat room
 */
export function subscribeToChatPresence(
  chatId: string,
  currentUserId: string,
  onChange: (state: ChatPresenceState) => void
) {
  if (!isSupabaseConfigured || !isValidUuid(chatId) || !isValidUuid(currentUserId)) {
    return {
      setTyping: (_isTyping: boolean) => {},
      unsubscribe: () => {},
    };
  }

  const channel = supabase.channel(`presence_chat_${chatId}`, {
    config: { presence: { key: currentUserId } },
  });

  const emitState = () => {
    const raw = channel.presenceState<{ typing?: boolean }>();
    const onlineUserIds = Object.keys(raw);
    const typingUserIds = onlineUserIds.filter((uid) =>
      (raw[uid] || []).some((entry) => Boolean(entry?.typing))
    );
    onChange({ onlineUserIds, typingUserIds });
  };

  channel
    .on('presence', { event: 'sync' }, emitState)
    .on('presence', { event: 'join' }, emitState)
    .on('presence', { event: 'leave' }, emitState)
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ typing: false, at: Date.now() }).catch(() => {});
      }
    });

  return {
    setTyping: (isTyping: boolean) => {
      void channel.track({ typing: isTyping, at: Date.now() }).catch(() => {});
    },
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}

export interface ReactionBroadcastPayload {
  messageId: string;
  userId: string;
  emoji: string;
  action: 'add' | 'remove';
}

/**
 * Subscribe to real-time message emoji reactions for a chat room
 */
export function subscribeToChatReactions(
  chatId: string,
  onReaction: (payload: ReactionBroadcastPayload) => void
) {
  if (!isSupabaseConfigured || !isValidUuid(chatId)) {
    return {
      sendReaction: async (_payload: ReactionBroadcastPayload) => {},
      unsubscribe: () => {},
    };
  }

  const channel = supabase.channel(`reactions_chat_${chatId}`, {
    config: { broadcast: { self: false } },
  });

  channel
    .on('broadcast', { event: 'reaction' }, ({ payload }) => {
      if (payload && payload.messageId && payload.emoji && payload.userId) {
        onReaction(payload as ReactionBroadcastPayload);
      }
    })
    .subscribe();

  return {
    sendReaction: async (payload: ReactionBroadcastPayload) => {
      try {
        await channel.send({ type: 'broadcast', event: 'reaction', payload });
      } catch (err) {
        console.warn('[reactions] Failed to broadcast reaction:', err);
      }
    },
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}

/**
 * Fetch active stories from Supabase database
 */
export async function fetchStories(): Promise<any[]> {
  if (!isSupabaseConfigured) return [];

  try {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('stories')
      .select('*, user:profiles(*)')
      .or(`expires_at.gt.${now},expires_at.is.null`)
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('Error fetching stories with profiles join:', error);
      // Fallback query if join has any issue
      const { data: fallbackData } = await supabase
        .from('stories')
        .select('*')
        .order('created_at', { ascending: false });

      if (fallbackData && fallbackData.length > 0) {
        const userIds = Array.from(new Set(fallbackData.map((s) => s.user_id)));
        const { data: profiles } = await supabase.from('profiles').select('*').in('id', userIds);
        const profileMap = new Map((profiles || []).map((p) => [p.id, p]));
        return fallbackData.map((s) => ({
          ...s,
          user: profileMap.get(s.user_id),
        }));
      }
      return [];
    }

    return data || [];
  } catch (err) {
    console.warn('Error in fetchStories:', err);
    return [];
  }
}

/**
 * Subscribe to realtime changes (INSERT, UPDATE, DELETE) on the stories table
 */
export function subscribeToStories(onStoriesChange: () => void) {
  if (!isSupabaseConfigured) {
    return { unsubscribe: () => {} };
  }

  const channelName = `stories_realtime_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'stories',
      },
      () => {
        onStoriesChange();
      }
    )
    .subscribe();

  return {
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}

/**
 * Subscribe to realtime message changes across all chats
 */
export function subscribeToMessages(onMessageChange: (payload?: any) => void) {
  if (!isSupabaseConfigured) {
    return { unsubscribe: () => {} };
  }

  const channelName = `messages_realtime_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'messages',
      },
      (payload) => {
        onMessageChange(payload);
      }
    )
    .subscribe();

  return {
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}

/**
 * Post a new story using Edge Function endpoint with fallback
 */
export async function postStory(params: CreateStoryParams): Promise<StoryRow | null> {
  if (!isSupabaseConfigured) return null;

  try {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('stories')
      .insert({
        user_id: params.userId,
        media_url: params.mediaUrl,
        media_type: params.mediaType as any,
        caption: params.caption || null,
        expires_at: expiresAt,
      })
      .select()
      .single();

    if (error) {
      console.warn('Error posting story to Supabase:', error.message || error);
      return null;
    }
    return data;
  } catch (err) {
    console.warn('Error in postStory:', err);
    return null;
  }
}

/**
 * Upload a media file (URI) to a Supabase Storage bucket
 */
export async function uploadMedia(
  bucket: 'avatars' | 'stories' | 'attachments',
  localUri: string,
  fileName: string
): Promise<string | null> {
  if (!isSupabaseConfigured) return localUri;

  try {
    let arrayBuffer: ArrayBuffer;
    let contentType = 'image/jpeg';

    if (Platform.OS === 'web') {
      const response = await fetch(localUri);
      if (!response.ok) throw new Error(`Could not read selected image (${response.status}).`);
      const blob = await response.blob();
      arrayBuffer = await blob.arrayBuffer();
      contentType = blob.type || contentType;
    } else {
      // Android/iOS image-picker assets are local file:// URIs. Native fetch
      // does not reliably turn those URIs into uploadable Blobs, so use the
      // SDK 58 File API to read the original bytes directly.
      const file = new File(localUri);
      if (!file.exists) throw new Error('The selected image is no longer available on the device.');
      arrayBuffer = await file.arrayBuffer();
      contentType = file.type || contentType;
    }

    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(`${Date.now()}_${fileName}`, arrayBuffer, {
        contentType,
        upsert: true,
      });

    if (error) {
      console.warn('Error uploading media to Supabase:', error.message || error);
      return null;
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(bucket).getPublicUrl(data.path);

    return publicUrl || localUri;
  } catch (err) {
    console.warn('Upload error:', err);
    return null;
  }
}

export interface SharedMediaItem {
  id: string;
  url: string;
  type: 'image' | 'video' | 'file';
  createdAt: string;
  label?: string;
}

/**
 * Block a user for the current user
 */
export async function blockUser(blockerId: string, blockedId: string): Promise<boolean> {
  if (!isValidUuid(blockerId) || !isValidUuid(blockedId)) return false;

  try {
    // 1. Persist to Supabase if configured
    if (isSupabaseConfigured) {
      const { error } = await supabase.from('blocked_users').upsert(
        {
          blocker_id: blockerId,
          blocked_id: blockedId,
        },
        { onConflict: 'blocker_id,blocked_id' }
      );
      if (error && error.code !== '42P01') {
        console.warn('Error blocking user in Supabase:', error.message || error);
      }
    }

    // 2. Cache locally in AsyncStorage for instant offline access and fallback
    try {
      const key = `blocked_users_${blockerId}`;
      const raw = await AsyncStorage.getItem(key);
      const list: string[] = raw ? JSON.parse(raw) : [];
      if (!list.includes(blockedId)) {
        list.push(blockedId);
        await AsyncStorage.setItem(key, JSON.stringify(list));
      }
    } catch {
      // ignore
    }

    return true;
  } catch (err) {
    console.warn('Error in blockUser:', err);
    return false;
  }
}

/**
 * Unblock a previously blocked user
 */
export async function unblockUser(blockerId: string, blockedId: string): Promise<boolean> {
  if (!isValidUuid(blockerId) || !isValidUuid(blockedId)) return false;

  try {
    // 1. Delete from Supabase if configured
    if (isSupabaseConfigured) {
      const { error } = await supabase
        .from('blocked_users')
        .delete()
        .eq('blocker_id', blockerId)
        .eq('blocked_id', blockedId);
      if (error && error.code !== '42P01') {
        console.warn('Error unblocking user in Supabase:', error.message || error);
      }
    }

    // 2. Remove from local AsyncStorage cache
    try {
      const key = `blocked_users_${blockerId}`;
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const list: string[] = JSON.parse(raw);
        const filtered = list.filter((id) => id !== blockedId);
        await AsyncStorage.setItem(key, JSON.stringify(filtered));
      }
    } catch {
      // ignore
    }

    return true;
  } catch (err) {
    console.warn('Error in unblockUser:', err);
    return false;
  }
}

/**
 * Check if target user is blocked by current user
 */
export async function checkIsUserBlocked(blockerId: string, blockedId: string): Promise<boolean> {
  if (!isValidUuid(blockerId) || !isValidUuid(blockedId)) return false;

  try {
    // Check Supabase first
    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('blocked_users')
        .select('id')
        .eq('blocker_id', blockerId)
        .eq('blocked_id', blockedId)
        .maybeSingle();

      if (!error && data) {
        return true;
      }
    }

    // Fallback to local storage
    try {
      const key = `blocked_users_${blockerId}`;
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const list: string[] = JSON.parse(raw);
        return list.includes(blockedId);
      }
    } catch {
      // ignore
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Submit a complaint/report for a user and store in database
 */
export async function reportUser(
  reporterId: string,
  reportedId: string,
  reason: string,
  details?: string
): Promise<boolean> {
  if (!isValidUuid(reporterId) || !isValidUuid(reportedId)) return false;

  try {
    // 1. Insert into Supabase reports table
    if (isSupabaseConfigured) {
      const { error } = await supabase.from('reports').insert({
        reporter_id: reporterId,
        reported_id: reportedId,
        reason: reason.trim(),
        details: details ? details.trim() : null,
        status: 'pending',
      });
      if (error && error.code !== '42P01') {
        console.warn('Error submitting report to Supabase:', error.message || error);
      }
    }

    // 2. Also save to local AsyncStorage storage as audit log
    try {
      const key = `reports_${reporterId}`;
      const raw = await AsyncStorage.getItem(key);
      const list = raw ? JSON.parse(raw) : [];
      list.push({
        id: `report_${Date.now()}`,
        reportedId,
        reason,
        details,
        createdAt: new Date().toISOString(),
      });
      await AsyncStorage.setItem(key, JSON.stringify(list));
    } catch {
      // ignore
    }

    return true;
  } catch (err) {
    console.warn('Error in reportUser:', err);
    return false;
  }
}

/**
 * Fetch real shared media (images/videos) between current user and target contact
 */
export async function fetchSharedMedia(
  currentUserId: string,
  targetUserId: string
): Promise<SharedMediaItem[]> {
  if (!isValidUuid(currentUserId) || !isValidUuid(targetUserId)) {
    return [];
  }

  try {
    // 1. Find shared chat
    const { data: myMemberships } = await supabase
      .from('chat_members')
      .select('chat_id')
      .eq('user_id', currentUserId);

    const myChatIds = (myMemberships || []).map((m) => m.chat_id);
    if (myChatIds.length === 0) return [];

    const { data: partnerMemberships } = await supabase
      .from('chat_members')
      .select('chat_id')
      .eq('user_id', targetUserId)
      .in('chat_id', myChatIds);

    const sharedChatIds = (partnerMemberships || []).map((m) => m.chat_id);
    if (sharedChatIds.length === 0) return [];

    // 2. Fetch messages in shared chat(s) that have media_url
    const { data: messages, error: msgError } = await supabase
      .from('messages')
      .select('id, media_url, content, created_at')
      .in('chat_id', sharedChatIds)
      .not('media_url', 'is', null)
      .order('created_at', { ascending: false });

    if (msgError) {
      console.warn('Error fetching shared media messages:', msgError);
      return [];
    }

    if (!messages || messages.length === 0) return [];

    return messages
      .filter((m) => m.media_url && typeof m.media_url === 'string' && m.media_url.trim().length > 0)
      .map((m, index) => {
        const isVideo =
          m.media_url.includes('.mp4') ||
          m.media_url.includes('.mov') ||
          m.media_url.includes('.webm');
        return {
          id: m.id,
          url: m.media_url,
          type: isVideo ? 'video' : 'image',
          createdAt: m.created_at,
          label: m.content ? m.content.slice(0, 20) : `Media ${index + 1}`,
        };
      });
  } catch (err) {
    console.warn('Error in fetchSharedMedia:', err);
    return [];
  }
}

/**
 * Fetch favorite contact IDs for current user
 */
export async function getFavoriteContacts(userId: string): Promise<string[]> {
  if (!isValidUuid(userId)) return [];

  // Check Supabase first if configured
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('favorite_contacts')
        .select('contact_id')
        .eq('user_id', userId);

      if (!error && data) {
        const ids = data.map((d: any) => d.contact_id);
        try {
          await AsyncStorage.setItem(`favorite_contacts_${userId}`, JSON.stringify(ids));
        } catch {}
        return ids;
      }
    } catch {}
  }

  // Fallback to AsyncStorage
  try {
    const raw = await AsyncStorage.getItem(`favorite_contacts_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Toggle favorite status of a contact
 */
export async function toggleFavoriteContact(
  userId: string,
  contactId: string,
  isFavorite: boolean
): Promise<boolean> {
  if (!isValidUuid(userId) || !isValidUuid(contactId)) return false;

  try {
    // 1. Update Supabase
    if (isSupabaseConfigured) {
      if (isFavorite) {
        const { error } = await supabase.from('favorite_contacts').upsert(
          { user_id: userId, contact_id: contactId },
          { onConflict: 'user_id,contact_id' }
        );
        if (error && error.code !== '42P01') {
          console.warn('Error saving favorite contact to Supabase:', error.message || error);
        }
      } else {
        const { error } = await supabase
          .from('favorite_contacts')
          .delete()
          .eq('user_id', userId)
          .eq('contact_id', contactId);
        if (error && error.code !== '42P01') {
          console.warn('Error removing favorite contact from Supabase:', error.message || error);
        }
      }
    }

    // 2. Update local AsyncStorage cache
    try {
      const key = `favorite_contacts_${userId}`;
      const raw = await AsyncStorage.getItem(key);
      const list: string[] = raw ? JSON.parse(raw) : [];
      let updated: string[];
      if (isFavorite) {
        updated = list.includes(contactId) ? list : [...list, contactId];
      } else {
        updated = list.filter((id) => id !== contactId);
      }
      await AsyncStorage.setItem(key, JSON.stringify(updated));
    } catch {}

    return true;
  } catch (err) {
    console.warn('Error in toggleFavoriteContact:', err);
    return false;
  }
}

/**
 * Check if a specific contact is favorited
 */
export async function isContactFavorite(userId: string, contactId: string): Promise<boolean> {
  if (!isValidUuid(userId) || !isValidUuid(contactId)) return false;

  try {
    const favorites = await getFavoriteContacts(userId);
    return favorites.includes(contactId);
  } catch {
    return false;
  }
}

export interface CommonGroupItem {
  id: string; // chat_id
  name: string;
  memberCount: number;
  createdAt: string;
}

/**
 * Fetch common groups between current user and target contact
 */
export async function fetchGroupsInCommon(
  currentUserId: string,
  targetUserId: string
): Promise<CommonGroupItem[]> {
  if (!isValidUuid(currentUserId) || !isValidUuid(targetUserId)) {
    return [];
  }

  try {
    // 1. Find all chat IDs current user belongs to
    const { data: myMemberships } = await supabase
      .from('chat_members')
      .select('chat_id')
      .eq('user_id', currentUserId);

    const myChatIds = (myMemberships || []).map((m) => m.chat_id);
    if (myChatIds.length === 0) return [];

    // 2. Find mutual chat IDs target user belongs to
    const { data: partnerMemberships } = await supabase
      .from('chat_members')
      .select('chat_id')
      .eq('user_id', targetUserId)
      .in('chat_id', myChatIds);

    const sharedChatIds = (partnerMemberships || []).map((m) => m.chat_id);
    if (sharedChatIds.length === 0) return [];

    // 3. Filter for groups (is_group = true)
    const { data: groupChats, error } = await supabase
      .from('chats')
      .select('id, name, created_at')
      .in('id', sharedChatIds)
      .eq('is_group', true);

    if (error || !groupChats || groupChats.length === 0) {
      return [];
    }

    // 4. Get member counts
    const { data: groupMembers } = await supabase
      .from('chat_members')
      .select('chat_id')
      .in('chat_id', groupChats.map((g) => g.id));

    const countMap = new Map<string, number>();
    (groupMembers || []).forEach((m) => {
      countMap.set(m.chat_id, (countMap.get(m.chat_id) || 0) + 1);
    });

    return groupChats.map((g) => ({
      id: g.id,
      name: g.name || 'Group Chat',
      memberCount: countMap.get(g.id) || 2,
      createdAt: g.created_at,
    }));
  } catch (err) {
    console.warn('Error in fetchGroupsInCommon:', err);
    return [];
  }
}

/**
 * Create a new group chat with members
 */
export async function createGroupChat(
  currentUserId: string,
  memberIds: string[],
  groupName: string
): Promise<string | null> {
  if (!isSupabaseConfigured || !isValidUuid(currentUserId)) return null;

  try {
    const newGroupId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
          });

    const { error: chatErr } = await supabase.from('chats').insert({
      id: newGroupId,
      is_group: true,
      name: groupName.trim(),
      created_by: currentUserId,
    });

    if (chatErr) {
      console.warn('Error creating group chat:', chatErr);
      return null;
    }

    const uniqueMembers = Array.from(new Set([currentUserId, ...memberIds.filter(isValidUuid)]));
    const memberRows = uniqueMembers.map((userId) => ({
      chat_id: newGroupId,
      user_id: userId,
    }));

    const { error: memberErr } = await supabase.from('chat_members').insert(memberRows);
    if (memberErr) {
      console.warn('Error adding members to group:', memberErr);
    }

    return newGroupId;
  } catch (err) {
    console.warn('Error in createGroupChat:', err);
    return null;
  }
}

/**
 * Helper to generate realistic Nigerian NUBAN account number
 */
function generateBankCredentials(userId: string) {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash << 5) - hash + userId.charCodeAt(i);
    hash |= 0;
  }
  const positive = Math.abs(hash);
  // Generate 10-digit Nigerian NUBAN starting with standard commercial/MFB prefix (e.g. '08' or '01')
  const part1 = String(positive).slice(0, 4).padEnd(4, '8');
  const part2 = String(positive * 7).slice(0, 4).padEnd(4, '2');
  const part3 = String(positive * 13).slice(0, 2).padEnd(2, '5');
  const acc = `${part1}${part2}${part3}`.slice(0, 10);
  return { accountNumber: acc, iban: null };
}

/**
 * Fetch or initialize the user's real wallet record
 */
export async function getOrCreateUserWallet(userId: string): Promise<WalletRow | null> {
  if (!userId || !isValidUuid(userId)) return null;

  const cacheKey = `wallet_${userId}`;

  // 1. Check Supabase
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('wallets')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (!error && data) {
        try {
          await AsyncStorage.setItem(cacheKey, JSON.stringify(data));
        } catch {}
        return data as WalletRow;
      }

      // If not found in database, initialize a new wallet record
      if (!data && (!error || error.code === 'PGRST116')) {
        const { accountNumber } = generateBankCredentials(userId);
        const newWallet = {
          user_id: userId,
          balance: 0.0,
          currency: 'NGN',
          account_number: accountNumber,
          tier: 'Tier 3 (BVN Linked)',
        };

        const { data: inserted, error: insertErr } = await supabase
          .from('wallets')
          .insert(newWallet)
          .select()
          .maybeSingle();

        if (!insertErr && inserted) {
          try {
            await AsyncStorage.setItem(cacheKey, JSON.stringify(inserted));
          } catch {}
          return inserted as WalletRow;
        }
      }
    } catch (err) {
      console.warn('Error fetching wallet from Supabase:', err);
    }
  }

  // 2. Offline / local fallback
  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    if (raw) {
      return JSON.parse(raw);
    }

    const { accountNumber } = generateBankCredentials(userId);
    const fallbackWallet: WalletRow = {
      id: `wallet-${userId}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      user_id: userId,
      balance: 0.0,
      currency: 'NGN',
      account_number: accountNumber,
      iban: null,
      tier: 'Tier 3 (BVN Linked)',
    };
    await AsyncStorage.setItem(cacheKey, JSON.stringify(fallbackWallet));
    return fallbackWallet;
  } catch {
    return null;
  }
}

/**
 * Fetch real wallet transactions for user
 */
export async function fetchWalletTransactions(userId: string): Promise<WalletTransactionRow[]> {
  if (!userId || !isValidUuid(userId)) return [];

  const cacheKey = `wallet_txs_${userId}`;

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('wallet_transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && data) {
        try {
          await AsyncStorage.setItem(cacheKey, JSON.stringify(data));
        } catch {}
        return data as WalletTransactionRow[];
      }
    } catch (err) {
      console.warn('Error fetching wallet transactions:', err);
    }
  }

  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Top up the user's wallet with funds
 */
export async function topUpUserWallet(
  userId: string,
  amount: number,
  description?: string
): Promise<{ success: boolean; newBalance?: number; error?: string }> {
  if (!userId || !isValidUuid(userId) || amount <= 0) {
    return { success: false, error: 'Invalid user or amount' };
  }

  const cacheKey = `wallet_${userId}`;
  const txCacheKey = `wallet_txs_${userId}`;

  // 1. Try Supabase RPC top_up_wallet
  if (isSupabaseConfigured) {
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('top_up_wallet', {
        p_amount: amount,
        p_description: description || 'Top Up',
      });

      if (!rpcErr && rpcData && (rpcData as any).success) {
        const newBal = Number((rpcData as any).new_balance);
        return { success: true, newBalance: newBal };
      }
    } catch {}

    // Fallback direct table updates
    try {
      let wallet = await getOrCreateUserWallet(userId);
      if (wallet) {
        const nextBalance = Number(wallet.balance) + amount;
        await supabase
          .from('wallets')
          .update({ balance: nextBalance, updated_at: new Date().toISOString() })
          .eq('id', wallet.id);

        await supabase.from('wallet_transactions').insert({
          wallet_id: wallet.id,
          user_id: userId,
          type: 'topup',
          amount,
          description: description || 'Top Up',
          status: 'completed',
        });

        try {
          wallet.balance = nextBalance;
          await AsyncStorage.setItem(cacheKey, JSON.stringify(wallet));
        } catch {}

        return { success: true, newBalance: nextBalance };
      }
    } catch (err: any) {
      console.warn('Error in topUp direct table fallback:', err);
    }
  }

  // 2. Offline fallback
  try {
    const current = await getOrCreateUserWallet(userId);
    if (current) {
      const nextBalance = Number(current.balance) + amount;
      current.balance = nextBalance;
      await AsyncStorage.setItem(cacheKey, JSON.stringify(current));

      const newTx: WalletTransactionRow = {
        id: `tx-${Date.now()}`,
        created_at: new Date().toISOString(),
        wallet_id: current.id,
        user_id: userId,
        recipient_id: null,
        recipient_name: null,
        type: 'topup',
        amount,
        description: description || 'Top Up',
        status: 'completed',
      };
      const existingTxs = await fetchWalletTransactions(userId);
      await AsyncStorage.setItem(txCacheKey, JSON.stringify([newTx, ...existingTxs]));

      return { success: true, newBalance: nextBalance };
    }
  } catch {}

  return { success: false, error: 'Could not complete top up' };
}

/**
 * Transfer funds from current user to a contact
 */
export async function transferUserFunds(
  senderId: string,
  recipientId: string,
  recipientName: string,
  amount: number,
  note?: string
): Promise<{ success: boolean; newBalance?: number; error?: string }> {
  if (!senderId || !recipientId || amount <= 0) {
    return { success: false, error: 'Invalid transfer parameters' };
  }

  // 1. Try Supabase RPC transfer_wallet_funds
  if (isSupabaseConfigured && isValidUuid(senderId) && isValidUuid(recipientId)) {
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc('transfer_wallet_funds', {
        p_recipient_id: recipientId,
        p_amount: amount,
        p_note: note || 'Transfer',
      });

      if (!rpcErr && rpcData && (rpcData as any).success) {
        const newBal = Number((rpcData as any).new_balance);
        return { success: true, newBalance: newBal };
      }
    } catch {}

    // Fallback direct table updates
    try {
      const senderWallet = await getOrCreateUserWallet(senderId);
      if (!senderWallet || senderWallet.balance < amount) {
        return { success: false, error: 'Insufficient balance' };
      }

      const recipientWallet = await getOrCreateUserWallet(recipientId);
      const newSenderBalance = Number(senderWallet.balance) - amount;

      await supabase
        .from('wallets')
        .update({ balance: newSenderBalance, updated_at: new Date().toISOString() })
        .eq('id', senderWallet.id);

      if (recipientWallet) {
        const newRecipientBalance = Number(recipientWallet.balance) + amount;
        await supabase
          .from('wallets')
          .update({ balance: newRecipientBalance, updated_at: new Date().toISOString() })
          .eq('id', recipientWallet.id);
      }

      await supabase.from('wallet_transactions').insert({
        wallet_id: senderWallet.id,
        user_id: senderId,
        recipient_id: recipientId,
        recipient_name: recipientName,
        type: 'transfer_out',
        amount: -amount,
        description: note || 'Transfer sent',
        status: 'completed',
      });

      try {
        senderWallet.balance = newSenderBalance;
        await AsyncStorage.setItem(`wallet_${senderId}`, JSON.stringify(senderWallet));
      } catch {}

      return { success: true, newBalance: newSenderBalance };
    } catch (err: any) {
      console.warn('Error in transfer direct table fallback:', err);
    }
  }

  // 2. Offline fallback
  try {
    const senderWallet = await getOrCreateUserWallet(senderId);
    if (!senderWallet || senderWallet.balance < amount) {
      return { success: false, error: 'Insufficient balance' };
    }

    const newSenderBalance = Number(senderWallet.balance) - amount;
    senderWallet.balance = newSenderBalance;
    await AsyncStorage.setItem(`wallet_${senderId}`, JSON.stringify(senderWallet));

    const newTx: WalletTransactionRow = {
      id: `tx-${Date.now()}`,
      created_at: new Date().toISOString(),
      wallet_id: senderWallet.id,
      user_id: senderId,
      recipient_id: recipientId,
      recipient_name: recipientName,
      type: 'transfer_out',
      amount: -amount,
      description: note || 'Transfer sent',
      status: 'completed',
    };
    const existingTxs = await fetchWalletTransactions(senderId);
    await AsyncStorage.setItem(`wallet_txs_${senderId}`, JSON.stringify([newTx, ...existingTxs]));

    return { success: true, newBalance: newSenderBalance };
  } catch {}

  return { success: false, error: 'Transfer failed' };
}

/**
 * Realtime subscription to wallet changes
 */
export function subscribeToWallet(userId: string, onUpdate: () => void) {
  if (!isSupabaseConfigured || !isValidUuid(userId)) {
    return { unsubscribe: () => {} };
  }

  const channelName = `wallet_${userId}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'wallets',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onUpdate();
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'wallet_transactions',
        filter: `user_id=eq.${userId}`,
      },
      () => {
        onUpdate();
      }
    )
    .subscribe();

  return {
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}

/**
 * Fetch user's registered bank accounts
 */
export async function fetchUserBankAccounts(userId: string): Promise<UserBankAccountRow[]> {
  if (!userId || !isValidUuid(userId)) return [];

  const cacheKey = `user_bank_accounts_${userId}`;

  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('user_bank_accounts')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (!error && data) {
        try {
          await AsyncStorage.setItem(cacheKey, JSON.stringify(data));
        } catch {}
        return data as UserBankAccountRow[];
      }
    } catch (err) {
      console.warn('Error fetching user bank accounts:', err);
    }
  }

  try {
    const raw = await AsyncStorage.getItem(cacheKey);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Add / link a new bank account for the user
 */
export async function addUserBankAccount(
  userId: string,
  params: {
    bankName: string;
    accountNumber: string;
    accountName: string;
    bankCode?: string;
  }
): Promise<{ success: boolean; bankAccount?: UserBankAccountRow; error?: string }> {
  if (!userId || !params.accountNumber || !params.bankName) {
    return { success: false, error: 'Invalid bank account parameters' };
  }

  const cacheKey = `user_bank_accounts_${userId}`;
  const newAccountRecord = {
    user_id: userId,
    bank_name: params.bankName,
    account_number: params.accountNumber,
    account_name: params.accountName,
    bank_code: params.bankCode || null,
    is_primary: true,
    is_active: true,
  };

  if (isSupabaseConfigured && isValidUuid(userId)) {
    try {
      const { data, error } = await supabase
        .from('user_bank_accounts')
        .insert(newAccountRecord)
        .select()
        .single();

      if (!error && data) {
        const existing = await fetchUserBankAccounts(userId);
        const updated = [data as UserBankAccountRow, ...existing.filter((b) => b.id !== data.id)];
        await AsyncStorage.setItem(cacheKey, JSON.stringify(updated));
        return { success: true, bankAccount: data as UserBankAccountRow };
      }
    } catch (err: any) {
      console.warn('Error adding bank account in Supabase:', err);
    }
  }

  // Offline / fallback storage
  const localAccount: UserBankAccountRow = {
    id: `bank-${Date.now()}`,
    created_at: new Date().toISOString(),
    ...newAccountRecord,
  };
  try {
    const existing = await fetchUserBankAccounts(userId);
    const updated = [localAccount, ...existing];
    await AsyncStorage.setItem(cacheKey, JSON.stringify(updated));
    return { success: true, bankAccount: localAccount };
  } catch {}

  return { success: false, error: 'Failed to link bank account' };
}

/**
 * Remove / deactivate a user's bank account
 */
export async function removeUserBankAccount(
  userId: string,
  accountId: string
): Promise<{ success: boolean; error?: string }> {
  if (!userId || !accountId) return { success: false };

  const cacheKey = `user_bank_accounts_${userId}`;

  if (isSupabaseConfigured && isValidUuid(userId)) {
    try {
      await supabase
        .from('user_bank_accounts')
        .update({ is_active: false })
        .eq('id', accountId)
        .eq('user_id', userId);
    } catch (err) {
      console.warn('Error unlinking bank account in Supabase:', err);
    }
  }

  try {
    const existing = await fetchUserBankAccounts(userId);
    const updated = existing.filter((b) => b.id !== accountId);
    await AsyncStorage.setItem(cacheKey, JSON.stringify(updated));
    return { success: true };
  } catch {
    return { success: false, error: 'Failed to unlink bank account' };
  }
}



