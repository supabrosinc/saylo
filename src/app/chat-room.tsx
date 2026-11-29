import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Image,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/theme-context';
import { useAuth } from '@/context/auth-context';
import { Typography } from '@/constants/theme';
import { getContactById } from '@/constants/contacts';
import { supabase } from '@/lib/supabase';
import { ProfileRow } from '@/types/database.types';
import {
  fetchConversationMessages,
  fetchRegisteredProfiles,
  sendChatMessage,
  updateChatMessage,
  deleteChatMessage,
  subscribeToChatMessages,
  subscribeToChatPresence,
  subscribeToChatReactions,
  getOrCreateDirectChat,
  markChatMessagesAsRead,
  uploadMedia,
  isValidUuid,
  FormattedMessage,
} from '@/services/supabase-service';
import {
  isVoiceNoteRecordingSupported,
  startVoiceNoteRecording,
  cancelVoiceNoteRecording,
  stopAndUploadVoiceNote,
  isAudioMediaUrl,
} from '@/services/voice-note-service';
import { AudioMessageBubble } from '@/components/audio-message-bubble';
import {
  formatChatDateSeparator,
  formatMessageBubbleTime,
  isSameDay,
} from '@/utils/date-utils';
import { useCall } from '@/context/call-context';
import { EmojiPicker } from '@/components/emoji-picker';
import { isJumboEmojiOnly, QUICK_REACTION_EMOJIS } from '@/utils/emoji-utils';
import { copyToClipboard, showAlert } from '@/utils/clipboard';

const AVATAR_BG_COLORS = [
  '#6366F1',
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
];

function getAvatarBgColor(name?: string | null): string {
  if (!name) return '#6366F1';
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return AVATAR_BG_COLORS[Math.abs(hash) % AVATAR_BG_COLORS.length];
}

// Map<messageId, Record<emoji, userId[]>>
type ReactionsMap = Record<string, Record<string, string[]>>;

function reactionsStorageKey(chatId: string) {
  return `@saylo_reactions_${chatId}`;
}

function createTempMessageId(): string {
  return `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function createChatAttachmentFilename(userId: string): string {
  return `chat_${userId}_${Date.now()}.jpg`;
}

function applyReactionUpdate(
  prev: ReactionsMap,
  messageId: string,
  emoji: string,
  userId: string,
  action: 'add' | 'remove'
): ReactionsMap {
  const msgReactions = { ...(prev[messageId] || {}) };
  const existingUsers = msgReactions[emoji] || [];
  if (action === 'add') {
    if (!existingUsers.includes(userId)) {
      msgReactions[emoji] = [...existingUsers, userId];
    }
  } else {
    const filtered = existingUsers.filter((id) => id !== userId);
    if (filtered.length > 0) {
      msgReactions[emoji] = filtered;
    } else {
      delete msgReactions[emoji];
    }
  }
  return { ...prev, [messageId]: msgReactions };
}

export default function ChatRoomScreen() {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const { user, profile, isLoading: isAuthLoading } = useAuth();
  const params = useLocalSearchParams<{
    id?: string;
    chatId?: string;
    name?: string;
    avatarUrl?: string;
    handle?: string;
    isGroup?: string;
  }>();

  const currentUserId = user?.id || profile?.id;
  const recipientUserId = params.id;
  const contact = getContactById(recipientUserId || '1');

  const [partnerProfile, setPartnerProfile] = useState<ProfileRow | null>(null);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<FormattedMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [activeChatId, setActiveChatId] = useState<string | undefined>(params.chatId);
  const activeChatIdRef = useRef<string | undefined>(params.chatId);
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [viewportBottomOffset, setViewportBottomOffset] = useState(0);

  // Emoji picker, reactions, reply, attachments, presence
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactions, setReactions] = useState<ReactionsMap>({});
  const [selectedMessage, setSelectedMessage] = useState<FormattedMessage | null>(null);
  const [replyingTo, setReplyingTo] = useState<FormattedMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<FormattedMessage | null>(null);
  const [editedIds, setEditedIds] = useState<Record<string, boolean>>({});
  const [forwardingMessage, setForwardingMessage] = useState<FormattedMessage | null>(null);
  const [forwardUsers, setForwardUsers] = useState<ProfileRow[]>([]);
  const [loadingForwardUsers, setLoadingForwardUsers] = useState(false);
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatSearchQuery, setInChatSearchQuery] = useState('');
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [viewingImageUrl, setViewingImageUrl] = useState<string | null>(null);
  const [isPartnerOnline, setIsPartnerOnline] = useState(false);
  const [isPartnerTyping, setIsPartnerTyping] = useState(false);

  const presenceControllerRef = useRef<{ setTyping: (v: boolean) => void; unsubscribe: () => void } | null>(null);
  const reactionsControllerRef = useRef<{
    sendReaction: (p: { messageId: string; userId: string; emoji: string; action: 'add' | 'remove' }) => Promise<void>;
    unsubscribe: () => void;
  } | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto-scroll messages up and adjust container when keypad opens on mobile
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.visualViewport) {
      const handleVisualViewportChange = () => {
        if (!window.visualViewport) return;
        const currentViewportHeight = window.visualViewport.height;
        const windowHeight = window.innerHeight;
        const offset = Math.max(0, windowHeight - currentViewportHeight);
        setViewportBottomOffset(offset);
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 80);
      };

      window.visualViewport.addEventListener('resize', handleVisualViewportChange);
      window.visualViewport.addEventListener('scroll', handleVisualViewportChange);
      return () => {
        window.visualViewport?.removeEventListener('resize', handleVisualViewportChange);
        window.visualViewport?.removeEventListener('scroll', handleVisualViewportChange);
      };
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, () => {
      setShowEmojiPicker(false);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const isGroup = params.isGroup === 'true';
  const isUuidRecipient = Boolean(recipientUserId && isValidUuid(recipientUserId));

  const contactDisplayName = isGroup
    ? params.name || 'Group Chat'
    : partnerProfile?.name ||
      params.name ||
      (isUuidRecipient ? 'Chat' : contact.name);

  const contactHandle = isGroup
    ? 'Group'
    : partnerProfile?.handle ||
      params.handle ||
      (isUuidRecipient ? '' : contact.handle);

  const contactAvatarUrl =
    partnerProfile?.avatar_url ||
    (params.avatarUrl && params.avatarUrl.length > 0 ? params.avatarUrl : null);

  const contactStatus = isPartnerTyping
    ? 'typing...'
    : isPartnerOnline
    ? 'Online'
    : isGroup
    ? 'Group conversation'
    : partnerProfile?.status ||
      (partnerProfile?.last_seen_at ? 'Last seen recently' : isUuidRecipient ? 'Offline' : contact.lastSeen);

  const avatarInitial = (contactDisplayName ? contactDisplayName.charAt(0) : 'U').toUpperCase();
  const avatarBgColor = getAvatarBgColor(contactDisplayName);

  // 1. Initial load of chat conversation and messages
  useEffect(() => {
    let isMounted = true;

    if (isAuthLoading) {
      return;
    }

    const safeUserId = currentUserId;

    async function loadConversation() {
      if (!safeUserId || !isValidUuid(safeUserId)) {
        if (isMounted) {
          setLoadingMessages(false);
        }
        return;
      }

      setLoadingMessages(true);
      let currentChat = params.chatId;

      if (
        !currentChat &&
        !isGroup &&
        recipientUserId &&
        isValidUuid(recipientUserId) &&
        recipientUserId !== safeUserId
      ) {
        currentChat = (await getOrCreateDirectChat(safeUserId, recipientUserId)) || undefined;
      }

      if (currentChat) {
        activeChatIdRef.current = currentChat;
      }

      if (currentChat && isMounted) {
        setActiveChatId(currentChat);
      }

      let partnerIdToLoad =
        recipientUserId && isValidUuid(recipientUserId) && recipientUserId !== safeUserId
          ? recipientUserId
          : undefined;

      if (!partnerIdToLoad && currentChat && isValidUuid(currentChat)) {
        const { data: members } = await supabase
          .from('chat_members')
          .select('user_id')
          .eq('chat_id', currentChat);

        const other = members?.find((m) => m.user_id !== safeUserId);
        if (other && isValidUuid(other.user_id)) {
          partnerIdToLoad = other.user_id;
        }
      }

      if (partnerIdToLoad && isValidUuid(partnerIdToLoad)) {
        const { data: profileRow } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', partnerIdToLoad)
          .maybeSingle();

        if (profileRow && isMounted) {
          setPartnerProfile(profileRow);
        }
      }

      const realMessages = await fetchConversationMessages(
        currentChat,
        recipientUserId || partnerIdToLoad || '',
        safeUserId
      );

      if (isMounted) {
        setMessages(realMessages);
        setLoadingMessages(false);
      }

      if (currentChat && isValidUuid(currentChat)) {
        markChatMessagesAsRead(currentChat, safeUserId);
        AsyncStorage.getItem(reactionsStorageKey(currentChat))
          .then((raw) => {
            if (raw && isMounted) {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object') setReactions(parsed);
            }
          })
          .catch(() => {});
      }
    }

    loadConversation();

    return () => {
      isMounted = false;
      const finalChat = params.chatId || activeChatIdRef.current;
      if (finalChat && isValidUuid(finalChat) && safeUserId && isValidUuid(safeUserId)) {
        markChatMessagesAsRead(finalChat, safeUserId);
      }
    };
  }, [params.chatId, recipientUserId, currentUserId, isAuthLoading, isGroup]);

  // 2. Realtime subscriptions: messages, presence/typing, and emoji reactions
  useEffect(() => {
    if (!activeChatId || !isValidUuid(activeChatId) || !currentUserId || !isValidUuid(currentUserId)) {
      return;
    }

    const safeUserId = currentUserId;

    const subscription = subscribeToChatMessages(
      activeChatId,
      safeUserId,
      (newMsg) => {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
        if (newMsg.senderId !== safeUserId && activeChatId) {
          markChatMessagesAsRead(activeChatId, safeUserId);
        }
        setTimeout(() => {
          scrollViewRef.current?.scrollToEnd({ animated: true });
        }, 100);
      },
      (updatedMsg) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === updatedMsg.id
              ? { ...m, isRead: updatedMsg.isRead, text: updatedMsg.text }
              : m
          )
        );
      }
    );

    const presence = subscribeToChatPresence(activeChatId, safeUserId, (state) => {
      const othersOnline = state.onlineUserIds.filter((uid) => uid !== safeUserId);
      const othersTyping = state.typingUserIds.filter((uid) => uid !== safeUserId);
      setIsPartnerOnline(othersOnline.length > 0);
      setIsPartnerTyping(othersTyping.length > 0);
    });
    presenceControllerRef.current = presence;

    const reactionsSub = subscribeToChatReactions(activeChatId, (payload) => {
      setReactions((prev) => {
        const next = applyReactionUpdate(prev, payload.messageId, payload.emoji, payload.userId, payload.action);
        AsyncStorage.setItem(reactionsStorageKey(activeChatId), JSON.stringify(next)).catch(() => {});
        return next;
      });
    });
    reactionsControllerRef.current = reactionsSub;

    return () => {
      subscription.unsubscribe();
      presence.unsubscribe();
      reactionsSub.unsubscribe();
      presenceControllerRef.current = null;
      reactionsControllerRef.current = null;
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      if (activeChatId && isValidUuid(activeChatId)) {
        markChatMessagesAsRead(activeChatId, safeUserId);
      }
    };
  }, [activeChatId, currentUserId]);

  const handleToggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      if (!currentUserId) return;
      const alreadyReacted = Boolean(reactions[messageId]?.[emoji]?.includes(currentUserId));
      const action: 'add' | 'remove' = alreadyReacted ? 'remove' : 'add';

      setReactions((prev) => {
        const next = applyReactionUpdate(prev, messageId, emoji, currentUserId, action);
        if (activeChatId) {
          AsyncStorage.setItem(reactionsStorageKey(activeChatId), JSON.stringify(next)).catch(() => {});
        }
        return next;
      });

      void reactionsControllerRef.current?.sendReaction({
        messageId,
        userId: currentUserId,
        emoji,
        action,
      });
      setSelectedMessage(null);
    },
    [activeChatId, currentUserId, reactions]
  );

  const handleInputChange = (text: string) => {
    setInputText(text);
    if (presenceControllerRef.current) {
      presenceControllerRef.current.setTyping(text.trim().length > 0);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (text.trim().length > 0) {
        typingTimeoutRef.current = setTimeout(() => {
          presenceControllerRef.current?.setTyping(false);
        }, 3000);
      }
    }
  };

  const deliverMessage = async (
    textToSend: string,
    mediaUrl?: string,
    retryTempId?: string
  ) => {
    if (!currentUserId || !isValidUuid(currentUserId)) {
      showAlert('Sign In Required', 'Please sign in to send messages.');
      return;
    }

    const safeUserId = currentUserId;
    const tempId = retryTempId || createTempMessageId();
    const time = formatMessageBubbleTime(new Date());

    const optimisticMsg: FormattedMessage = {
      id: tempId,
      chatId: activeChatId,
      sender: 'me',
      senderId: safeUserId,
      text: textToSend,
      mediaUrl: mediaUrl || null,
      time,
      createdAt: new Date().toISOString(),
      failed: false,
    };

    if (retryTempId) {
      setMessages((prev) => prev.map((m) => (m.id === retryTempId ? optimisticMsg : m)));
    } else {
      setMessages((prev) => [...prev, optimisticMsg]);
    }

    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 50);

    const confirmedMsg = await sendChatMessage({
      chatId: activeChatId,
      recipientId: isGroup ? undefined : recipientUserId,
      senderId: safeUserId,
      content: textToSend,
      mediaUrl,
    });

    if (confirmedMsg) {
      if (confirmedMsg.chatId && !activeChatId) {
        setActiveChatId(confirmedMsg.chatId);
      }
      setMessages((prev) => prev.map((m) => (m.id === tempId ? confirmedMsg : m)));
    } else {
      console.warn('Failed to send message: Supabase database rejected insert.');
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, failed: true } : m))
      );
    }
  };

  // Voice note recording timer
  useEffect(() => {
    if (!isRecordingVoice) return;
    const interval = setInterval(() => {
      setRecordingSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isRecordingVoice]);

  // Cleanup active voice recording on unmount
  useEffect(() => {
    return () => {
      cancelVoiceNoteRecording();
    };
  }, []);

  const handleSend = async () => {
    if (!inputText.trim()) return;

    // If editing an existing message, update it in place
    if (editingMessage && currentUserId) {
      const updatedText = inputText.trim();
      const targetId = editingMessage.id;
      setEditingMessage(null);
      setInputText('');
      setMessages((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, text: updatedText } : m))
      );
      setEditedIds((prev) => ({ ...prev, [targetId]: true }));
      const ok = await updateChatMessage(targetId, currentUserId, updatedText);
      if (!ok) {
        showAlert('Edit Failed', 'Could not save message edit.');
      }
      return;
    }

    let finalContent = inputText.trim();
    if (replyingTo) {
      const preview = replyingTo.text.length > 60 ? `${replyingTo.text.slice(0, 60)}…` : replyingTo.text;
      finalContent = `↩ "${preview}"\n${finalContent}`;
      setReplyingTo(null);
    }

    setInputText('');
    presenceControllerRef.current?.setTyping(false);
    await deliverMessage(finalContent);
  };

  const handleStartVoiceNote = async () => {
    if (!isVoiceNoteRecordingSupported) {
      showAlert('Voice Notes', 'Voice note recording is available on Web browsers (mobile audio module coming in dev build).');
      return;
    }
    const started = await startVoiceNoteRecording();
    if (started) {
      setRecordingSeconds(0);
      setIsRecordingVoice(true);
    } else {
      showAlert('Microphone Access', 'Allow microphone access to record voice notes.');
    }
  };

  const handleCancelVoiceNote = () => {
    cancelVoiceNoteRecording();
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
  };

  const handleSendVoiceNote = async () => {
    if (!currentUserId || !isValidUuid(currentUserId)) return;
    const secs = recordingSeconds;
    setIsRecordingVoice(false);
    setRecordingSeconds(0);
    setIsUploadingAttachment(true);
    try {
      const audioUrl = await stopAndUploadVoiceNote(currentUserId);
      if (!audioUrl) {
        showAlert('Voice Note Error', 'Could not upload voice note.');
        return;
      }
      const mm = Math.floor(secs / 60);
      const ss = secs % 60;
      const durationLabel = `${mm}:${ss < 10 ? '0' : ''}${ss}`;
      await deliverMessage(`🎤 Voice message (${durationLabel})`, audioUrl);
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleOpenForwardModal = async (msg: FormattedMessage) => {
    setSelectedMessage(null);
    setForwardingMessage(msg);
    setLoadingForwardUsers(true);
    try {
      const users = await fetchRegisteredProfiles(currentUserId);
      setForwardUsers(users);
    } finally {
      setLoadingForwardUsers(false);
    }
  };

  const handleForwardToUser = async (targetUser: ProfileRow) => {
    if (!forwardingMessage || !currentUserId) return;
    const msgToForward = forwardingMessage;
    setForwardingMessage(null);
    const forwardedContent = msgToForward.text.startsWith('↪ Forwarded:')
      ? msgToForward.text
      : `↪ Forwarded:\n${msgToForward.text}`;
    const sent = await sendChatMessage({
      recipientId: targetUser.id,
      senderId: currentUserId,
      content: forwardedContent,
      mediaUrl: msgToForward.mediaUrl || undefined,
    });
    if (sent) {
      showAlert('Forwarded', `Message forwarded to ${targetUser.name || 'user'}.`);
    } else {
      showAlert('Forward Failed', 'Could not forward message.');
    }
  };

  const handleAttachPhoto = async () => {
    if (!currentUserId || !isValidUuid(currentUserId)) {
      showAlert('Sign In Required', 'Please sign in to send attachments.');
      return;
    }

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        showAlert('Permission Denied', 'Allow photo library access to send photos or videos.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const picked = result.assets[0];
      setIsUploadingAttachment(true);
      const fileName = createChatAttachmentFilename(currentUserId);
      const uploadedUrl = await uploadMedia('stories', picked.uri, fileName);

      if (!uploadedUrl) {
        showAlert('Upload Failed', 'Could not upload the photo. Please try again.');
        return;
      }

      const caption = inputText.trim() || '📷 Photo';
      if (inputText.trim()) setInputText('');
      await deliverMessage(caption, uploadedUrl);
    } catch (err) {
      console.warn('Attachment error:', err);
      showAlert('Attachment Error', 'Could not send photo.');
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleCopyMessage = async (msg: FormattedMessage) => {
    const ok = await copyToClipboard(msg.text);
    setSelectedMessage(null);
    if (ok) {
      showAlert('Copied', 'Message copied to clipboard.');
    }
  };

  const handleDeleteMessage = async (msg: FormattedMessage) => {
    setSelectedMessage(null);
    if (!currentUserId) return;
    if (msg.id.startsWith('temp-')) {
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      return;
    }
    const deleted = await deleteChatMessage(msg.id, currentUserId);
    if (deleted) {
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } else {
      showAlert('Delete Failed', 'Could not delete this message.');
    }
  };

  const handleToggleEmojiPicker = () => {
    if (showEmojiPicker) {
      setShowEmojiPicker(false);
      inputRef.current?.focus();
    } else {
      Keyboard.dismiss();
      setShowEmojiPicker(true);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  };

  const handleEmojiSelect = (emoji: string) => {
    handleInputChange(`${inputText}${emoji}`);
  };

  const handleEmojiBackspace = () => {
    if (!inputText) return;
    const chars = Array.from(inputText);
    chars.pop();
    handleInputChange(chars.join(''));
  };

  const handleOpenFriendProfile = () => {
    if (isGroup) {
      showAlert(contactDisplayName, 'Group conversation with shared members.');
      return;
    }

    router.push({
      pathname: '/friend-profile',
      params: {
        id: recipientUserId || partnerProfile?.id || '1',
        name: contactDisplayName,
        handle: contactHandle,
        avatarUrl: contactAvatarUrl || '',
      },
    });
  };

  const { startVoiceCall, startVideoCall } = useCall();

  const handleStartVoiceCall = () => {
    if (isGroup) {
      Alert.alert('Group Call', 'Group voice calling is coming soon.');
      return;
    }
    if (!recipientUserId) {
      Alert.alert('Error', 'Unable to reach user for calling.');
      return;
    }

    void startVoiceCall({
      id: recipientUserId,
      name: contactDisplayName,
      avatarUrl: contactAvatarUrl,
    });
  };

  const handleStartVideoCall = () => {
    if (isGroup) {
      Alert.alert('Group Call', 'Group video calling is coming soon.');
      return;
    }
    if (!recipientUserId) {
      Alert.alert('Error', 'Unable to reach user for calling.');
      return;
    }

    void startVideoCall({
      id: recipientUserId,
      name: contactDisplayName,
      avatarUrl: contactAvatarUrl,
    });
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style={colors.statusBarStyle} />

      <KeyboardAvoidingView
        style={[
          styles.keyboardContainer,
          { backgroundColor: colors.background },
          Platform.OS === 'web' && viewportBottomOffset > 0 && {
            paddingBottom: viewportBottomOffset,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        keyboardVerticalOffset={0}>
        {/* Full-width Top Header Bar */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.card,
              borderBottomColor: colors.cardBorder,
              paddingTop: Math.max(insets.top + 8, 20),
              paddingLeft: Math.max(insets.left + 16, 20),
              paddingRight: Math.max(insets.right + 16, 20),
            },
          ]}>
          <Pressable
            style={[styles.backButton, { backgroundColor: colors.circleBtnBg }]}
            onPress={() => router.back()}
            accessibilityLabel="Back to chats">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>

          <Pressable
            style={styles.contactHeaderPressable}
            onPress={handleOpenFriendProfile}
            accessibilityRole="button"
            accessibilityLabel={`View ${contactDisplayName}'s profile`}>
            <View
              style={[
                styles.avatarBadge,
                { backgroundColor: contactAvatarUrl ? 'transparent' : avatarBgColor },
              ]}>
              {contactAvatarUrl ? (
                <Image source={{ uri: contactAvatarUrl }} style={styles.avatarImg} />
              ) : (
                <Ionicons
                  name={isGroup ? 'people' : 'person'}
                  size={19}
                  color="#FFFFFF"
                />
              )}
              {isPartnerOnline && <View style={styles.onlineDot} />}
            </View>
            <View style={styles.nameContainer}>
              <View style={styles.nameRow}>
                <Text style={[styles.contactName, { color: colors.text }]} numberOfLines={1}>
                  {contactDisplayName}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color={colors.textSecondary}
                  style={{ marginLeft: 2 }}
                />
              </View>
              <Text
                style={[
                  styles.onlineStatus,
                  {
                    color: isPartnerTyping
                      ? '#6366F1'
                      : isPartnerOnline
                      ? '#10B981'
                      : colors.textSecondary,
                  },
                ]}>
                {contactHandle && !isPartnerTyping ? `${contactHandle} • ` : ''}
                {contactStatus}
              </Text>
            </View>
          </Pressable>

          <View style={styles.headerRightActions}>
            <Pressable
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: showInChatSearch ? 'rgba(99, 102, 241, 0.2)' : colors.circleBtnBg },
                pressed && styles.iconButtonPressed,
              ]}
              onPress={() => {
                setShowInChatSearch((prev) => !prev);
                if (showInChatSearch) setInChatSearchQuery('');
              }}
              accessibilityLabel="Search in chat">
              <Ionicons
                name="search-outline"
                size={19}
                color={showInChatSearch ? '#6366F1' : colors.text}
              />
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: colors.circleBtnBg },
                pressed && styles.iconButtonPressed,
              ]}
              onPress={handleStartVoiceCall}
              accessibilityLabel="Audio Call">
              <Ionicons name="call-outline" size={20} color={colors.text} />
            </Pressable>
            <Pressable
              style={({ pressed }) => [
                styles.iconButton,
                { backgroundColor: colors.circleBtnBg },
                pressed && styles.iconButtonPressed,
              ]}
              onPress={handleStartVideoCall}
              accessibilityLabel="Video Call">
              <Ionicons name="videocam-outline" size={21} color={colors.text} />
            </Pressable>
          </View>
        </View>

        {/* In-Chat Search Bar */}
        {showInChatSearch && (
          <View
            style={[
              styles.inChatSearchBar,
              { backgroundColor: colors.card, borderBottomColor: colors.cardBorder },
            ]}>
            <Ionicons name="search" size={16} color={colors.textSecondary} />
            <TextInput
              style={[styles.inChatSearchInput, { color: colors.text }]}
              placeholder="Search messages in this chat..."
              placeholderTextColor={colors.textSecondary}
              value={inChatSearchQuery}
              onChangeText={setInChatSearchQuery}
              autoFocus
            />
            {inChatSearchQuery.trim().length > 0 && (
              <Text style={{ fontSize: 12, color: colors.textSecondary, marginRight: 6 }}>
                {
                  messages.filter((m) =>
                    m.text.toLowerCase().includes(inChatSearchQuery.trim().toLowerCase())
                  ).length
                }{' '}
                matches
              </Text>
            )}
            <Pressable
              onPress={() => {
                setShowInChatSearch(false);
                setInChatSearchQuery('');
              }}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        )}

        {/* Full-page Messages Area */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.messageList}
          contentContainerStyle={[styles.messageContent, { paddingBottom: 16 }]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: false })}>
          {loadingMessages && (
            <ActivityIndicator
              size="small"
              color={colors.pillBtnBg}
              style={{ marginVertical: 12 }}
            />
          )}

          {!loadingMessages && messages.length === 0 && (
            <View style={styles.emptyContainer}>
              <View
                style={[
                  styles.emptyAvatarBadge,
                  { backgroundColor: contactAvatarUrl ? 'transparent' : avatarBgColor },
                ]}>
                {contactAvatarUrl ? (
                  <Image source={{ uri: contactAvatarUrl }} style={styles.emptyAvatarImg} />
                ) : !isUuidRecipient && contact.avatar ? (
                  <Image source={contact.avatar} style={styles.emptyAvatarImg} />
                ) : (
                  <Text style={styles.emptyAvatarInitial}>{avatarInitial}</Text>
                )}
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                Say hello to {contactDisplayName}!
              </Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Send a message, photo, or emoji below to start this conversation.
              </Text>
            </View>
          )}

          {messages.map((item, index) => {
            const isMe = item.senderId ? item.senderId === currentUserId : item.sender === 'me';
            const showDateSeparator =
              index === 0 || !isSameDay(messages[index - 1].createdAt, item.createdAt);
            const dateSeparatorText = formatChatDateSeparator(item.createdAt);
            const jumboEmoji = !item.mediaUrl && isJumboEmojiOnly(item.text);
            const isSearchMatch =
              inChatSearchQuery.trim().length > 0 &&
              item.text.toLowerCase().includes(inChatSearchQuery.trim().toLowerCase());
            const isAudioMsg = isAudioMediaUrl(item.mediaUrl);
            const msgReactions = reactions[item.id] || {};
            const reactionEntries = Object.entries(msgReactions).filter(([, users]) => users.length > 0);

            return (
              <React.Fragment key={item.id}>
                {showDateSeparator && (
                  <View style={styles.dateBadgeWrapper}>
                    <View
                      style={[
                        styles.dateBadge,
                        {
                          backgroundColor: isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : 'rgba(0, 0, 0, 0.04)',
                        },
                      ]}>
                      <Text style={[styles.dateBadgeText, { color: colors.textSecondary }]}>
                        {dateSeparatorText}
                      </Text>
                    </View>
                  </View>
                )}
                <View
                  style={[
                    styles.messageRow,
                    isMe ? styles.messageRowMe : styles.messageRowThem,
                  ]}>
                  {!isMe && (
                    <Pressable
                      onPress={handleOpenFriendProfile}
                      style={[
                        styles.miniAvatar,
                        { backgroundColor: contactAvatarUrl ? 'transparent' : avatarBgColor },
                      ]}>
                      {contactAvatarUrl ? (
                        <Image source={{ uri: contactAvatarUrl }} style={styles.miniAvatarImg} />
                      ) : !isUuidRecipient && contact.avatar ? (
                        <Image source={contact.avatar} style={styles.miniAvatarImg} />
                      ) : (
                        <Text style={styles.miniAvatarInitialText}>{avatarInitial}</Text>
                      )}
                    </Pressable>
                  )}

                  <View style={{ maxWidth: '82%', alignItems: isMe ? 'flex-end' : 'flex-start' }}>
                    <Pressable
                      onLongPress={() => setSelectedMessage(item)}
                      onPress={() => {
                        if (item.failed) {
                          void deliverMessage(item.text, item.mediaUrl || undefined, item.id);
                        }
                      }}
                      style={[
                        jumboEmoji ? styles.jumboBubble : styles.bubble,
                        !jumboEmoji &&
                          (isMe
                            ? [styles.bubbleMe, { backgroundColor: colors.chatBubbleMe }]
                            : [
                                styles.bubbleThem,
                                {
                                  backgroundColor: isDark ? colors.chatBubbleThem : '#F1F5F9',
                                  borderColor: isDark ? colors.chatBubbleThemBorder : '#E2E8F0',
                                },
                              ]),
                        item.failed && styles.failedBubble,
                        isSearchMatch && styles.searchMatchBubble,
                      ]}>
                      {item.mediaUrl && isAudioMsg ? (
                        <AudioMessageBubble uri={item.mediaUrl} isMe={isMe} label={item.text} />
                      ) : item.mediaUrl ? (
                        <Pressable
                          onPress={() => setViewingImageUrl(item.mediaUrl || null)}
                          style={styles.mediaWrapper}>
                          <Image
                            source={{ uri: item.mediaUrl }}
                            style={styles.messageMediaImage}
                            resizeMode="cover"
                          />
                        </Pressable>
                      ) : null}

                      {(!item.mediaUrl || (!isAudioMsg && item.text && item.text !== '📷 Photo')) && (
                        <Text
                          style={[
                            jumboEmoji ? styles.jumboEmojiText : styles.bubbleText,
                            !jumboEmoji &&
                              (isMe
                                ? [styles.bubbleTextMe, { color: colors.chatBubbleMeText }]
                                : [
                                    styles.bubbleTextThem,
                                    { color: isDark ? colors.chatBubbleThemText : '#0F172A' },
                                  ]),
                          ]}>
                          {item.text}
                        </Text>
                      )}

                      <View style={styles.timeRow}>
                        <Text
                          style={[
                            styles.timeText,
                            jumboEmoji
                              ? { color: colors.textSecondary }
                              : isMe
                              ? [styles.timeTextMe, { color: 'rgba(255, 255, 255, 0.75)' }]
                              : { color: colors.textSecondary },
                          ]}>
                          {item.failed
                            ? 'Failed • Tap to retry'
                            : `${editedIds[item.id] ? 'edited • ' : ''}${item.time}`}
                        </Text>
                        {isMe && !item.failed && (
                          <Ionicons
                            name={item.isRead ? 'checkmark-done' : 'checkmark'}
                            size={13}
                            color={
                              item.isRead
                                ? '#38BDF8'
                                : jumboEmoji
                                ? colors.textSecondary
                                : 'rgba(255, 255, 255, 0.75)'
                            }
                            style={{ marginLeft: 3 }}
                          />
                        )}
                        {item.failed && (
                          <Ionicons
                            name="alert-circle"
                            size={13}
                            color="#EF4444"
                            style={{ marginLeft: 4 }}
                          />
                        )}
                      </View>
                    </Pressable>

                    {/* Reactions Pills */}
                    {reactionEntries.length > 0 && (
                      <View style={[styles.reactionsRow, isMe && styles.reactionsRowMe]}>
                        {reactionEntries.map(([emoji, users]) => {
                          const iReacted = Boolean(currentUserId && users.includes(currentUserId));
                          return (
                            <Pressable
                              key={emoji}
                              onPress={() => handleToggleReaction(item.id, emoji)}
                              style={[
                                styles.reactionPill,
                                {
                                  backgroundColor: iReacted
                                    ? isDark
                                      ? 'rgba(99, 102, 241, 0.35)'
                                      : '#E0E7FF'
                                    : colors.card,
                                  borderColor: iReacted ? '#6366F1' : colors.cardBorder,
                                },
                              ]}>
                              <Text style={styles.reactionPillEmoji}>{emoji}</Text>
                              {users.length > 1 && (
                                <Text style={[styles.reactionPillCount, { color: colors.text }]}>
                                  {users.length}
                                </Text>
                              )}
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </View>
                </View>
              </React.Fragment>
            );
          })}
        </ScrollView>

        {/* Reply or Edit Preview Bar */}
        {(replyingTo || editingMessage) && (
          <View
            style={[
              styles.replyBar,
              { backgroundColor: colors.card, borderTopColor: colors.cardBorder },
            ]}>
            <View style={[styles.replyAccent, editingMessage && { backgroundColor: '#F59E0B' }]} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.replyLabel, editingMessage && { color: '#F59E0B' }]}>
                {editingMessage
                  ? 'Editing message'
                  : `Replying to ${replyingTo?.sender === 'me' ? 'yourself' : contactDisplayName}`}
              </Text>
              <Text style={[styles.replySnippet, { color: colors.textSecondary }]} numberOfLines={1}>
                {editingMessage ? editingMessage.text : replyingTo?.text}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                setReplyingTo(null);
                if (editingMessage) {
                  setEditingMessage(null);
                  setInputText('');
                }
              }}
              hitSlop={8}>
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        )}

        {/* Bottom Chat Input Bar / Voice Recording Bar */}
        {isRecordingVoice ? (
          <View
            style={[
              styles.inputBar,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.cardBorder,
                paddingBottom: Math.max(insets.bottom + 10, 16),
                alignItems: 'center',
              },
            ]}>
            <Pressable onPress={handleCancelVoiceNote} style={styles.attachButton}>
              <Ionicons name="trash-outline" size={22} color="#EF4444" />
            </Pressable>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#EF4444' }} />
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 14 }}>
                Recording voice note... {Math.floor(recordingSeconds / 60)}:
                {recordingSeconds % 60 < 10 ? `0${recordingSeconds % 60}` : recordingSeconds % 60}
              </Text>
            </View>
            <Pressable
              style={[styles.sendButton, { backgroundColor: colors.pillBtnBg }]}
              onPress={() => void handleSendVoiceNote()}>
              <Ionicons name="send" size={17} color={colors.pillBtnText} />
            </Pressable>
          </View>
        ) : (
          <View
            style={[
              styles.inputBar,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.cardBorder,
                paddingBottom: showEmojiPicker ? 10 : Math.max(insets.bottom + 10, 16),
              },
            ]}>
            <Pressable
              style={styles.attachButton}
              onPress={handleAttachPhoto}
              disabled={isUploadingAttachment}
              accessibilityLabel="Attach photo">
              {isUploadingAttachment ? (
                <ActivityIndicator size="small" color={colors.pillBtnBg} />
              ) : (
                <Ionicons name="add-circle-outline" size={26} color={colors.textSecondary} />
              )}
            </Pressable>

            <Pressable
              style={styles.attachButton}
              onPress={handleToggleEmojiPicker}
              accessibilityLabel={showEmojiPicker ? 'Show keyboard' : 'Open emoji picker'}>
              <Ionicons
                name={showEmojiPicker ? 'keypad-outline' : 'happy-outline'}
                size={24}
                color={showEmojiPicker ? '#6366F1' : colors.textSecondary}
              />
            </Pressable>

            <TextInput
              ref={inputRef}
              style={[
                styles.textInput,
                {
                  backgroundColor: colors.inputBg,
                  color: colors.text,
                },
              ]}
              placeholder="Type a message..."
              placeholderTextColor={colors.textSecondary}
              value={inputText}
              onChangeText={handleInputChange}
              multiline
              maxLength={4000}
              onFocus={() => {
                setShowEmojiPicker(false);
                setTimeout(() => {
                  scrollViewRef.current?.scrollToEnd({ animated: true });
                }, 120);
              }}
              onSubmitEditing={Platform.OS === 'web' ? handleSend : undefined}
              returnKeyType="send"
            />

            {inputText.trim() ? (
              <Pressable
                style={[styles.sendButton, styles.sendButtonActive, { backgroundColor: colors.pillBtnBg }]}
                onPress={handleSend}>
                <Ionicons name={editingMessage ? 'checkmark' : 'send'} size={17} color={colors.pillBtnText} />
              </Pressable>
            ) : (
              <Pressable
                style={[styles.sendButton, { backgroundColor: colors.inputBg }]}
                onPress={() => void handleStartVoiceNote()}
                accessibilityLabel="Record voice note">
                <Ionicons name="mic-outline" size={20} color={colors.text} />
              </Pressable>
            )}
          </View>
        )}

        {/* Categorized Emoji Picker */}
        <EmojiPicker
          visible={showEmojiPicker}
          onSelect={handleEmojiSelect}
          onBackspace={handleEmojiBackspace}
          onClose={() => setShowEmojiPicker(false)}
        />
      </KeyboardAvoidingView>

      {/* Long-Press Message Action & Reactions Modal */}
      <Modal
        visible={Boolean(selectedMessage)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMessage(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedMessage(null)}>
          {selectedMessage && (
            <View
              style={[
                styles.actionSheetCard,
                { backgroundColor: colors.card, borderColor: colors.cardBorder },
              ]}>
              {/* Quick Reaction Row */}
              <View style={styles.quickReactionsRow}>
                {QUICK_REACTION_EMOJIS.map((emoji) => (
                  <Pressable
                    key={emoji}
                    style={styles.quickReactionBtn}
                    onPress={() => handleToggleReaction(selectedMessage.id, emoji)}>
                    <Text style={styles.quickReactionEmoji}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>

              <View style={[styles.sheetDivider, { backgroundColor: colors.cardBorder }]} />

              <Pressable
                style={styles.sheetOption}
                onPress={() => {
                  setEditingMessage(null);
                  setReplyingTo(selectedMessage);
                  setSelectedMessage(null);
                  inputRef.current?.focus();
                }}>
                <Ionicons name="arrow-undo-outline" size={20} color={colors.text} />
                <Text style={[styles.sheetOptionText, { color: colors.text }]}>Reply</Text>
              </Pressable>

              <Pressable
                style={styles.sheetOption}
                onPress={() => void handleOpenForwardModal(selectedMessage)}>
                <Ionicons name="arrow-redo-outline" size={20} color={colors.text} />
                <Text style={[styles.sheetOptionText, { color: colors.text }]}>Forward</Text>
              </Pressable>

              {(selectedMessage.senderId === currentUserId || selectedMessage.sender === 'me') &&
                !selectedMessage.mediaUrl && (
                  <Pressable
                    style={styles.sheetOption}
                    onPress={() => {
                      setReplyingTo(null);
                      setEditingMessage(selectedMessage);
                      setInputText(selectedMessage.text);
                      setSelectedMessage(null);
                      inputRef.current?.focus();
                    }}>
                    <Ionicons name="create-outline" size={20} color={colors.text} />
                    <Text style={[styles.sheetOptionText, { color: colors.text }]}>Edit Message</Text>
                  </Pressable>
                )}

              <Pressable
                style={styles.sheetOption}
                onPress={() => void handleCopyMessage(selectedMessage)}>
                <Ionicons name="copy-outline" size={20} color={colors.text} />
                <Text style={[styles.sheetOptionText, { color: colors.text }]}>Copy Text</Text>
              </Pressable>

              {(selectedMessage.senderId === currentUserId || selectedMessage.sender === 'me') && (
                <Pressable
                  style={styles.sheetOption}
                  onPress={() => void handleDeleteMessage(selectedMessage)}>
                  <Ionicons name="trash-outline" size={20} color="#EF4444" />
                  <Text style={[styles.sheetOptionText, { color: '#EF4444' }]}>Delete Message</Text>
                </Pressable>
              )}
            </View>
          )}
        </Pressable>
      </Modal>

      {/* Forward Message Contact Picker Modal */}
      <Modal
        visible={Boolean(forwardingMessage)}
        transparent
        animationType="slide"
        onRequestClose={() => setForwardingMessage(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setForwardingMessage(null)}>
          <View
            style={[
              styles.actionSheetCard,
              { backgroundColor: colors.card, borderColor: colors.cardBorder, maxHeight: '70%' },
            ]}>
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, padding: 10 }}>
              Forward to...
            </Text>
            {loadingForwardUsers ? (
              <ActivityIndicator size="small" color={colors.pillBtnBg} style={{ marginVertical: 20 }} />
            ) : (
              <ScrollView style={{ maxHeight: 320 }}>
                {forwardUsers.map((u) => (
                  <Pressable
                    key={u.id}
                    style={styles.sheetOption}
                    onPress={() => void handleForwardToUser(u)}>
                    <Ionicons name="person-circle-outline" size={26} color={colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.sheetOptionText, { color: colors.text }]}>
                        {u.name || 'Saylo User'}
                      </Text>
                      <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                        {u.handle || '@user'}
                      </Text>
                    </View>
                    <Ionicons name="send-outline" size={16} color={colors.pillBtnBg} />
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        </Pressable>
      </Modal>

      {/* Fullscreen Image Viewer Modal */}
      <Modal
        visible={Boolean(viewingImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewingImageUrl(null)}>
        <View style={styles.imageModalBackdrop}>
          <Pressable
            style={[styles.imageModalClose, { top: Math.max(insets.top + 14, 24) }]}
            onPress={() => setViewingImageUrl(null)}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>
          {viewingImageUrl && (
            <Image
              source={{ uri: viewingImageUrl }}
              style={styles.fullscreenImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  keyboardContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  contactHeaderPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 12,
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  avatarBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  avatarImg: {
    width: 42,
    height: 42,
    borderRadius: 21,
    resizeMode: 'cover',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  nameContainer: {
    marginLeft: 10,
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  contactName: {
    ...Typography.chatName,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  onlineStatus: {
    ...Typography.timestamp,
    fontSize: 11.5,
    marginTop: 1,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  iconButtonPressed: {
    opacity: 0.7,
    transform: [{ scale: 0.92 }],
  },
  messageList: {
    flex: 1,
    width: '100%',
  },
  messageContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  dateBadgeWrapper: {
    alignItems: 'center',
    marginVertical: 8,
  },
  dateBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  dateBadgeText: {
    ...Typography.timestamp,
    fontSize: 11,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyAvatarBadge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    overflow: 'hidden',
  },
  emptyAvatarImg: {
    width: 68,
    height: 68,
    borderRadius: 34,
    resizeMode: 'cover',
  },
  emptyAvatarInitial: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyTitle: {
    ...Typography.largeHeading,
    fontSize: 18,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    width: '100%',
    marginVertical: 3,
  },
  messageRowThem: {
    justifyContent: 'flex-start',
    alignSelf: 'flex-start',
    paddingRight: 40,
  },
  messageRowMe: {
    justifyContent: 'flex-end',
    alignSelf: 'flex-end',
    paddingLeft: 40,
  },
  miniAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
    marginBottom: 2,
    overflow: 'hidden',
  },
  miniAvatarImg: {
    width: 28,
    height: 28,
    borderRadius: 14,
    resizeMode: 'cover',
  },
  miniAvatarInitialText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
  },
  jumboBubble: {
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  jumboEmojiText: {
    fontSize: 40,
    lineHeight: 48,
  },
  bubbleThem: {
    borderBottomLeftRadius: 4,
    borderWidth: 1,
  },
  bubbleMe: {
    borderBottomRightRadius: 4,
  },
  failedBubble: {
    borderWidth: 1,
    borderColor: '#EF4444',
    opacity: 0.85,
  },
  searchMatchBubble: {
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  inChatSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  inChatSearchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 4,
  },
  mediaWrapper: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 6,
  },
  messageMediaImage: {
    width: 210,
    height: 210,
    borderRadius: 12,
    backgroundColor: 'rgba(148, 163, 184, 0.2)',
  },
  bubbleText: {
    ...Typography.message,
    fontSize: 14.5,
    lineHeight: 20,
  },
  bubbleTextMe: {
    color: '#FFFFFF',
  },
  bubbleTextThem: {},
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 3,
  },
  timeText: {
    ...Typography.timestamp,
    fontSize: 10.5,
  },
  timeTextMe: {
    color: 'rgba(255, 255, 255, 0.75)',
  },
  reactionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 4,
  },
  reactionsRowMe: {
    justifyContent: 'flex-end',
  },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    gap: 3,
  },
  reactionPillEmoji: {
    fontSize: 13,
  },
  reactionPillCount: {
    fontSize: 11,
    fontWeight: '600',
  },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
    gap: 10,
  },
  replyAccent: {
    width: 3,
    height: 30,
    borderRadius: 2,
    backgroundColor: '#6366F1',
  },
  replyLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6366F1',
  },
  replySnippet: {
    fontSize: 12.5,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  attachButton: {
    padding: 6,
    marginBottom: 2,
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  textInput: {
    ...Typography.message,
    flex: 1,
    minHeight: 42,
    maxHeight: 110,
    borderRadius: 21,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  sendButtonActive: {},
  sendButtonDisabled: {},
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  actionSheetCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  quickReactionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 8,
  },
  quickReactionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickReactionEmoji: {
    fontSize: 24,
  },
  sheetDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 6,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  sheetOptionText: {
    fontSize: 15,
    fontWeight: '600',
  },
  imageModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageModalClose: {
    position: 'absolute',
    right: 20,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenImage: {
    width: '94%',
    height: '80%',
  },
});
