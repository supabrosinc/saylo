import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Platform,
  ActivityIndicator,
  TextInput,
  Modal,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import * as ImagePicker from 'expo-image-picker';

import { NewActionSheet } from '@/components/new-action-sheet';
import { StoryViewerModal, StoryData } from '@/components/story-viewer-modal';
import { CreateStoryModal } from '@/components/create-story-modal';
import { SavedStoriesModal } from '@/components/saved-stories-modal';
import {
  getSavedStories,
  removeSavedStory,
  subscribeToSavedStories,
  SavedStory,
} from '@/services/saved-stories-service';
import { useAppTheme } from '@/context/theme-context';
import { useAuth } from '@/context/auth-context';
import { Typography } from '@/constants/theme';
import {
  fetchRegisteredProfiles,
  fetchCallHistory,
  getOrCreateDirectChat,
  createGroupChat,
  toggleFavoriteContact,
  subscribeToStories,
  subscribeToMessages,
  sendChatMessage,
  postStory,
  uploadMedia,
  isValidUuid,
  markChatMessagesAsRead,
  markMessagesAsReadForContact,
  markAllMessagesAsRead,
  FormattedChat,
  CallHistoryItem,
} from '@/services/supabase-service';
import { useCall } from '@/context/call-context';
import { showAlert } from '@/utils/clipboard';
import {
  getConversationsWithCache,
  getStoriesWithCache,
  getInMemoryChats,
  getInMemoryStories,
  loadCachedConversations,
  saveCachedConversations,
  subscribeToCachedChats,
  updateCachedConversationWithMessage,
  markCachedChatAsRead,
} from '@/services/chat-cache-service';
import { ProfileRow } from '@/types/database.types';


const AVATARS = {
  saad: require('@/assets/images/avatars/saad.png'),
  caroline: require('@/assets/images/avatars/caroline.png'),
  steve: require('@/assets/images/avatars/steve.png'),
  gregory: require('@/assets/images/avatars/gregory.png'),
  rosalie: require('@/assets/images/avatars/rosalie.png'),
  julie: require('@/assets/images/avatars/julie.png'),
  rafael: require('@/assets/images/avatars/rafael.png'),
  katherine: require('@/assets/images/avatars/katherine.png'),
  terrence: require('@/assets/images/avatars/terrence.png'),
  alyssa: require('@/assets/images/avatars/alyssa.png'),
  andrew: require('@/assets/images/avatars/andrew.png'),
  dixie: require('@/assets/images/avatars/dixie.png'),
};

export interface StoryItem {
  id: string;
  userId?: string;
  name: string;
  avatar?: any;
  avatarUrl?: string;
  avatarInitial?: string;
  bgColor: string;
  quote?: string;
  mediaUri?: string;
  mediaType?: 'image' | 'video' | 'gradient';
  gradientColors?: [string, string];
  isUserStory?: boolean;
  createdAt?: string;
}

interface ChatItemData {
  id: string;
  chatId?: string;
  name: string;
  handle?: string;
  avatar: any;
  avatarUrl?: string;
  bgColor: string;
  lastMessage: string;
  time: string;
  unreadCount?: number;
  hasCheckmarks?: boolean;
  isLastMessageRead?: boolean;
  hasStory?: boolean;
  storyItem?: StoryItem;
  isFavorite?: boolean;
  isGroup?: boolean;
}

export default function ChatsScreen() {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const { user, profile } = useAuth();
  const { startVoiceCall, startVideoCall } = useCall();
  const currentUserId = user?.id || profile?.id;

  const [chats, setChats] = useState<ChatItemData[]>(() => {
    const cached = getInMemoryChats(currentUserId);
    if (cached && cached.length > 0) {
      return cached.map((c) => ({
        id: c.id,
        chatId: c.chatId,
        name: c.name,
        handle: c.handle,
        avatar: c.avatarUrl
          ? { uri: c.avatarUrl }
          : Object.entries(AVATARS).find(([k]) => c.name.toLowerCase().includes(k))?.[1] || AVATARS.rafael,
        avatarUrl: c.avatarUrl || undefined,
        bgColor: c.bgColor || '#EDE9FE',
        lastMessage: c.lastMessage,
        time: c.time,
        unreadCount: c.unreadCount,
        hasCheckmarks: c.hasCheckmarks,
        isLastMessageRead: c.isLastMessageRead,
        hasStory: false,
        isFavorite: c.isFavorite,
        isGroup: c.isGroup,
      }));
    }
    return [];
  });
  const [loadingChats, setLoadingChats] = useState(() => !getInMemoryChats(currentUserId));
  const [storiesList, setStoriesList] = useState<StoryItem[]>(() => {
    const cached = getInMemoryStories();
    return cached || [];
  });
  const [pickedMedia, setPickedMedia] = useState<{ uri: string; type: 'image' | 'video' | 'gradient' } | null>(null);
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [actionSheetVisible, setActionSheetVisible] = useState(false);
  const [selectedStoryIndex, setSelectedStoryIndex] = useState(0);
  const [storyViewerVisible, setStoryViewerVisible] = useState(false);
  const [savedModalVisible, setSavedModalVisible] = useState(false);
  const [savedStoriesList, setSavedStoriesList] = useState<SavedStory[]>([]);
  const [viewingSavedStory, setViewingSavedStory] = useState<StoryData | null>(null);
  const [activeTab, setActiveTab] = useState<'chats' | 'profile'>('chats');

  // Load Saved Stories
  useEffect(() => {
    let isMounted = true;
    getSavedStories().then((list) => {
      if (isMounted) setSavedStoriesList(list);
    });

    const unsubscribe = subscribeToSavedStories((updated) => {
      if (isMounted) setSavedStoriesList(updated);
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // New Chat Modal state
  const [newChatModalVisible, setNewChatModalVisible] = useState(false);
  const [usersList, setUsersList] = useState<ProfileRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [startingChatUserId, setStartingChatUserId] = useState<string | null>(null);

  // Chat list search, Community/Group modal, Call History & Long-press menu
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [communityModalVisible, setCommunityModalVisible] = useState(false);
  const [communityName, setCommunityName] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [isCreatingCommunity, setIsCreatingCommunity] = useState(false);
  const [callHistoryModalVisible, setCallHistoryModalVisible] = useState(false);
  const [callHistory, setCallHistory] = useState<CallHistoryItem[]>([]);
  const [loadingCallHistory, setLoadingCallHistory] = useState(false);
  const [longPressedChat, setLongPressedChat] = useState<ChatItemData | null>(null);

  const initialLoadedRef = useRef(false);
  const recentlyReadChatIdsRef = useRef<Set<string>>(new Set());
  const processedRealtimeMessageIdsRef = useRef<Set<string>>(new Set());

  // Helper to map FormattedChat[] to ChatItemData[]
  const mapConversationsToState = useCallback(
    (realConversations: FormattedChat[], storyMap: Map<string, StoryItem>): ChatItemData[] => {
      return realConversations.map((c) => {
        const avatarMatch =
          Object.entries(AVATARS).find(([k]) =>
            c.name.toLowerCase().includes(k)
          )?.[1] || AVATARS.rafael;

        const hasUserStory = storyMap.has(c.id);
        const userStory = storyMap.get(c.id);

        const isRecentlyOpened =
          recentlyReadChatIdsRef.current.has(c.id) ||
          Boolean(c.chatId && recentlyReadChatIdsRef.current.has(c.chatId));

        // If the DB already reflects 0 unread messages, clear from recentlyRead cache
        if (!c.unreadCount) {
          recentlyReadChatIdsRef.current.delete(c.id);
          if (c.chatId) recentlyReadChatIdsRef.current.delete(c.chatId);
        }

        const effectiveUnread = isRecentlyOpened ? undefined : c.unreadCount;

        return {
          id: c.id,
          chatId: c.chatId,
          name: c.name,
          handle: c.handle,
          avatar: c.avatarUrl ? { uri: c.avatarUrl } : avatarMatch,
          avatarUrl: c.avatarUrl || undefined,
          bgColor: c.bgColor || '#EDE9FE',
          lastMessage: c.lastMessage,
          time: c.time,
          unreadCount: effectiveUnread,
          hasCheckmarks: c.hasCheckmarks,
          isLastMessageRead: c.isLastMessageRead,
          hasStory: hasUserStory,
          storyItem: userStory,
          isFavorite: c.isFavorite,
          isGroup: c.isGroup,
        };
      });
    },
    []
  );

  // Initial load from storage cache if in-memory was empty
  useEffect(() => {
    if (currentUserId) {
      loadCachedConversations(currentUserId).then((cached) => {
        if (cached && cached.length > 0 && chats.length === 0) {
          const mapped = mapConversationsToState(cached, new Map());
          setChats(mapped);
          setLoadingChats(false);
        }
      });
    }
  }, [currentUserId, chats.length, mapConversationsToState]);

  // Load real conversations and stories using cache layer
  const loadRealData = useCallback(async (isSilent = false) => {
    try {
      const cachedChats = getInMemoryChats(currentUserId);
      if (!isSilent && !initialLoadedRef.current && !cachedChats) {
        setLoadingChats(true);
      }

      const [chatsResult, storiesResult] = await Promise.all([
        currentUserId
          ? getConversationsWithCache(currentUserId, { force: !initialLoadedRef.current && !cachedChats })
          : Promise.resolve({ chats: [], isFresh: true }),
        getStoriesWithCache(),
      ]);

      const realStories = storiesResult.stories;
      const realConversations = chatsResult.chats;
      const colorsList = ['#EDE9FE', '#DCFCE7', '#FFEDD5', '#FEF3C7', '#FCE7F3'];

      let mappedStories: StoryItem[] = [];
      const storyUserMap = new Map<string, StoryItem>();

      if (realStories && realStories.length > 0) {
        mappedStories = realStories.map((s: any, idx: number) => {
          const isCurrentUser = s.user_id === currentUserId;
          const userName = isCurrentUser ? 'Your Story' : (s.user?.name || 'Saylo Friend');
          const avatarUrl = isCurrentUser
            ? (profile?.avatar_url || s.user?.avatar_url || undefined)
            : (s.user?.avatar_url || undefined);
          const avatarMatch =
            Object.entries(AVATARS).find(([k]) =>
              userName.toLowerCase().includes(k)
            )?.[1] || null;

          const item: StoryItem = {
            id: s.id,
            userId: s.user_id,
            name: userName,
            avatar: avatarMatch,
            avatarUrl,
            avatarInitial: (userName ? userName.charAt(0) : 'S').toUpperCase(),
            bgColor: colorsList[idx % colorsList.length],
            quote: s.caption || undefined,
            mediaUri: s.media_url,
            mediaType: s.media_type || 'image',
            isUserStory: isCurrentUser,
            createdAt: 'Today',
          };

          if (s.user_id && !storyUserMap.has(s.user_id)) {
            storyUserMap.set(s.user_id, item);
          }

          return item;
        });

        // Put current user's story first
        mappedStories.sort((a, b) => {
          if (a.isUserStory && !b.isUserStory) return -1;
          if (!a.isUserStory && b.isUserStory) return 1;
          return 0;
        });
      }

      setStoriesList(mappedStories);

      if (currentUserId && realConversations.length > 0) {
        const mapped = mapConversationsToState(realConversations, storyUserMap);
        setChats(mapped);
      } else if (currentUserId && realConversations.length === 0) {
        setChats([]);
      }
      initialLoadedRef.current = true;
    } catch (err) {
      console.warn('Error loading real Supabase data in chats.tsx:', err);
    } finally {
      setLoadingChats(false);
    }
  }, [currentUserId, profile?.avatar_url, mapConversationsToState]);

  // Realtime subscriptions & cache listeners: automatically updates seamlessly without UI flickering
  useEffect(() => {
    const unsubscribeChatCache = subscribeToCachedChats((userId, updatedChats) => {
      if (userId === currentUserId && updatedChats) {
        const storyMap = new Map<string, StoryItem>();
        storiesList.forEach((s) => {
          if (s.userId) storyMap.set(s.userId, s);
        });
        setChats(mapConversationsToState(updatedChats, storyMap));
        setLoadingChats(false);
      }
    });

    const storySub = subscribeToStories(() => {
      loadRealData(true);
    });

    const messageSub = subscribeToMessages((payload) => {
      if (currentUserId && payload?.new) {
        const m = payload.new;
        if (m.id && processedRealtimeMessageIdsRef.current.has(m.id)) return;
        if (m.id) {
          processedRealtimeMessageIdsRef.current.add(m.id);
          // Keep this bounded during long-lived sessions.
          if (processedRealtimeMessageIdsRef.current.size > 500) {
            const oldest = processedRealtimeMessageIdsRef.current.values().next().value;
            if (oldest) processedRealtimeMessageIdsRef.current.delete(oldest);
          }
        }
        updateCachedConversationWithMessage(currentUserId, {
          id: m.id,
          chatId: m.chat_id,
          senderId: m.sender_id,
          content: m.content,
          createdAt: m.created_at,
          isRead: m.is_read,
        });
      } else {
        loadRealData(true);
      }
    });

    return () => {
      unsubscribeChatCache();
      storySub.unsubscribe();
      messageSub.unsubscribe();
    };
  }, [currentUserId, loadRealData, mapConversationsToState, storiesList]);

  // Fetch conversations and stories when screen is focused or mounted without reloading UI
  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      (async () => {
        if (isMounted) {
          await loadRealData(true);
        }
      })();
      return () => {
        isMounted = false;
      };
    }, [loadRealData])
  );


  const handleOpenNewChatModal = async () => {
    setActionSheetVisible(false);
    setNewChatModalVisible(true);
    setLoadingUsers(true);
    try {
      const profiles = await fetchRegisteredProfiles(currentUserId);
      setUsersList(profiles);
    } catch (err) {
      console.warn('Error fetching registered profiles:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleStartChatWithUser = async (targetUser: ProfileRow) => {
    if (!currentUserId) {
      showAlert('Sign In Required', 'Please log in first to start a conversation.');
      return;
    }
    setStartingChatUserId(targetUser.id);
    try {
      const directChatId = await getOrCreateDirectChat(currentUserId, targetUser.id);
      if (directChatId) {
        recentlyReadChatIdsRef.current.add(targetUser.id);
        recentlyReadChatIdsRef.current.add(directChatId);
        markChatMessagesAsRead(directChatId, currentUserId);
      }
      setNewChatModalVisible(false);
      router.push({
        pathname: '/chat-room',
        params: {
          id: targetUser.id,
          chatId: directChatId || undefined,
          name: targetUser.name,
          avatarUrl: targetUser.avatar_url || undefined,
          handle: targetUser.handle,
        },
      });
      setTimeout(() => {
        loadRealData();
      }, 500);
    } catch (err) {
      console.warn('Error starting chat with user:', err);
      showAlert('Error', 'Could not start conversation. Please try again.');
    } finally {
      setStartingChatUserId(null);
    }
  };

  const handleOpenCommunityModal = async () => {
    setActionSheetVisible(false);
    setCommunityName('');
    setSelectedMemberIds([]);
    setCommunityModalVisible(true);
    setLoadingUsers(true);
    try {
      const profiles = await fetchRegisteredProfiles(currentUserId);
      setUsersList(profiles);
    } catch (err) {
      console.warn('Error fetching profiles for community:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleToggleCommunityMember = (userId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleCreateCommunity = async () => {
    if (!currentUserId) {
      showAlert('Sign In Required', 'Please log in to create a community.');
      return;
    }
    const name = communityName.trim();
    if (!name) {
      showAlert('Name Required', 'Enter a name for your community or group.');
      return;
    }
    if (selectedMemberIds.length === 0) {
      showAlert('Select Members', 'Choose at least one member to add.');
      return;
    }

    setIsCreatingCommunity(true);
    try {
      const groupId = await createGroupChat(currentUserId, selectedMemberIds, name);
      if (groupId) {
        setCommunityModalVisible(false);
        setCommunityName('');
        setSelectedMemberIds([]);
        router.push({
          pathname: '/chat-room',
          params: {
            id: groupId,
            chatId: groupId,
            name,
            isGroup: 'true',
          },
        });
        setTimeout(() => loadRealData(true), 400);
      } else {
        showAlert('Error', 'Could not create community. Please try again.');
      }
    } catch (err) {
      console.warn('Error creating community:', err);
      showAlert('Error', 'Could not create community.');
    } finally {
      setIsCreatingCommunity(false);
    }
  };

  const handleOpenCallHistory = async () => {
    setCallHistoryModalVisible(true);
    if (!currentUserId) return;
    setLoadingCallHistory(true);
    try {
      const list = await fetchCallHistory(currentUserId);
      setCallHistory(list);
    } finally {
      setLoadingCallHistory(false);
    }
  };

  const handleToggleFavoriteChat = async (chat: ChatItemData) => {
    setLongPressedChat(null);
    if (!currentUserId) return;
    const nextFav = !chat.isFavorite;
    setChats((prev) =>
      prev.map((c) => (c.id === chat.id ? { ...c, isFavorite: nextFav } : c))
    );
    await toggleFavoriteContact(currentUserId, chat.id, nextFav);
    loadRealData(true);
  };

  const filteredChats = chats.filter((c) => {
    const q = chatSearchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.handle && c.handle.toLowerCase().includes(q)) ||
      (c.lastMessage && c.lastMessage.toLowerCase().includes(q))
    );
  });

  const filteredUsers = usersList.filter((u) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (u.name && u.name.toLowerCase().includes(q)) ||
      (u.handle && u.handle.toLowerCase().includes(q))
    );
  });

  const totalUnread = chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const formattedUnread = totalUnread < 10 ? `0${totalUnread}` : `${totalUnread}`;

  const handleOpenChat = (item: ChatItemData) => {
    // Record opened chat in cache so unread badge doesn't flicker before DB commit
    recentlyReadChatIdsRef.current.add(item.id);
    if (item.chatId) {
      recentlyReadChatIdsRef.current.add(item.chatId);
    }

    // Clear unread count optimistically in local state & cache
    setChats((prev) =>
      prev.map((c) => (c.id === item.id ? { ...c, unreadCount: undefined } : c))
    );
    if (currentUserId) {
      markCachedChatAsRead(currentUserId, item.chatId || item.id);
    }

    // Persist read status in Supabase database
    if (currentUserId) {
      markMessagesAsReadForContact(item.id, currentUserId, item.chatId);
    }

    router.push({
      pathname: '/chat-room',
      params: {
        id: item.id,
        chatId: item.chatId,
        name: item.name,
        handle: item.handle,
        avatarUrl: item.avatarUrl,
      },
    });
  };


  const handleStoryPress = (story: StoryItem) => {
    const idx = storiesList.findIndex((s) => s.id === story.id);
    setSelectedStoryIndex(idx >= 0 ? idx : 0);
    setStoryViewerVisible(true);
  };

  const handleAddStory = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: false,
        quality: 0.9,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setPickedMedia({
          uri: asset.uri,
          type: asset.type === 'video' ? 'video' : 'image',
        });
        setCreateModalVisible(true);
      } else {
        // Fallback to text/gradient story if canceled
        setPickedMedia({
          uri: '',
          type: 'gradient',
        });
        setCreateModalVisible(true);
      }
    } catch (err) {
      console.warn('Image picker error, opening text story:', err);
      setPickedMedia({
        uri: '',
        type: 'gradient',
      });
      setCreateModalVisible(true);
    }
  };

  const handlePublishStory = async (caption: string, gradientColors?: [string, string]) => {
    const isGradient = !pickedMedia?.uri;
    const initialChar = (profile?.name ? profile.name.charAt(0) : 'Y').toUpperCase();
    const newStory: StoryItem = {
      id: 'my-story-' + Date.now(),
      userId: currentUserId || undefined,
      name: 'Your Story',
      avatar: profile?.avatar_url ? { uri: profile.avatar_url } : null,
      avatarUrl: profile?.avatar_url || undefined,
      avatarInitial: initialChar,
      bgColor: isGradient && gradientColors ? gradientColors[0] : '#0F172A',
      mediaUri: pickedMedia?.uri || undefined,
      mediaType: isGradient ? 'gradient' : pickedMedia?.type || 'image',
      gradientColors: gradientColors,
      quote: caption || undefined,
      isUserStory: true,
      createdAt: 'Just now',
    };

    setStoriesList((prev) => [newStory, ...prev.filter((s) => !s.isUserStory)]);
    if (currentUserId) {
      setChats((prev) =>
        prev.map((c) =>
          c.id === currentUserId
            ? { ...c, hasStory: true, storyItem: newStory }
            : c
        )
      );
    }
    setCreateModalVisible(false);

    // Save story to Supabase
    if (currentUserId && isValidUuid(currentUserId)) {
      let publicUrl: string | null = null;
      if (pickedMedia?.uri) {
        publicUrl = await uploadMedia(
          'stories',
          pickedMedia.uri,
          `story_${Date.now()}.jpg`
        );
      }
      await postStory({
        userId: currentUserId,
        mediaUrl: publicUrl || '',
        mediaType: isGradient ? 'gradient' : pickedMedia?.type || 'image',
        caption: caption || undefined,
      });
      loadRealData();
    }

    setPickedMedia(null);
  };

  const handleSelectActionOption = (option: 'new_chat' | 'new_contact' | 'new_community') => {
    if (option === 'new_chat' || option === 'new_contact') {
      handleOpenNewChatModal();
    } else if (option === 'new_community') {
      void handleOpenCommunityModal();
    }
  };

  const handleMoreOptions = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.confirm) {
      const confirmed = window.confirm('Mark all messages as read?');
      if (confirmed && currentUserId) {
        setChats((prev) => prev.map((c) => ({ ...c, unreadCount: undefined })));
        const inMemory = getInMemoryChats(currentUserId) || [];
        saveCachedConversations(
          currentUserId,
          inMemory.map((c) => ({ ...c, unreadCount: undefined }))
        );
        markAllMessagesAsRead(currentUserId).then(() => loadRealData(true));
      }
      return;
    }
    Alert.alert('Chat Options', 'Manage conversations', [
      {
        text: 'Mark all as read',
        onPress: async () => {
          if (currentUserId) {
            setChats((prev) => prev.map((c) => ({ ...c, unreadCount: undefined })));
            const inMemory = getInMemoryChats(currentUserId) || [];
            saveCachedConversations(
              currentUserId,
              inMemory.map((c) => ({ ...c, unreadCount: undefined }))
            );
            await markAllMessagesAsRead(currentUserId);
            loadRealData(true);
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };


  const handleProfilePress = () => {
    router.push('/profile');
  };

  const displayName = profile?.name || user?.user_metadata?.name || 'there';

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style={colors.statusBarStyle} />

      {/* Main Container */}
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top + 8, 18),
            paddingLeft: Math.max(insets.left + 20, 20),
            paddingRight: Math.max(insets.right + 20, 20),
          },
        ]}>
        {/* Top Header Row */}
        <View style={styles.header}>
          <View style={styles.headerTitles}>
            <Text style={[styles.greetingTitle, { color: colors.text }]}>Hi {displayName}</Text>
            <Text style={[styles.unreadSubtitle, { color: colors.textSecondary }]}>
              {formattedUnread} unread messages
            </Text>
          </View>

          {/* Profile Avatar with Red Badge */}
          <Pressable
            style={styles.profileAvatarButton}
            onPress={handleProfilePress}
            accessibilityLabel="View profile">
            <View
              style={[
                styles.profileAvatarContainer,
                {
                  backgroundColor: profile?.avatar_url
                    ? colors.card
                    : (isDark ? '#334155' : '#E2E8F0'),
                  borderColor: colors.cardBorder,
                },
              ]}>
              {profile?.avatar_url ? (
                <Image
                  source={{ uri: profile.avatar_url }}
                  style={styles.profileAvatarImg}
                />
              ) : (
                <Ionicons
                  name="person"
                  size={20}
                  color={isDark ? '#94A3B8' : '#64748B'}
                />
              )}
            </View>
            <View style={styles.redBadgeDot} />
          </Pressable>
        </View>

        {/* Stories Horizontal Scroll Section */}
        <View style={styles.storiesSection}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.storiesScrollContent}>
            {/* Add Story Button (dashed circle with plus) */}
            <Pressable
              style={styles.storyItem}
              onPress={handleAddStory}
              accessibilityLabel="Add Story">
              <View
                style={[
                  styles.addStoryCircle,
                  {
                    backgroundColor: colors.card,
                    borderColor: isDark ? '#334155' : '#CBD5E1',
                  },
                ]}>
                <Ionicons
                  name="add"
                  size={22}
                  color={isDark ? '#64748B' : '#94A3B8'}
                />
              </View>
              <Text style={[styles.storyName, { color: colors.textSecondary }]}>
                Add Story
              </Text>
            </Pressable>

            {/* Saved Stories Button */}
            <Pressable
              style={styles.storyItem}
              onPress={() => setSavedModalVisible(true)}
              accessibilityLabel="View Saved Stories">
              <View
                style={[
                  styles.savedStoryCircle,
                  {
                    backgroundColor: isDark ? '#1E293B' : '#FEF3C7',
                    borderColor: '#F59E0B',
                  },
                ]}>
                <Ionicons name="bookmark" size={20} color="#F59E0B" />
              </View>
              <Text style={[styles.storyName, { color: '#F59E0B', fontWeight: '700' }]}>
                Saved
              </Text>
            </Pressable>

            {/* Stories from Friends & User Uploads */}
            {storiesList.map((story) => (
              <Pressable
                key={story.id}
                style={styles.storyItem}
                onPress={() => handleStoryPress(story)}
                accessibilityLabel={`${story.name}'s story`}>
                <View
                  style={[
                    styles.storyAvatarCircle,
                    { backgroundColor: story.bgColor },
                    styles.storyActiveRing,
                    story.isUserStory && styles.userStoryActiveRing,
                  ]}>
                  {story.mediaUri && story.mediaType !== 'gradient' ? (
                    <Image
                      source={{ uri: story.mediaUri }}
                      style={styles.storyMediaCoverImg}
                    />
                  ) : story.avatarUrl ? (
                    <Image
                      source={{ uri: story.avatarUrl }}
                      style={styles.storyAvatarImg}
                    />
                  ) : (
                    <Ionicons
                      name="person"
                      size={24}
                      color={isDark ? '#94A3B8' : '#64748B'}
                    />
                  )}
                </View>
                <Text
                  style={[
                    styles.storyName,
                    { color: colors.textSecondary },
                    story.isUserStory && { fontWeight: '700', color: colors.text },
                  ]}
                  numberOfLines={1}>
                  {story.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Chats Section Header */}
        <View style={styles.chatsHeaderRow}>
          <Text style={[styles.chatsSectionTitle, { color: colors.text }]}>Chats</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable
              style={styles.moreButton}
              onPress={() => void handleOpenCallHistory()}
              accessibilityLabel="Call history">
              <Ionicons
                name="call-outline"
                size={19}
                color={colors.textSecondary}
              />
            </Pressable>
            <Pressable
              style={styles.moreButton}
              onPress={handleMoreOptions}
              accessibilityLabel="More chat options">
              <Ionicons
                name="ellipsis-horizontal"
                size={20}
                color={colors.textSecondary}
              />
            </Pressable>
          </View>
        </View>

        {/* Search Chats Bar */}
        {chats.length > 0 && (
          <View
            style={[
              styles.modalSearchBox,
              {
                marginHorizontal: 0,
                marginTop: 0,
                marginBottom: 10,
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
              },
            ]}>
            <Ionicons
              name="search"
              size={16}
              color={colors.textSecondary}
              style={{ marginRight: 8 }}
            />
            <TextInput
              style={[styles.modalSearchInput, { color: colors.text }]}
              placeholder="Search chats..."
              placeholderTextColor={colors.textSecondary}
              value={chatSearchQuery}
              onChangeText={setChatSearchQuery}
              autoCapitalize="none"
            />
            {chatSearchQuery.length > 0 && (
              <Pressable onPress={() => setChatSearchQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
              </Pressable>
            )}
          </View>
        )}

        {/* Chat List */}
        <ScrollView
          style={styles.chatListScroll}
          contentContainerStyle={[
            styles.chatListContent,
            { paddingBottom: Math.max(insets.bottom + 90, 100) },
          ]}
          showsVerticalScrollIndicator={false}>
          {loadingChats ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={colors.pillBtnBg} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Loading conversations...
              </Text>
            </View>
          ) : chats.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#F1F5F9' },
                ]}>
                <Ionicons
                  name="chatbubbles-outline"
                  size={36}
                  color={isDark ? '#94A3B8' : '#64748B'}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No conversations yet</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Start chatting with other users registered on Saylo.
              </Text>
              <Pressable
                style={({ pressed }) => [
                  styles.emptyStartChatBtn,
                  { backgroundColor: colors.pillBtnBg },
                  pressed && { opacity: 0.85 },
                ]}
                onPress={handleOpenNewChatModal}>
                <Ionicons
                  name="add"
                  size={18}
                  color={colors.pillBtnText}
                  style={{ marginRight: 6 }}
                />
                <Text style={[styles.emptyStartChatText, { color: colors.pillBtnText }]}>
                  Start a Chat
                </Text>
              </Pressable>
            </View>
          ) : (
            filteredChats.map((chat) => (
              <Pressable
                key={chat.id}
                style={({ pressed }) => [
                  styles.chatRow,
                  pressed && (isDark ? styles.chatRowPressedDark : styles.chatRowPressed),
                ]}
                onPress={() => handleOpenChat(chat)}
                onLongPress={() => setLongPressedChat(chat)}>
                {/* Avatar with Story Indicator */}
                <Pressable
                  onPress={(e) => {
                    if (chat.hasStory && chat.storyItem) {
                      e.stopPropagation();
                      handleStoryPress(chat.storyItem);
                    } else {
                      handleOpenChat(chat);
                    }
                  }}
                  accessibilityLabel={chat.hasStory ? `View ${chat.name}'s story` : `${chat.name}'s avatar`}>
                    <View
                      style={[
                        styles.chatAvatarCircle,
                        { backgroundColor: chat.avatarUrl ? chat.bgColor : (isDark ? '#334155' : '#E2E8F0') },
                        chat.hasStory && styles.chatAvatarWithStoryRing,
                      ]}>
                      {chat.hasStory && chat.storyItem?.mediaUri && chat.storyItem?.mediaType !== 'gradient' ? (
                        <Image source={{ uri: chat.storyItem.mediaUri }} style={styles.chatAvatarStoryImg} />
                      ) : chat.avatarUrl ? (
                        <Image source={{ uri: chat.avatarUrl }} style={styles.chatAvatarImg} />
                      ) : (
                        <Ionicons
                          name="person"
                          size={24}
                          color={isDark ? '#94A3B8' : '#64748B'}
                        />
                      )}
                      {chat.hasStory && <View style={styles.activeStoryBadgeDot} />}
                    </View>
                </Pressable>

                {/* Chat Info (Name + Last Message) */}
                <View style={styles.chatMainInfo}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={[styles.chatName, { color: colors.text }]} numberOfLines={1}>
                      {chat.name}
                    </Text>
                    {chat.isFavorite && (
                      <Ionicons name="star" size={12} color="#F59E0B" />
                    )}
                  </View>
                  <View style={styles.lastMessageRow}>
                    {chat.hasCheckmarks && (
                      <Ionicons
                        name={chat.isLastMessageRead ? 'checkmark-done' : 'checkmark'}
                        size={14}
                        color={
                          chat.isLastMessageRead
                            ? '#38BDF8'
                            : isDark
                            ? 'rgba(255, 255, 255, 0.4)'
                            : '#94A3B8'
                        }
                        style={styles.checkIcon}
                      />
                    )}
                    <Text
                      style={[
                        styles.lastMessageText,
                        { color: colors.textSecondary },
                        chat.hasCheckmarks &&
                          (isDark ? styles.lastMessageCheckmarkDark : styles.lastMessageCheckmarkText),
                      ]}
                      numberOfLines={1}>
                      {chat.lastMessage}
                    </Text>
                  </View>
                </View>

                {/* Time and Unread Badge */}
                <View style={styles.chatMeta}>
                  <Text style={[styles.timeText, { color: colors.textSecondary }]}>
                    {chat.time}
                  </Text>
                  {chat.unreadCount !== undefined && chat.unreadCount > 0 && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadBadgeText}>{chat.unreadCount}</Text>
                    </View>
                  )}
                </View>
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>

      {/* Floating Bottom Navigation Bar (Dock) */}
      <View
        style={[
          styles.bottomDockWrapper,
          { bottom: Math.max(insets.bottom + 12, 18) },
        ]}>
        <View
          style={[
            styles.bottomDock,
            {
              backgroundColor: colors.dockBg,
              borderColor: colors.dockBorder,
              borderWidth: isDark ? 1 : 0,
            },
          ]}>
          {/* Left Home/Chat Icon */}
          <Pressable
            style={styles.dockIconButton}
            onPress={() => setActiveTab('chats')}
            accessibilityLabel="Chats">
            <Ionicons
              name={activeTab === 'chats' ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'}
              size={23}
              color={activeTab === 'chats' ? colors.tabActive : colors.tabInactive}
            />
          </Pressable>

          {/* Center Pill Button */}
          <Pressable
            style={({ pressed }) => [
              styles.newPillButton,
              { backgroundColor: colors.pillBtnBg },
              pressed && styles.newPillButtonPressed,
            ]}
            onPress={() => setActionSheetVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="New Chat or Contact">
            <Text style={[styles.newPillText, { color: colors.pillBtnText }]}>+ New</Text>
          </Pressable>

          {/* Wallet Icon */}
          <Pressable
            style={styles.dockIconButton}
            onPress={() => router.push('/wallet')}
            accessibilityLabel="Wallet">
            <Ionicons
              name="wallet-outline"
              size={22}
              color={colors.tabInactive}
            />
          </Pressable>

          {/* Right Profile Icon */}
          <Pressable
            style={styles.dockIconButton}
            onPress={handleProfilePress}
            accessibilityLabel="Profile">
            <Ionicons
              name={activeTab === 'profile' ? 'person' : 'person-outline'}
              size={22}
              color={activeTab === 'profile' ? colors.tabActive : colors.tabInactive}
            />
          </Pressable>
        </View>
      </View>

      {/* The "+ New" Bottom Action Sheet Modal (Shown in right phone of user's image) */}
      <NewActionSheet
        visible={actionSheetVisible}
        onClose={() => setActionSheetVisible(false)}
        onSelectOption={handleSelectActionOption}
      />

      {/* Story Viewer Modal (with multi-story navigation & bookmarking) */}
      <StoryViewerModal
        visible={storyViewerVisible}
        stories={storiesList.map((s) => ({
          id: s.id,
          userId: s.userId,
          name: s.name,
          avatar: s.avatar,
          avatarUrl: s.avatarUrl,
          avatarInitial: s.avatarInitial,
          bgColor: s.bgColor,
          quote: s.quote,
          mediaUri: s.mediaUri,
          mediaType: s.mediaType,
          gradientColors: s.gradientColors,
          createdAt: s.createdAt,
        }))}
        initialIndex={selectedStoryIndex}
        onClose={() => setStoryViewerVisible(false)}
        onToggleSaveStory={async () => {
          const updated = await getSavedStories();
          setSavedStoriesList(updated);
        }}
        onSendReaction={async (story, emoji) => {
          if (currentUserId && story.userId && story.userId !== currentUserId) {
            await sendChatMessage({
              senderId: currentUserId,
              recipientId: story.userId,
              content: `Reacted ${emoji} to your story`,
            });
            loadRealData(true);
          }
        }}
        onSendReply={async (story, text) => {
          if (currentUserId && story.userId && story.userId !== currentUserId) {
            await sendChatMessage({
              senderId: currentUserId,
              recipientId: story.userId,
              content: text,
            });
            loadRealData(true);
          }
        }}
      />

      {/* Saved Stories Highlights Modal */}
      <SavedStoriesModal
        visible={savedModalVisible}
        savedStories={savedStoriesList}
        onClose={() => setSavedModalVisible(false)}
        onSelectStory={(story) => {
          setViewingSavedStory(story);
        }}
        onRemoveStory={async (storyId) => {
          const updated = await removeSavedStory(storyId);
          setSavedStoriesList(updated);
        }}
      />

      {/* Single Saved Story Viewer if opened from Saved Stories Modal */}
      {viewingSavedStory && (
        <StoryViewerModal
          visible={!!viewingSavedStory}
          story={viewingSavedStory}
          onClose={() => setViewingSavedStory(null)}
          onToggleSaveStory={async () => {
            const updated = await getSavedStories();
            setSavedStoriesList(updated);
          }}
          onSendReaction={async (story, emoji) => {
            if (currentUserId && story.userId && story.userId !== currentUserId) {
              await sendChatMessage({
                senderId: currentUserId,
                recipientId: story.userId,
                content: `Reacted ${emoji} to your story`,
              });
              loadRealData(true);
            }
          }}
          onSendReply={async (story, text) => {
            if (currentUserId && story.userId && story.userId !== currentUserId) {
              await sendChatMessage({
                senderId: currentUserId,
                recipientId: story.userId,
                content: text,
              });
              loadRealData(true);
            }
          }}
        />
      )}

      {/* Create / Upload Story Preview Modal */}
      {pickedMedia && (
        <CreateStoryModal
          visible={createModalVisible}
          mediaUri={pickedMedia.uri || null}
          mediaType={pickedMedia.type}
          onClose={() => {
            setCreateModalVisible(false);
            setPickedMedia(null);
          }}
          onPublish={handlePublishStory}
        />
      )}

      {/* New Chat Modal: Search & Select Registered User */}
      <Modal
        visible={newChatModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setNewChatModalVisible(false)}>
        <View style={[styles.newChatModalRoot, { backgroundColor: colors.background }]}>
          {/* Header */}
          <View
            style={[
              styles.newChatModalHeader,
              {
                borderBottomColor: colors.cardBorder,
                paddingTop: Math.max(insets.top + 8, 20),
              },
            ]}>
            <Text style={[styles.newChatModalTitle, { color: colors.text }]}>New Chat</Text>
            <Pressable
              onPress={() => setNewChatModalVisible(false)}
              style={[styles.modalCloseBtn, { backgroundColor: colors.circleBtnBg }]}
              accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          {/* Search Box */}
          <View
            style={[
              styles.modalSearchBox,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}>
            <Ionicons
              name="search"
              size={18}
              color={colors.textSecondary}
              style={{ marginRight: 8 }}
            />
            <TextInput
              style={[styles.modalSearchInput, { color: colors.text }]}
              placeholder="Search registered users..."
              placeholderTextColor={colors.textSecondary}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              clearButtonMode="while-editing"
            />
          </View>

          {/* User List */}
          {loadingUsers ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={colors.pillBtnBg} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Finding people...
              </Text>
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
              showsVerticalScrollIndicator={false}>
              {filteredUsers.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                    {searchQuery
                      ? 'No users found matching your search.'
                      : 'No other users registered yet. Invite friends to join!'}
                  </Text>
                </View>
              ) : (
                filteredUsers.map((u, idx) => {
                  const isStarting = startingChatUserId === u.id;
                  const colorsList = [
                    '#FEE2E2',
                    '#E0F2FE',
                    '#DCFCE7',
                    '#FFE4E6',
                    '#FEF3C7',
                    '#EDE9FE',
                  ];
                  const avatarBg = colorsList[idx % colorsList.length];
                  const userStory = storiesList.find((s) => s.userId === u.id);
                  const hasStory = !!userStory;

                  return (
                    <Pressable
                      key={u.id}
                      disabled={isStarting}
                      style={({ pressed }) => [
                        styles.userItemRow,
                        { borderBottomColor: colors.cardBorder },
                        pressed &&
                          (isDark ? styles.chatRowPressedDark : styles.chatRowPressed),
                      ]}
                      onPress={() => handleStartChatWithUser(u)}>
                      <Pressable
                        onPress={(e) => {
                          if (hasStory && userStory) {
                            e.stopPropagation();
                            setNewChatModalVisible(false);
                            handleStoryPress(userStory);
                          } else {
                            handleStartChatWithUser(u);
                          }
                        }}
                        accessibilityLabel={hasStory ? `View ${u.name}'s story` : `${u.name}'s avatar`}>
                        <View
                          style={[
                            styles.chatAvatarCircle,
                            { backgroundColor: avatarBg },
                            hasStory && styles.chatAvatarWithStoryRing,
                          ]}>
                          {hasStory && userStory?.mediaUri && userStory?.mediaType !== 'gradient' ? (
                            <Image
                              source={{ uri: userStory.mediaUri }}
                              style={styles.chatAvatarStoryImg}
                            />
                          ) : u.avatar_url ? (
                            <Image
                              source={{ uri: u.avatar_url }}
                              style={styles.chatAvatarImg}
                            />
                          ) : (
                            <Ionicons
                              name="person"
                              size={24}
                              color={isDark ? '#94A3B8' : '#64748B'}
                            />
                          )}
                          {hasStory && <View style={styles.activeStoryBadgeDot} />}
                        </View>
                      </Pressable>
                      <View style={{ flex: 1, marginLeft: 14 }}>
                        <Text style={[styles.chatName, { color: colors.text }]}>
                          {u.name || 'Anonymous'}
                        </Text>
                        <Text style={[styles.lastMessageText, { color: colors.textSecondary }]}>
                          {u.handle || u.status || 'Saylo User'}
                        </Text>
                      </View>
                      {isStarting ? (
                        <ActivityIndicator size="small" color={colors.pillBtnBg} />
                      ) : (
                        <Ionicons
                          name="chatbubble-ellipses-outline"
                          size={20}
                          color={colors.pillBtnBg}
                        />
                      )}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>
      </Modal>

      {/* Create Community / Group Chat Modal */}
      <Modal
        visible={communityModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCommunityModalVisible(false)}>
        <View style={[styles.newChatModalRoot, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.newChatModalHeader,
              {
                borderBottomColor: colors.cardBorder,
                paddingTop: Math.max(insets.top + 8, 20),
              },
            ]}>
            <Text style={[styles.newChatModalTitle, { color: colors.text }]}>New Community</Text>
            <Pressable
              onPress={() => setCommunityModalVisible(false)}
              style={[styles.modalCloseBtn, { backgroundColor: colors.circleBtnBg }]}
              accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          <View
            style={[
              styles.modalSearchBox,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}>
            <Ionicons name="people-outline" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={[styles.modalSearchInput, { color: colors.text }]}
              placeholder="Community or group name..."
              placeholderTextColor={colors.textSecondary}
              value={communityName}
              onChangeText={setCommunityName}
            />
          </View>

          <Text style={{ paddingHorizontal: 20, marginBottom: 8, fontSize: 12.5, color: colors.textSecondary }}>
            Select members ({selectedMemberIds.length} selected)
          </Text>

          {loadingUsers ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={colors.pillBtnBg} />
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 100 }}
              showsVerticalScrollIndicator={false}>
              {usersList.map((u) => {
                const selected = selectedMemberIds.includes(u.id);
                return (
                  <Pressable
                    key={u.id}
                    style={[styles.userItemRow, { borderBottomColor: colors.cardBorder }]}
                    onPress={() => handleToggleCommunityMember(u.id)}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.chatName, { color: colors.text }]}>{u.name || 'Saylo User'}</Text>
                      <Text style={[styles.lastMessageText, { color: colors.textSecondary }]}>
                        {u.handle || u.status || 'Saylo Member'}
                      </Text>
                    </View>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={selected ? '#6366F1' : colors.textSecondary}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          <View style={{ padding: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.cardBorder }}>
            <Pressable
              style={[
                styles.emptyStartChatBtn,
                {
                  width: '100%',
                  justifyContent: 'center',
                  backgroundColor: colors.pillBtnBg,
                  opacity: isCreatingCommunity ? 0.6 : 1,
                },
              ]}
              onPress={() => void handleCreateCommunity()}
              disabled={isCreatingCommunity}>
              {isCreatingCommunity ? (
                <ActivityIndicator size="small" color={colors.pillBtnText} />
              ) : (
                <Text style={[styles.emptyStartChatText, { color: colors.pillBtnText }]}>
                  Create Community
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Call History Modal (Telegram / ICQ style) */}
      <Modal
        visible={callHistoryModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCallHistoryModalVisible(false)}>
        <View style={[styles.newChatModalRoot, { backgroundColor: colors.background }]}>
          <View
            style={[
              styles.newChatModalHeader,
              {
                borderBottomColor: colors.cardBorder,
                paddingTop: Math.max(insets.top + 8, 20),
              },
            ]}>
            <Text style={[styles.newChatModalTitle, { color: colors.text }]}>Recent Calls</Text>
            <Pressable
              onPress={() => setCallHistoryModalVisible(false)}
              style={[styles.modalCloseBtn, { backgroundColor: colors.circleBtnBg }]}
              accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          {loadingCallHistory ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color={colors.pillBtnBg} />
            </View>
          ) : callHistory.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="call-outline" size={38} color={colors.textSecondary} style={{ marginBottom: 10 }} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No recent calls</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Your voice and video call history will appear here.
              </Text>
            </View>
          ) : (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
              {callHistory.map((item) => {
                const isMissed = item.status === 'missed' || item.status === 'declined';
                const mm = Math.floor(item.durationSeconds / 60);
                const ss = item.durationSeconds % 60;
                const dur =
                  item.durationSeconds > 0
                    ? `${mm}:${ss < 10 ? '0' : ''}${ss}`
                    : item.status;
                return (
                  <View
                    key={item.id}
                    style={[styles.userItemRow, { borderBottomColor: colors.cardBorder }]}>
                    <Ionicons
                      name={item.direction === 'outgoing' ? 'arrow-up-outline' : 'arrow-down-outline'}
                      size={18}
                      color={isMissed ? '#EF4444' : '#10B981'}
                      style={{ marginRight: 10 }}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.chatName, { color: isMissed ? '#EF4444' : colors.text }]}>
                        {item.peerName}
                      </Text>
                      <Text style={[styles.lastMessageText, { color: colors.textSecondary }]}>
                        {item.callType === 'video' ? 'Video' : 'Voice'} • {dur}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <Pressable
                        style={[styles.modalCloseBtn, { backgroundColor: colors.circleBtnBg }]}
                        onPress={() => {
                          setCallHistoryModalVisible(false);
                          void startVoiceCall({
                            id: item.peerId,
                            name: item.peerName,
                            handle: item.peerHandle,
                            avatarUrl: item.peerAvatarUrl,
                          });
                        }}>
                        <Ionicons name="call-outline" size={18} color={colors.text} />
                      </Pressable>
                      <Pressable
                        style={[styles.modalCloseBtn, { backgroundColor: colors.circleBtnBg }]}
                        onPress={() => {
                          setCallHistoryModalVisible(false);
                          void startVideoCall({
                            id: item.peerId,
                            name: item.peerName,
                            handle: item.peerHandle,
                            avatarUrl: item.peerAvatarUrl,
                          });
                        }}>
                        <Ionicons name="videocam-outline" size={18} color={colors.text} />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </Modal>

      {/* Long-Press Chat Options Modal */}
      <Modal
        visible={Boolean(longPressedChat)}
        transparent
        animationType="fade"
        onRequestClose={() => setLongPressedChat(null)}>
        <Pressable
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: 24,
          }}
          onPress={() => setLongPressedChat(null)}>
          {longPressedChat && (
            <View
              style={{
                width: '100%',
                maxWidth: 310,
                borderRadius: 20,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.cardBorder,
                padding: 14,
                gap: 6,
              }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 4 }}>
                {longPressedChat.name}
              </Text>

              <Pressable
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
                onPress={() => void handleToggleFavoriteChat(longPressedChat)}>
                <Ionicons
                  name={longPressedChat.isFavorite ? 'star' : 'star-outline'}
                  size={20}
                  color="#F59E0B"
                />
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>
                  {longPressedChat.isFavorite ? 'Unpin Favorite' : 'Pin to Top (Favorite)'}
                </Text>
              </Pressable>

              <Pressable
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
                onPress={() => {
                  const target = longPressedChat;
                  setLongPressedChat(null);
                  if (currentUserId) {
                    setChats((prev) =>
                      prev.map((c) => (c.id === target.id ? { ...c, unreadCount: undefined } : c))
                    );
                    void markMessagesAsReadForContact(target.id, currentUserId, target.chatId);
                  }
                }}>
                <Ionicons name="checkmark-done-outline" size={20} color="#38BDF8" />
                <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>
                  Mark as Read
                </Text>
              </Pressable>

              {!longPressedChat.isGroup && (
                <>
                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
                    onPress={() => {
                      const target = longPressedChat;
                      setLongPressedChat(null);
                      void startVoiceCall({
                        id: target.id,
                        name: target.name,
                        handle: target.handle,
                        avatarUrl: target.avatarUrl,
                      });
                    }}>
                    <Ionicons name="call-outline" size={20} color={colors.text} />
                    <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>
                      Voice Call
                    </Text>
                  </Pressable>

                  <Pressable
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}
                    onPress={() => {
                      const target = longPressedChat;
                      setLongPressedChat(null);
                      void startVideoCall({
                        id: target.id,
                        name: target.name,
                        handle: target.handle,
                        avatarUrl: target.avatarUrl,
                      });
                    }}>
                    <Ionicons name="videocam-outline" size={20} color={colors.text} />
                    <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>
                      Video Call
                    </Text>
                  </Pressable>
                </>
              )}
            </View>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    position: 'relative',
  },
  container: {
    flex: 1,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  headerTitles: {
    flex: 1,
  },
  greetingTitle: {
    ...Typography.largeHeading,
    fontSize: 22,
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 2,
  },
  unreadSubtitle: {
    ...Typography.timestamp,
    fontSize: 13,
    color: '#94A3B8',
  },
  profileAvatarButton: {
    position: 'relative',
    padding: 2,
  },
  profileAvatarContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  profileAvatarImg: {
    width: 38,
    height: 38,
    borderRadius: 19,
    resizeMode: 'cover',
  },
  redBadgeDot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  storiesSection: {
    marginTop: 18,
    marginBottom: 16,
  },
  storiesScrollContent: {
    paddingRight: 10,
    gap: 14,
    alignItems: 'center',
  },
  storyItem: {
    alignItems: 'center',
    width: 60,
  },
  addStoryCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.6,
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    backgroundColor: 'rgba(248, 250, 252, 0.6)',
  },
  savedStoryCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.8,
    borderColor: '#F59E0B',
    borderStyle: 'solid',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  storyAvatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    overflow: 'hidden',
  },
  storyAvatarInitial: {
    ...Typography.largeHeading,
    fontSize: 20,
    color: '#FFFFFF',
  },
  userStoryActiveRing: {
    borderWidth: 2.2,
    borderColor: '#38BDF8',
  },
  storyAvatarImg: {
    width: 50,
    height: 50,
    resizeMode: 'contain',
  },
  storyName: {
    ...Typography.timestamp,
    fontSize: 11.5,
    color: '#64748B',
    textAlign: 'center',
  },
  chatsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    marginTop: 6,
  },
  chatsSectionTitle: {
    ...Typography.largeHeading,
    fontSize: 21,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  moreButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  chatListScroll: {
    flex: 1,
    marginTop: 2,
  },
  chatListContent: {
    paddingTop: 4,
  },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 16,
  },
  chatRowPressed: {
    backgroundColor: 'rgba(0, 0, 0, 0.02)',
  },
  chatRowPressedDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  chatAvatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginRight: 14,
  },
  chatAvatarImg: {
    width: 48,
    height: 48,
    borderRadius: 24,
    resizeMode: 'cover',
  },
  chatMainInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  chatName: {
    ...Typography.chatName,
    fontSize: 16,
    color: '#0F172A',
    letterSpacing: -0.2,
    marginBottom: 3,
  },
  lastMessageRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkIcon: {
    marginRight: 4,
  },
  lastMessageText: {
    ...Typography.message,
    fontSize: 13,
    color: '#94A3B8',
    letterSpacing: -0.1,
  },
  lastMessageCheckmarkText: {
    color: '#64748B',
  },
  lastMessageCheckmarkDark: {
    color: '#CBD5E1',
  },
  chatMeta: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: 10,
  },
  timeText: {
    ...Typography.timestamp,
    fontSize: 12,
    color: '#94A3B8',
    marginBottom: 4,
  },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  unreadBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  bottomDockWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 30,
    pointerEvents: 'box-none',
  },
  bottomDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '88%',
    maxWidth: 320,
    height: 60,
    paddingHorizontal: 16,
    borderRadius: 30,
    backgroundColor: '#FFFFFF',
    ...Platform.select({
      web: {
        boxShadow: '0 8px 30px rgba(0, 0, 0, 0.12)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
        elevation: 8,
      },
    }),
  },
  dockIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  newPillButton: {
    paddingHorizontal: 22,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.25,
        shadowRadius: 6,
        elevation: 4,
      },
    }),
  },
  newPillButtonPressed: {
    backgroundColor: '#1E293B',
    transform: [{ scale: 0.96 }],
  },
  newPillText: {
    ...Typography.button,
    fontSize: 14.5,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    ...Typography.timestamp,
    marginTop: 10,
    fontSize: 13,
  },
  emptyContainer: {
    paddingVertical: 48,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    ...Typography.largeHeading,
    fontSize: 18,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...Typography.message,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 20,
    maxWidth: 280,
  },
  emptyStartChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    height: 40,
    borderRadius: 20,
  },
  emptyStartChatText: {
    ...Typography.button,
    fontSize: 14,
  },
  newChatModalRoot: {
    flex: 1,
  },
  newChatModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  newChatModalTitle: {
    ...Typography.largeHeading,
    fontSize: 18,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginVertical: 14,
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
  },
  modalSearchInput: {
    flex: 1,
    fontSize: 14,
    height: '100%',
  },
  userItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  storyActiveRing: {
    borderWidth: 2,
    borderColor: '#38BDF8',
    padding: 1.5,
  },
  storyMediaCoverImg: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
    resizeMode: 'cover',
  },
  chatAvatarWithStoryRing: {
    borderWidth: 2.2,
    borderColor: '#38BDF8',
    padding: 1.5,
  },
  chatAvatarStoryImg: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
    resizeMode: 'cover',
  },
  activeStoryBadgeDot: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#38BDF8',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  chatNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  storyPillBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.4)',
  },
  storyPillBadgeText: {
    ...Typography.timestamp,
    fontSize: 9,
    fontWeight: '800',
    color: '#0284C7',
    letterSpacing: 0.5,
  },
});

