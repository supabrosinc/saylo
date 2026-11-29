import React from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/theme-context';
import { Typography } from '@/constants/theme';
import { SavedStory } from '@/services/saved-stories-service';
import { StoryData } from '@/components/story-viewer-modal';

interface SavedStoriesModalProps {
  visible: boolean;
  savedStories: SavedStory[];
  onClose: () => void;
  onSelectStory: (story: StoryData) => void;
  onRemoveStory: (storyId: string) => void;
}

export function SavedStoriesModal({
  visible,
  savedStories,
  onClose,
  onSelectStory,
  onRemoveStory,
}: SavedStoriesModalProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();

  if (!visible) return null;

  return (
    <Modal
      transparent={false}
      animationType="slide"
      visible={visible}
      onRequestClose={onClose}>
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Top Header */}
        <View
          style={[
            styles.header,
            {
              paddingTop: Math.max(insets.top + 8, 20),
              backgroundColor: colors.card,
              borderBottomColor: colors.cardBorder,
            },
          ]}>
          <Pressable
            style={[styles.closeBtn, { backgroundColor: colors.circleBtnBg }]}
            onPress={onClose}
            accessibilityLabel="Close saved stories">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Pressable>

          <View style={styles.headerTitleContainer}>
            <View style={styles.titleRow}>
              <Ionicons name="bookmark" size={18} color="#F59E0B" style={{ marginRight: 6 }} />
              <Text style={[styles.headerTitle, { color: colors.text }]}>Saved Stories</Text>
            </View>
            <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
              {savedStories.length} {savedStories.length === 1 ? 'story' : 'stories'} bookmarked
            </Text>
          </View>

          <View style={{ width: 38 }} />
        </View>

        {/* Saved Stories Content */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 24, 32) },
          ]}
          showsVerticalScrollIndicator={false}>
          {savedStories.length === 0 ? (
            <View style={styles.emptyContainer}>
              <View
                style={[
                  styles.emptyIconCircle,
                  { backgroundColor: isDark ? '#1E293B' : '#FEF3C7' },
                ]}>
                <Ionicons name="bookmark-outline" size={44} color="#F59E0B" />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No Saved Stories</Text>
              <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
                Tap the bookmark icon in the top right while viewing any story to save it here for later.
              </Text>
            </View>
          ) : (
            <View style={styles.gridContainer}>
              {savedStories.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.cardWrapper,
                    {
                      backgroundColor: colors.card,
                      borderColor: colors.cardBorder,
                    },
                  ]}>
                  <Pressable
                    style={styles.cardPressable}
                    onPress={() => {
                      onSelectStory({
                        id: item.storyId,
                        name: item.name,
                        avatar: item.avatarUrl ? { uri: item.avatarUrl } : null,
                        avatarUrl: item.avatarUrl,
                        avatarInitial: item.avatarInitial,
                        bgColor: item.bgColor,
                        quote: item.quote,
                        mediaUri: item.mediaUri,
                        mediaType: item.mediaType,
                        gradientColors: item.gradientColors,
                        createdAt: item.createdAt,
                        isSaved: true,
                      });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`View saved story by ${item.name}`}>
                    {/* Media Thumbnail */}
                    <View
                      style={[
                        styles.thumbnailBox,
                        { backgroundColor: item.bgColor || '#0F172A' },
                      ]}>
                      {item.mediaUri ? (
                        <Image
                          source={{ uri: item.mediaUri }}
                          style={styles.thumbnailImg}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.gradientPreview}>
                          <Text style={styles.previewInitial}>
                            {item.avatarInitial || item.name[0] || 'S'}
                          </Text>
                        </View>
                      )}
                      <View style={styles.thumbnailOverlay} />

                      {/* Author badge on thumbnail */}
                      <View style={styles.thumbnailAuthorBadge}>
                        <View
                          style={[
                            styles.miniAvatar,
                            { backgroundColor: item.avatarUrl ? 'transparent' : '#6366F1' },
                          ]}>
                          {item.avatarUrl ? (
                            <Image
                              source={{ uri: item.avatarUrl }}
                              style={styles.miniAvatarImg}
                            />
                          ) : (
                            <Text style={styles.miniAvatarText}>
                              {item.avatarInitial || item.name[0] || 'U'}
                            </Text>
                          )}
                        </View>
                        <Text style={styles.authorBadgeName} numberOfLines={1}>
                          {item.name}
                        </Text>
                      </View>

                      {/* Remove / Unsave Bookmark button */}
                      <Pressable
                        style={styles.removeBookmarkBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          onRemoveStory(item.storyId);
                        }}
                        accessibilityLabel="Remove from saved">
                        <Ionicons name="bookmark" size={16} color="#F59E0B" />
                      </Pressable>
                    </View>

                    {/* Card Footer Details */}
                    <View style={styles.cardFooter}>
                      <Text
                        style={[styles.cardCaption, { color: colors.text }]}
                        numberOfLines={2}>
                        {item.quote || 'Story Highlight'}
                      </Text>
                      <Text
                        style={[styles.cardTime, { color: colors.textSecondary }]}>
                        Saved {new Date(item.savedAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </Text>
                    </View>
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 10,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  headerTitleContainer: {
    alignItems: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerTitle: {
    ...Typography.largeHeading,
    fontSize: 17,
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    ...Typography.timestamp,
    fontSize: 12,
    marginTop: 2,
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    justifyContent: 'space-between',
  },
  cardWrapper: {
    width: '48%',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
      web: {
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)',
      },
    }),
  },
  cardPressable: {
    width: '100%',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  thumbnailBox: {
    width: '100%',
    height: 190,
    position: 'relative',
    overflow: 'hidden',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  thumbnailImg: {
    width: '100%',
    height: '100%',
  },
  gradientPreview: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewInitial: {
    fontSize: 42,
    fontWeight: '800',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  thumbnailOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
  },
  thumbnailAuthorBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingVertical: 3,
    paddingHorizontal: 6,
    borderRadius: 12,
    gap: 6,
  },
  miniAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  miniAvatarImg: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  miniAvatarText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  authorBadgeName: {
    ...Typography.chatName,
    fontSize: 11,
    color: '#FFFFFF',
    flex: 1,
  },
  removeBookmarkBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  cardFooter: {
    padding: 10,
  },
  cardCaption: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 17,
    marginBottom: 4,
  },
  cardTime: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
});
