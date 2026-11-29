import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  useWindowDimensions,
  Platform,
  TextInput,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';

import { isStorySaved, saveStory, removeSavedStory } from '@/services/saved-stories-service';
import { sendChatMessage } from '@/services/supabase-service';
import { useAuth } from '@/context/auth-context';
import { Typography } from '@/constants/theme';

export interface StoryData {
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
  createdAt?: string;
  isSaved?: boolean;
}

interface StoryViewerModalProps {
  visible: boolean;
  story?: StoryData | null;
  stories?: StoryData[];
  initialIndex?: number;
  onClose: () => void;
  onToggleSaveStory?: (story: StoryData, isSaved: boolean) => void;
  onSendReaction?: (story: StoryData, emoji: string) => Promise<void> | void;
  onSendReply?: (story: StoryData, text: string) => Promise<void> | void;
}

function StoryVideoPlayer({ uri, isPaused }: { uri: string; isPaused: boolean }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.play();
  });

  useEffect(() => {
    if (isPaused) {
      player.pause();
    } else {
      player.play();
    }
  }, [isPaused, player]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

export function StoryViewerModal({
  visible,
  story,
  stories,
  initialIndex = 0,
  onClose,
  onToggleSaveStory,
  onSendReaction,
  onSendReply,
}: StoryViewerModalProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { user, profile } = useAuth();
  const currentUserId = user?.id || profile?.id;

  // Consolidate story array
  const activeStoriesList: StoryData[] = stories && stories.length > 0
    ? stories
    : story
    ? [story]
    : [];

  const [prevInitialIndex, setPrevInitialIndex] = useState(initialIndex);
  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  if (prevInitialIndex !== initialIndex) {
    setPrevInitialIndex(initialIndex);
    setCurrentIndex(initialIndex >= 0 && initialIndex < activeStoriesList.length ? initialIndex : 0);
  }

  const [isPaused, setIsPaused] = useState(false);
  const [savedStatus, setSavedStatus] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const [progressAnim] = useState(() => new Animated.Value(0));
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const STORY_DURATION = 5000; // 5 seconds per story

  const currentStory = activeStoriesList[currentIndex];

  // Check if current story is saved
  useEffect(() => {
    if (!currentStory) return;
    let isMounted = true;
    isStorySaved(currentStory.id).then((saved) => {
      if (isMounted) setSavedStatus(saved);
    });
    return () => {
      isMounted = false;
    };
  }, [currentStory]);

  const handleNext = useCallback(() => {
    if (currentIndex < activeStoriesList.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      onClose();
    }
  }, [currentIndex, activeStoriesList.length, onClose]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
    } else {
      progressAnim.setValue(0);
      Animated.timing(progressAnim, {
        toValue: 1,
        duration: STORY_DURATION,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) handleNext();
      });
    }
  }, [currentIndex, handleNext, progressAnim, STORY_DURATION]);

  // Story Timer
  useEffect(() => {
    if (!visible || !currentStory) {
      progressAnim.setValue(0);
      return;
    }

    if (isPaused) {
      progressAnim.stopAnimation();
      return;
    }

    progressAnim.setValue(0);
    const anim = Animated.timing(progressAnim, {
      toValue: 1,
      duration: STORY_DURATION,
      useNativeDriver: false,
    });

    anim.start(({ finished }) => {
      if (finished) {
        handleNext();
      }
    });

    return () => {
      anim.stop();
    };
  }, [visible, currentIndex, currentStory, isPaused, handleNext, progressAnim, STORY_DURATION]);

  const showToast = (msg: string) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2400);
  };

  const handleToggleSave = async () => {
    if (!currentStory) return;
    if (savedStatus) {
      await removeSavedStory(currentStory.id);
      setSavedStatus(false);
      showToast('Removed from Saved Stories');
      onToggleSaveStory?.(currentStory, false);
    } else {
      await saveStory(currentStory);
      setSavedStatus(true);
      showToast('Saved to Highlights! ✨');
      onToggleSaveStory?.(currentStory, true);
    }
  };

  const handleScreenPress = (e: any) => {
    const clickX = e.nativeEvent.locationX;
    if (clickX < windowWidth * 0.35) {
      handlePrev();
    } else {
      handleNext();
    }
  };

  const handleSendReaction = async (emoji: string) => {
    if (!currentStory) return;
    if (currentStory.userId && currentUserId && currentStory.userId === currentUserId) {
      showToast('This is your story! ✨');
      return;
    }
    showToast(`Sent ${emoji} to ${currentStory.name}`);
    if (onSendReaction) {
      await onSendReaction(currentStory, emoji);
      return;
    }
    if (currentUserId && currentStory.userId) {
      await sendChatMessage({
        senderId: currentUserId,
        recipientId: currentStory.userId,
        content: `Reacted ${emoji} to your story`,
      });
    }
  };

  const handleSendReply = async () => {
    if (!replyText.trim() || !currentStory) return;
    const text = replyText.trim();
    setReplyText('');
    if (currentStory.userId && currentUserId && currentStory.userId === currentUserId) {
      showToast('This is your story! ✨');
      return;
    }
    showToast(`Message sent to ${currentStory.name}!`);
    if (onSendReply) {
      await onSendReply(currentStory, text);
      return;
    }
    if (currentUserId && currentStory.userId) {
      await sendChatMessage({
        senderId: currentUserId,
        recipientId: currentStory.userId,
        content: text,
      });
    }
  };

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  if (!visible || !currentStory) return null;

  const hasMedia = !!currentStory.mediaUri;
  const gradient = currentStory.gradientColors || ['#4F46E5', '#7C3AED'];
  const initialChar = (
    currentStory.avatarInitial ||
    (currentStory.name ? currentStory.name.charAt(0) : 'U')
  ).toUpperCase();

  return (
    <Modal
      transparent
      animationType="fade"
      visible={visible}
      onRequestClose={onClose}>
      <View style={styles.container}>
        {/* Full-bleed Background Media or Rich Gradient */}
        {hasMedia ? (
          <View style={StyleSheet.absoluteFill}>
            {currentStory.mediaType === 'video' ? (
              <StoryVideoPlayer uri={currentStory.mediaUri!} isPaused={isPaused} />
            ) : (
              <Image
                source={{ uri: currentStory.mediaUri }}
                style={StyleSheet.absoluteFill}
                resizeMode="cover"
              />
            )}
            <View style={styles.mediaDarkGradient} />
          </View>
        ) : (
          <LinearGradient
            colors={gradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        )}

        {/* Interactive Tap & Hold Layer */}
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleScreenPress}
          onPressIn={() => setIsPaused(true)}
          onPressOut={() => setIsPaused(false)}
        />

        {/* Top Controls Overlay */}
        <View
          style={[
            styles.topControls,
            { paddingTop: Math.max(insets.top + 10, 20) },
          ]}
          pointerEvents="box-none">
          {/* Segmented Progress Bars */}
          <View style={styles.segmentedProgressRow}>
            {activeStoriesList.map((_, i) => {
              const isPast = i < currentIndex;
              const isCurrent = i === currentIndex;
              return (
                <View key={i} style={styles.progressBarSegment}>
                  {isPast ? (
                    <View style={[styles.progressBarFill, { width: '100%' }]} />
                  ) : isCurrent ? (
                    <Animated.View style={[styles.progressBarFill, { width: progressWidth }]} />
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* Header Row: Author Info & Actions */}
          <View style={styles.headerRow}>
            <View style={styles.userInfo}>
              <View
                style={[
                  styles.userAvatarBox,
                  { backgroundColor: currentStory.avatarUrl ? 'transparent' : '#10B981' },
                ]}>
                {currentStory.avatarUrl ? (
                  <Image source={{ uri: currentStory.avatarUrl }} style={styles.userAvatarImg} />
                ) : currentStory.avatar ? (
                  <Image source={currentStory.avatar} style={styles.userAvatarImg} />
                ) : (
                  <Text style={styles.userAvatarInitial}>{initialChar}</Text>
                )}
              </View>
              <View>
                <Text style={styles.userName}>{currentStory.name}</Text>
                <Text style={styles.userTime}>
                  {currentStory.createdAt || 'Active now'}
                </Text>
              </View>
            </View>

            {/* Top Right Action Icons */}
            <View style={styles.topRightActions}>
              {/* Save / Bookmark Story Button */}
              <Pressable
                style={[
                  styles.controlIconBtn,
                  savedStatus && { backgroundColor: 'rgba(245, 158, 11, 0.25)', borderColor: '#F59E0B' },
                ]}
                onPress={handleToggleSave}
                accessibilityLabel={savedStatus ? 'Saved story' : 'Save story'}>
                <Ionicons
                  name={savedStatus ? 'bookmark' : 'bookmark-outline'}
                  size={20}
                  color={savedStatus ? '#F59E0B' : '#FFFFFF'}
                />
              </Pressable>

              {/* Close Button */}
              <Pressable
                style={styles.controlIconBtn}
                onPress={onClose}
                accessibilityLabel="Close story">
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Center Toast Message (e.g. "Saved to Highlights! ✨") */}
        {toastMessage && (
          <View style={styles.toastContainer} pointerEvents="none">
            <View style={styles.toastPill}>
              <Ionicons name="checkmark-circle" size={16} color="#10B981" style={{ marginRight: 6 }} />
              <Text style={styles.toastText}>{toastMessage}</Text>
            </View>
          </View>
        )}

        {/* Story Center / Text & Caption */}
        {!hasMedia ? (
          <View style={styles.textStoryCenter} pointerEvents="none">
            <View style={styles.textQuoteCard}>
              <Text style={styles.textQuoteSymbol}>“</Text>
              <Text style={styles.textQuoteText}>
                {currentStory.quote || 'Sharing moments on Saylo ✨'}
              </Text>
            </View>
          </View>
        ) : (
          currentStory.quote ? (
            <View style={styles.mediaCaptionContainer} pointerEvents="none">
              <View style={styles.mediaCaptionPill}>
                <Text style={styles.mediaCaptionText}>{currentStory.quote}</Text>
              </View>
            </View>
          ) : null
        )}

        {/* Bottom Reaction & Reply Bar */}
        <View
          style={[
            styles.bottomControls,
            { paddingBottom: Math.max(insets.bottom + 16, 24) },
          ]}>
          {/* Quick Reaction Emojis */}
          <View style={styles.reactionBar}>
            {['❤️', '🔥', '👏', '😂', '😍'].map((emoji) => (
              <Pressable
                key={emoji}
                style={styles.reactionEmojiBtn}
                onPress={() => handleSendReaction(emoji)}>
                <Text style={styles.reactionEmojiText}>{emoji}</Text>
              </Pressable>
            ))}
          </View>

          {/* Reply Input Box */}
          <View style={styles.replyRow}>
            <TextInput
              style={styles.replyTextInput}
              placeholder={`Send message to ${currentStory.name}...`}
              placeholderTextColor="rgba(255, 255, 255, 0.7)"
              value={replyText}
              onChangeText={setReplyText}
              onSubmitEditing={handleSendReply}
              returnKeyType="send"
            />
            {replyText.trim().length > 0 ? (
              <Pressable style={styles.replySendBtn} onPress={handleSendReply}>
                <Ionicons name="send" size={16} color="#0F172A" />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'space-between',
  },
  mediaDarkGradient: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.28)',
  },
  topControls: {
    paddingHorizontal: 14,
    zIndex: 20,
  },
  segmentedProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    width: '100%',
    marginBottom: 12,
  },
  progressBarSegment: {
    flex: 1,
    height: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  userAvatarBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  userAvatarImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  userAvatarInitial: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  userName: {
    ...Typography.chatName,
    fontSize: 15,
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  userTime: {
    ...Typography.timestamp,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.8)',
    marginTop: 1,
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  controlIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  toastContainer: {
    position: 'absolute',
    top: 100,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 30,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
      },
      android: {
        elevation: 6,
      },
      web: {
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.4)',
      },
    }),
  },
  toastText: {
    ...Typography.button,
    color: '#FFFFFF',
    fontSize: 13.5,
  },
  textStoryCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  textQuoteCard: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  textQuoteSymbol: {
    fontSize: 56,
    lineHeight: 56,
    color: 'rgba(255, 255, 255, 0.45)',
    marginBottom: -10,
  },
  textQuoteText: {
    ...Typography.largeHeading,
    fontSize: 24,
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 34,
    letterSpacing: -0.3,
  },
  mediaCaptionContainer: {
    paddingHorizontal: 20,
    alignItems: 'center',
    marginBottom: 16,
    zIndex: 10,
  },
  mediaCaptionPill: {
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    maxWidth: '90%',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  mediaCaptionText: {
    ...Typography.message,
    color: '#FFFFFF',
    fontSize: 14.5,
    textAlign: 'center',
    lineHeight: 20,
  },
  bottomControls: {
    paddingHorizontal: 16,
    zIndex: 20,
    gap: 12,
  },
  reactionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  reactionEmojiBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  reactionEmojiText: {
    fontSize: 20,
  },
  replyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  replyTextInput: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: 18,
    color: '#FFFFFF',
    fontSize: 14,
  },
  replySendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
});
