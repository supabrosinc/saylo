import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Platform,
  Switch,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { useAppTheme } from '@/context/theme-context';
import { copyToClipboard, showAlert } from '@/utils/clipboard';
import { useAuth } from '@/context/auth-context';
import { useCall } from '@/context/call-context';
import { getContactById } from '@/constants/contacts';
import { supabase } from '@/lib/supabase';
import {
  isValidUuid,
  blockUser,
  unblockUser,
  checkIsUserBlocked,
  reportUser,
  fetchSharedMedia,
  uploadMedia,
  SharedMediaItem,
  toggleFavoriteContact,
  isContactFavorite,
  fetchGroupsInCommon,
  createGroupChat,
  CommonGroupItem,
} from '@/services/supabase-service';
import { ProfileRow } from '@/types/database.types';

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

const REPORT_REASONS = [
  { id: 'spam', label: 'Spam or scam', icon: 'alert-circle-outline' },
  { id: 'harassment', label: 'Harassment or hate speech', icon: 'chatbox-ellipses-outline' },
  { id: 'inappropriate', label: 'Inappropriate or offensive content', icon: 'eye-off-outline' },
  { id: 'impersonation', label: 'Impersonation or fake account', icon: 'person-remove-outline' },
  { id: 'other', label: 'Other violation', icon: 'ellipsis-horizontal-circle-outline' },
];

export default function FriendProfileScreen() {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const { user, profile: currentUserProfile, updateProfile } = useAuth();
  const { startVoiceCall, startVideoCall } = useCall();
  const currentUserId = user?.id || currentUserProfile?.id;

  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    handle?: string;
    avatarUrl?: string;
  }>();

  const targetUserId = params.id;
  const isUuid = Boolean(targetUserId && isValidUuid(targetUserId));
  const isSelf = Boolean(currentUserId && targetUserId && currentUserId === targetUserId);
  const fallbackContact = getContactById(targetUserId || '1');

  const [profileData, setProfileData] = useState<ProfileRow | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isStarred, setIsStarred] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [sharedMedia, setSharedMedia] = useState<SharedMediaItem[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(true);
  const [viewingMediaUrl, setViewingMediaUrl] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  // Groups in Common states
  const [commonGroups, setCommonGroups] = useState<CommonGroupItem[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [commonGroupsModalVisible, setCommonGroupsModalVisible] = useState(false);
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [showCreateGroupInput, setShowCreateGroupInput] = useState(false);

  // Report Modal states
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [selectedReason, setSelectedReason] = useState('Spam or scam');
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // 1. Fetch real profile, block status, favorite status, common groups, and shared media
  useEffect(() => {
    let isMounted = true;

    if (targetUserId && isValidUuid(targetUserId)) {
      supabase
        .from('profiles')
        .select('*')
        .eq('id', targetUserId)
        .maybeSingle()
        .then(({ data }) => {
          if (isMounted && data) {
            setProfileData(data);
          }
        });

      if (currentUserId && isValidUuid(currentUserId)) {
        checkIsUserBlocked(currentUserId, targetUserId).then((blocked) => {
          if (isMounted) setIsBlocked(blocked);
        });

        // Load favorite status
        isContactFavorite(currentUserId, targetUserId).then((fav) => {
          if (isMounted) setIsStarred(fav);
        });

        // Load persisted mute status
        AsyncStorage.getItem('@saylo_muted_contacts_v1')
          .then((raw) => {
            if (raw && isMounted) {
              const mutedIds: string[] = JSON.parse(raw);
              if (Array.isArray(mutedIds)) {
                setIsMuted(mutedIds.includes(targetUserId));
              }
            }
          })
          .catch(() => {});

        // Load groups in common
        fetchGroupsInCommon(currentUserId, targetUserId)
          .then((groups) => {
            if (isMounted) setCommonGroups(groups);
          })
          .finally(() => {
            if (isMounted) setLoadingGroups(false);
          });

        fetchSharedMedia(currentUserId, targetUserId)
          .then((media) => {
            if (isMounted) setSharedMedia(media);
          })
          .finally(() => {
            if (isMounted) setLoadingMedia(false);
          });
      }
    }

    return () => {
      isMounted = false;
    };
  }, [targetUserId, currentUserId]);

  const displayName = profileData?.name || params.name || (isUuid ? 'Saylo User' : fallbackContact.name);
  const rawHandle = profileData?.handle || params.handle || (isUuid ? '' : fallbackContact.handle);
  const displayHandle = rawHandle ? (rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`) : '@user';
  const displayAvatarUrl =
    profileData?.avatar_url || (params.avatarUrl && params.avatarUrl.length > 0 ? params.avatarUrl : null);
  const displayStatus = profileData?.status || (isUuid ? 'Available' : fallbackContact.status);
  const displayBio = profileData?.bio || (isUuid ? 'Hey there! I am using Saylo.' : fallbackContact.bio);
  const displayPhone = profileData?.phone || (isUuid ? 'Not provided' : fallbackContact.phone);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.push({
        pathname: '/chat-room',
        params: { id: targetUserId || fallbackContact.id },
      });
    }
  };

  const handleMessage = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.push({
        pathname: '/chat-room',
        params: {
          id: targetUserId || fallbackContact.id,
          name: displayName,
          handle: displayHandle,
          avatarUrl: displayAvatarUrl || '',
        },
      });
    }
  };

  const handleCall = (type: 'audio' | 'video') => {
    if (!targetUserId) {
      Alert.alert('Cannot Call', 'User details not available for calling.');
      return;
    }

    const participant = {
      id: targetUserId,
      name: displayName,
      handle: displayHandle,
      avatarUrl: displayAvatarUrl || undefined,
    };

    if (type === 'audio') {
      startVoiceCall(participant);
    } else {
      startVideoCall(participant);
    }
  };

  // Option to add/change photo for DP (only allowed for own profile)
  const handlePickAvatar = async () => {
    if (!isSelf) {
      return;
    }
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission Denied', 'Camera roll permissions are required to choose a profile photo.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const picked = result.assets[0];
        setIsUploadingAvatar(true);
        const fileName = `avatar_${currentUserId || 'user'}_${Date.now()}.jpg`;
        const uploadedUrl = await uploadMedia('avatars', picked.uri, fileName);
        if (uploadedUrl) {
          await updateProfile({ avatar_url: uploadedUrl });
          setProfileData((prev) => (prev ? { ...prev, avatar_url: uploadedUrl } : null));
          showAlert('Success', 'Profile photo (DP) updated successfully!');
        }
      }
    } catch (err) {
      console.warn('Error uploading DP photo:', err);
      Alert.alert('Upload Failed', 'Could not update profile photo.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleToggleMute = async () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (!targetUserId) return;
    try {
      const raw = await AsyncStorage.getItem('@saylo_muted_contacts_v1');
      const list: string[] = raw ? JSON.parse(raw) : [];
      const updated = nextMuted
        ? Array.from(new Set([...list, targetUserId]))
        : list.filter((id) => id !== targetUserId);
      await AsyncStorage.setItem('@saylo_muted_contacts_v1', JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
  };

  const handleContactOptions = () => {
    if (Platform.OS === 'web') {
      void copyToClipboard(`${displayName} (${displayHandle})`).then((ok) => {
        showAlert(
          displayName,
          ok
            ? `Copied contact handle (${displayHandle}) to clipboard.`
            : `Handle: ${displayHandle}`
        );
      });
      return;
    }

    Alert.alert(displayName, 'Contact Options', [
      {
        text: 'Copy Handle',
        onPress: async () => {
          const ok = await copyToClipboard(displayHandle);
          if (ok) Alert.alert('Copied', `${displayHandle} copied to clipboard.`);
        },
      },
      {
        text: isStarred ? 'Remove from Favorites' : 'Add to Favorites',
        onPress: () => void handleToggleFavorite(!isStarred),
      },
      {
        text: isMuted ? 'Unmute Notifications' : 'Mute Notifications',
        onPress: () => void handleToggleMute(),
      },
      {
        text: isBlocked ? 'Unblock Contact' : 'Block Contact',
        style: 'destructive',
        onPress: handleBlockPress,
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  // Block user with confirmation dialog
  const handleBlockPress = () => {
    if (!currentUserId || !targetUserId) {
      Alert.alert('Sign In Required', 'Please sign in to block users.');
      return;
    }

    if (isBlocked) {
      const confirmMsg = `Unblock ${displayName}? They will be able to message and call you again.`;
      if (Platform.OS === 'web') {
        if (window.confirm(confirmMsg)) {
          unblockUser(currentUserId, targetUserId).then(() => {
            setIsBlocked(false);
            alert(`${displayName} has been unblocked.`);
          });
        }
      } else {
        Alert.alert('Unblock Contact', confirmMsg, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Unblock',
            onPress: async () => {
              await unblockUser(currentUserId, targetUserId);
              setIsBlocked(false);
              Alert.alert('Unblocked', `${displayName} has been unblocked.`);
            },
          },
        ]);
      }
    } else {
      const confirmMsg = `Are you sure you want to block ${displayName}? They will no longer be able to message or call you.`;
      if (Platform.OS === 'web') {
        if (window.confirm(confirmMsg)) {
          blockUser(currentUserId, targetUserId).then(() => {
            setIsBlocked(true);
            alert(`${displayName} has been blocked.`);
          });
        }
      } else {
        Alert.alert('Block Contact', confirmMsg, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Block',
            style: 'destructive',
            onPress: async () => {
              await blockUser(currentUserId, targetUserId);
              setIsBlocked(true);
              Alert.alert('Blocked', `${displayName} has been blocked.`);
            },
          },
        ]);
      }
    }
  };

  // Report contact modal submit
  const handleOpenReportModal = () => {
    setSelectedReason('Spam or scam');
    setReportDetails('');
    setReportModalVisible(true);
  };

  const handleSubmitReport = async () => {
    if (!currentUserId || !targetUserId) {
      Alert.alert('Sign In Required', 'Please sign in to report users.');
      return;
    }

    setIsSubmittingReport(true);
    try {
      await reportUser(currentUserId, targetUserId, selectedReason, reportDetails);
      setReportModalVisible(false);
      if (Platform.OS === 'web') {
        alert(`Report submitted for ${displayName}. Thank you for helping keep Saylo safe.`);
      } else {
        Alert.alert(
          'Report Submitted',
          `Thank you for helping keep Saylo safe. Our moderation team will review this report.`
        );
      }
    } catch (err) {
      console.warn('Error submitting report:', err);
      Alert.alert('Error', 'Could not submit report. Please try again.');
    } finally {
      setIsSubmittingReport(false);
    }
  };

  // Toggle favorite contact handler
  const handleToggleFavorite = async (val: boolean) => {
    setIsStarred(val);
    if (currentUserId && targetUserId) {
      await toggleFavoriteContact(currentUserId, targetUserId, val);
    }
  };

  // Open common group chat
  const handleOpenCommonGroup = (group: CommonGroupItem) => {
    setCommonGroupsModalVisible(false);
    setShowCreateGroupInput(false);
    router.push({
      pathname: '/chat-room',
      params: {
        id: group.id,
        chatId: group.id,
        name: group.name,
        isGroup: 'true',
      },
    });
  };

  // Create new group chat with this contact
  const handleCreateGroupWithContact = async () => {
    if (!newGroupName.trim()) {
      Alert.alert('Group Name Required', 'Please enter a name for the group.');
      return;
    }
    if (!currentUserId || !targetUserId) {
      Alert.alert('Sign In Required', 'Please sign in to create a group chat.');
      return;
    }

    setIsCreatingGroup(true);
    try {
      const createdGroupId = await createGroupChat(
        currentUserId,
        [targetUserId],
        newGroupName.trim()
      );

      if (createdGroupId) {
        setCommonGroupsModalVisible(false);
        setShowCreateGroupInput(false);
        const nameToOpen = newGroupName.trim();
        setNewGroupName('');

        // Refresh mutual groups in background
        fetchGroupsInCommon(currentUserId, targetUserId).then((updated) => {
          setCommonGroups(updated);
        });

        router.push({
          pathname: '/chat-room',
          params: {
            id: createdGroupId,
            chatId: createdGroupId,
            name: nameToOpen,
            isGroup: 'true',
          },
        });
      } else {
        Alert.alert('Error', 'Could not create group. Please check your connection and try again.');
      }
    } catch (err) {
      console.warn('Error in handleCreateGroupWithContact:', err);
      Alert.alert('Error', 'An unexpected error occurred while creating the group.');
    } finally {
      setIsCreatingGroup(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <StatusBar style={colors.statusBarStyle} />

      {/* Top Header Navigation */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top + 8, 20),
            paddingLeft: Math.max(insets.left + 16, 20),
            paddingRight: Math.max(insets.right + 16, 20),
            backgroundColor: colors.card,
            borderBottomColor: colors.cardBorder,
          },
        ]}>
        <Pressable
          style={[styles.headerIconBtn, { backgroundColor: colors.circleBtnBg }]}
          onPress={handleBack}
          accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Pressable>

        <Text style={[styles.headerTitle, { color: colors.text }]}>Contact Info</Text>

        <Pressable
          style={[styles.headerIconBtn, { backgroundColor: colors.circleBtnBg }]}
          onPress={handleContactOptions}
          accessibilityLabel="Options">
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: Math.max(insets.bottom + 32, 40),
            paddingLeft: Math.max(insets.left + 16, 20),
            paddingRight: Math.max(insets.right + 16, 20),
          },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Main Friend Hero Card */}
        <View
          style={[
            styles.heroCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
            },
          ]}>
          {/* Avatar with click & option to add photo for DP */}
          <View style={styles.avatarWrapper}>
            <Pressable
              style={[
                styles.avatarHalo,
                { backgroundColor: displayAvatarUrl ? 'transparent' : getAvatarBgColor(displayName) },
              ]}
              onPress={
                displayAvatarUrl
                  ? () => setViewingMediaUrl(displayAvatarUrl)
                  : isSelf
                  ? handlePickAvatar
                  : undefined
              }
              accessibilityLabel="Profile Display Picture">
              {isUploadingAvatar ? (
                <ActivityIndicator size="large" color="#FFFFFF" />
              ) : displayAvatarUrl ? (
                <Image source={{ uri: displayAvatarUrl }} style={styles.avatarImg} />
              ) : (
                <Ionicons
                  name="person"
                  size={52}
                  color={isDark ? '#94A3B8' : '#64748B'}
                />
              )}
              <View style={styles.onlineBadge} />
            </Pressable>

            {/* Camera badge only shown on own profile */}
            {isSelf && (
              <Pressable
                style={[
                  styles.cameraBadge,
                  { backgroundColor: colors.pillBtnBg, borderColor: colors.card },
                ]}
                onPress={handlePickAvatar}
                disabled={isUploadingAvatar}
                accessibilityLabel="Add photo for DP">
                <Ionicons name="camera" size={14} color={colors.pillBtnText} />
              </Pressable>
            )}
          </View>

          <Text style={[styles.friendName, { color: colors.text }]}>{displayName}</Text>
          <Text style={[styles.friendHandle, { color: colors.textSecondary }]}>
            {displayHandle}
          </Text>

          <View style={[styles.statusPill, { backgroundColor: colors.inputBg }]}>
            <View style={styles.statusDot} />
            <Text style={[styles.statusPillText, { color: colors.text }]}>
              {displayStatus}
            </Text>
          </View>

          {/* Action Buttons Row */}
          <View style={styles.actionsRow}>
            <Pressable
              style={({ pressed }) => [
                styles.actionItem,
                pressed && { opacity: 0.75 },
              ]}
              onPress={handleMessage}
              accessibilityLabel="Message">
              <View style={[styles.actionIconCircle, { backgroundColor: colors.circleBtnBg }]}>
                <Ionicons name="chatbubble-ellipses-outline" size={22} color={colors.text} />
              </View>
              <Text style={[styles.actionLabel, { color: colors.text }]}>Message</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.actionItem,
                pressed && { opacity: 0.75 },
              ]}
              onPress={() => handleCall('audio')}
              accessibilityLabel="Audio Call">
              <View style={[styles.actionIconCircle, { backgroundColor: colors.circleBtnBg }]}>
                <Ionicons name="call-outline" size={22} color={colors.text} />
              </View>
              <Text style={[styles.actionLabel, { color: colors.text }]}>Audio</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.actionItem,
                pressed && { opacity: 0.75 },
              ]}
              onPress={() => handleCall('video')}
              accessibilityLabel="Video Call">
              <View style={[styles.actionIconCircle, { backgroundColor: colors.circleBtnBg }]}>
                <Ionicons name="videocam-outline" size={22} color={colors.text} />
              </View>
              <Text style={[styles.actionLabel, { color: colors.text }]}>Video</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.actionItem,
                pressed && { opacity: 0.75 },
              ]}
              onPress={() => void handleToggleMute()}
              accessibilityLabel="Mute Notifications">
              <View
                style={[
                  styles.actionIconCircle,
                  {
                    backgroundColor: isMuted
                      ? (isDark ? 'rgba(239, 68, 68, 0.2)' : '#FEE2E2')
                      : colors.circleBtnBg,
                  },
                ]}>
                <Ionicons
                  name={isMuted ? 'notifications-off' : 'notifications-outline'}
                  size={22}
                  color={isMuted ? '#EF4444' : colors.text}
                />
              </View>
              <Text
                style={[
                  styles.actionLabel,
                  { color: isMuted ? '#EF4444' : colors.text },
                ]}>
                {isMuted ? 'Muted' : 'Mute'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Real ABOUT Section */}
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
            },
          ]}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>ABOUT</Text>

          <View style={styles.detailRow}>
            <View style={styles.detailIconBox}>
              <Ionicons name="information-circle-outline" size={20} color={colors.textSecondary} />
            </View>
            <View style={styles.detailTextBox}>
              <Text style={[styles.detailValue, { color: colors.text }]}>{displayBio}</Text>
              <Text style={[styles.detailCaption, { color: colors.textSecondary }]}>Bio</Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

          <View style={styles.detailRow}>
            <View style={styles.detailIconBox}>
              <Ionicons name="call-outline" size={20} color={colors.textSecondary} />
            </View>
            <View style={styles.detailTextBox}>
              <Text style={[styles.detailValue, { color: colors.text }]}>{displayPhone}</Text>
              <Text style={[styles.detailCaption, { color: colors.textSecondary }]}>Phone Number</Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

          <View style={styles.detailRow}>
            <View style={styles.detailIconBox}>
              <Ionicons name="at-outline" size={20} color={colors.textSecondary} />
            </View>
            <View style={styles.detailTextBox}>
              <Text style={[styles.detailValue, { color: colors.text }]}>{displayHandle}</Text>
              <Text style={[styles.detailCaption, { color: colors.textSecondary }]}>Username</Text>
            </View>
          </View>
        </View>

        {/* Real Shared Media Section */}
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
            },
          ]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
              SHARED MEDIA ({sharedMedia.length})
            </Text>
            {sharedMedia.length > 0 && (
              <Pressable onPress={() => setViewingMediaUrl(sharedMedia[0].url)}>
                <Text style={[styles.seeAllText, { color: colors.pillBtnBg }]}>View all</Text>
              </Pressable>
            )}
          </View>

          {loadingMedia ? (
            <View style={styles.mediaLoadingBox}>
              <ActivityIndicator size="small" color={colors.pillBtnBg} />
              <Text style={[styles.mediaLoadingText, { color: colors.textSecondary }]}>
                Loading media...
              </Text>
            </View>
          ) : sharedMedia.length > 0 ? (
            <View style={styles.mediaGrid}>
              {sharedMedia.slice(0, 8).map((item) => (
                <Pressable
                  key={item.id}
                  style={styles.realMediaThumb}
                  onPress={() => setViewingMediaUrl(item.url)}>
                  <Image source={{ uri: item.url }} style={styles.realMediaImage} />
                  {item.type === 'video' && (
                    <View style={styles.videoBadge}>
                      <Ionicons name="play" size={14} color="#FFFFFF" />
                    </View>
                  )}
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={styles.emptyMediaBox}>
              <Ionicons name="images-outline" size={32} color={colors.textSecondary} />
              <Text style={[styles.emptyMediaText, { color: colors.text }]}>
                No shared media yet
              </Text>
              <Text style={[styles.emptyMediaSub, { color: colors.textSecondary }]}>
                Photos and videos sent in this chat will appear here.
              </Text>
            </View>
          )}
        </View>

        {/* Shared Groups & Settings */}
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
            },
          ]}>
          <Pressable
            style={({ pressed }) => [
              styles.detailRowBetween,
              styles.pressableRow,
              pressed && { opacity: 0.7 },
            ]}
            onPress={() => {
              setShowCreateGroupInput(false);
              setCommonGroupsModalVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="View groups in common">
            <View style={styles.detailRowLeft}>
              <View style={styles.detailIconBox}>
                <Ionicons name="people-outline" size={20} color={colors.textSecondary} />
              </View>
              <View style={styles.detailTextBox}>
                <Text style={[styles.detailValue, { color: colors.text }]}>
                  Groups in Common
                </Text>
                <Text style={[styles.detailCaption, { color: colors.textSecondary }]}>
                  {loadingGroups
                    ? 'Checking groups...'
                    : commonGroups.length > 0
                    ? `${commonGroups.length} mutual ${commonGroups.length === 1 ? 'group' : 'groups'}`
                    : 'None yet • Tap to create'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

          <View style={styles.detailRowBetween}>
            <View style={styles.detailRowLeft}>
              <View style={styles.detailIconBox}>
                <Ionicons
                  name={isStarred ? 'star' : 'star-outline'}
                  size={20}
                  color={isStarred ? '#F59E0B' : colors.textSecondary}
                />
              </View>
              <View style={styles.detailTextBox}>
                <Text style={[styles.detailValue, { color: colors.text }]}>Favorite Contact</Text>
                <Text style={[styles.detailCaption, { color: colors.textSecondary }]}>
                  Keep at the top of your list
                </Text>
              </View>
            </View>
            <Switch
              value={isStarred}
              onValueChange={handleToggleFavorite}
              trackColor={{ false: colors.cardBorder, true: '#10B981' }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Block & Report Actions Card */}
        <View
          style={[
            styles.sectionCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.cardBorder,
            },
          ]}>
          {/* Real Block User Button with confirmation */}
          <Pressable
            style={styles.dangerRow}
            onPress={handleBlockPress}
            accessibilityRole="button"
            accessibilityLabel={isBlocked ? `Unblock ${displayName}` : `Block ${displayName}`}>
            <Ionicons
              name={isBlocked ? 'checkmark-circle-outline' : 'ban-outline'}
              size={20}
              color={isBlocked ? '#10B981' : '#EF4444'}
            />
            <Text style={[styles.dangerText, isBlocked && { color: '#10B981' }]}>
              {isBlocked ? `Unblock ${displayName}` : `Block ${displayName}`}
            </Text>
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.cardBorder }]} />

          {/* Real Report Contact Button */}
          <Pressable
            style={styles.dangerRow}
            onPress={handleOpenReportModal}
            accessibilityRole="button"
            accessibilityLabel={`Report ${displayName}`}>
            <Ionicons name="flag-outline" size={20} color="#EF4444" />
            <Text style={styles.dangerText}>Report Contact</Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* Full-screen Media / DP Preview Modal */}
      <Modal
        visible={Boolean(viewingMediaUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewingMediaUrl(null)}>
        <View style={styles.fullMediaModalOverlay}>
          <Pressable
            style={styles.fullMediaCloseBtn}
            onPress={() => setViewingMediaUrl(null)}>
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </Pressable>
          {viewingMediaUrl && (
            <Image
              source={{ uri: viewingMediaUrl }}
              style={styles.fullMediaImage}
              resizeMode="contain"
            />
          )}
        </View>
      </Modal>

      {/* Report Contact Modal */}
      <Modal
        visible={reportModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setReportModalVisible(false)}>
        <View style={styles.reportModalOverlay}>
          <View
            style={[
              styles.reportModalCard,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}>
            <View style={styles.reportModalHeader}>
              <Text style={[styles.reportModalTitle, { color: colors.text }]}>
                Report {displayName}
              </Text>
              <Pressable
                onPress={() => setReportModalVisible(false)}
                style={styles.reportModalCloseBtn}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.reportModalSubtitle, { color: colors.textSecondary }]}>
              Select a reason for reporting this account. Your report is confidential and stored securely.
            </Text>

            <ScrollView style={styles.reportReasonsList}>
              {REPORT_REASONS.map((r) => {
                const isSelected = selectedReason === r.label;
                return (
                  <Pressable
                    key={r.id}
                    style={[
                      styles.reportReasonRow,
                      { borderColor: isSelected ? colors.pillBtnBg : colors.cardBorder },
                      isSelected && {
                        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.12)' : '#EFF6FF',
                      },
                    ]}
                    onPress={() => setSelectedReason(r.label)}>
                    <Ionicons
                      name={r.icon as any}
                      size={20}
                      color={isSelected ? colors.pillBtnBg : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.reportReasonText,
                        { color: isSelected ? colors.pillBtnBg : colors.text },
                        isSelected && { fontWeight: '700' },
                      ]}>
                      {r.label}
                    </Text>
                    {isSelected && (
                      <Ionicons
                        name="checkmark-circle"
                        size={18}
                        color={colors.pillBtnBg}
                        style={{ marginLeft: 'auto' }}
                      />
                    )}
                  </Pressable>
                );
              })}

              <Text style={[styles.reportInputLabel, { color: colors.text }]}>
                Additional details (optional)
              </Text>
              <TextInput
                style={[
                  styles.reportTextInput,
                  {
                    backgroundColor: colors.inputBg,
                    color: colors.text,
                    borderColor: colors.cardBorder,
                  },
                ]}
                placeholder="Explain what happened..."
                placeholderTextColor={colors.textSecondary}
                value={reportDetails}
                onChangeText={setReportDetails}
                multiline
                numberOfLines={3}
              />
            </ScrollView>

            <View style={styles.reportActionsRow}>
              <Pressable
                style={[styles.reportCancelBtn, { borderColor: colors.cardBorder }]}
                onPress={() => setReportModalVisible(false)}
                disabled={isSubmittingReport}>
                <Text style={[styles.reportCancelText, { color: colors.textSecondary }]}>
                  Cancel
                </Text>
              </Pressable>

              <Pressable
                style={[styles.reportSubmitBtn, { backgroundColor: '#EF4444' }]}
                onPress={handleSubmitReport}
                disabled={isSubmittingReport}>
                {isSubmittingReport ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.reportSubmitText}>Submit Report</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Groups in Common Modal */}
      <Modal
        visible={commonGroupsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setCommonGroupsModalVisible(false);
          setShowCreateGroupInput(false);
        }}>
        <View style={styles.reportModalOverlay}>
          <View
            style={[
              styles.commonGroupsModalCard,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}>
            <View style={styles.reportModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="people" size={22} color={colors.pillBtnBg} />
                <Text style={[styles.reportModalTitle, { color: colors.text }]}>
                  Groups in Common
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setCommonGroupsModalVisible(false);
                  setShowCreateGroupInput(false);
                }}
                style={styles.reportModalCloseBtn}>
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <Text style={[styles.reportModalSubtitle, { color: colors.textSecondary }]}>
              {commonGroups.length > 0
                ? `You and ${displayName} are both members in ${commonGroups.length} ${commonGroups.length === 1 ? 'group' : 'groups'}.`
                : `You and ${displayName} don't share any group chats yet.`}
            </Text>

            {/* List of Mutual Groups */}
            {commonGroups.length > 0 && !showCreateGroupInput && (
              <ScrollView style={styles.commonGroupsList} showsVerticalScrollIndicator={false}>
                {commonGroups.map((group) => (
                  <Pressable
                    key={group.id}
                    style={({ pressed }) => [
                      styles.commonGroupRow,
                      { borderColor: colors.cardBorder },
                      pressed && { opacity: 0.75 },
                    ]}
                    onPress={() => handleOpenCommonGroup(group)}>
                    <View
                      style={[
                        styles.groupAvatarCircle,
                        { backgroundColor: colors.pillBtnBg || '#6366F1' },
                      ]}>
                      <Ionicons name="people" size={18} color="#FFFFFF" />
                    </View>
                    <View style={styles.groupInfoCol}>
                      <Text style={[styles.groupNameText, { color: colors.text }]} numberOfLines={1}>
                        {group.name}
                      </Text>
                      <Text style={[styles.groupMemberText, { color: colors.textSecondary }]}>
                        {group.memberCount} members
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.groupOpenPill,
                        { backgroundColor: isDark ? 'rgba(56, 189, 248, 0.15)' : '#EFF6FF' },
                      ]}>
                      <Text style={[styles.groupOpenText, { color: colors.pillBtnBg }]}>Open</Text>
                      <Ionicons name="chevron-forward" size={14} color={colors.pillBtnBg} />
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            )}

            {/* Empty state if 0 groups */}
            {commonGroups.length === 0 && !showCreateGroupInput && (
              <View style={styles.commonGroupsEmptyBox}>
                <View
                  style={[
                    styles.commonGroupsEmptyIcon,
                    { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#F1F5F9' },
                  ]}>
                  <Ionicons name="people-outline" size={32} color={colors.textSecondary} />
                </View>
                <Text style={[styles.commonGroupsEmptyTitle, { color: colors.text }]}>
                  No Mutual Groups
                </Text>
                <Text style={[styles.commonGroupsEmptyDesc, { color: colors.textSecondary }]}>
                  Create a new group chat with {displayName} to chat with shared friends together!
                </Text>
              </View>
            )}

            {/* Create Group Form or Action Button */}
            {showCreateGroupInput ? (
              <View style={[styles.createGroupFormBox, { borderColor: colors.cardBorder }]}>
                <Text style={[styles.createGroupFormTitle, { color: colors.text }]}>
                  New Group with {displayName}
                </Text>
                <TextInput
                  style={[
                    styles.createGroupInput,
                    {
                      backgroundColor: colors.inputBg,
                      color: colors.text,
                      borderColor: colors.cardBorder,
                    },
                  ]}
                  placeholder={`e.g. ${displayName} & Friends`}
                  placeholderTextColor={colors.textSecondary}
                  value={newGroupName}
                  onChangeText={setNewGroupName}
                  autoFocus
                />
                <View style={styles.createGroupBtnRow}>
                  <Pressable
                    style={[styles.reportCancelBtn, { borderColor: colors.cardBorder }]}
                    onPress={() => {
                      setShowCreateGroupInput(false);
                      setNewGroupName('');
                    }}
                    disabled={isCreatingGroup}>
                    <Text style={[styles.reportCancelText, { color: colors.textSecondary }]}>
                      Cancel
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.reportSubmitBtn, { backgroundColor: colors.pillBtnBg }]}
                    onPress={handleCreateGroupWithContact}
                    disabled={isCreatingGroup}>
                    {isCreatingGroup ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.reportSubmitText}>Create Group</Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                style={[styles.createGroupActionBtn, { backgroundColor: colors.pillBtnBg }]}
                onPress={() => setShowCreateGroupInput(true)}>
                <Ionicons name="add-circle-outline" size={19} color="#FFFFFF" />
                <Text style={styles.createGroupActionBtnText}>
                  {commonGroups.length > 0
                    ? 'Create Another Group'
                    : `Create Group with ${displayName}`}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 16,
    gap: 16,
  },
  heroCard: {
    borderRadius: 24,
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderWidth: 1,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: 14,
  },
  avatarHalo: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  avatarImg: {
    width: 96,
    height: 96,
    borderRadius: 48,
    resizeMode: 'cover',
  },
  avatarInitialText: {
    fontSize: 34,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#10B981',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  friendName: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  friendHandle: {
    fontSize: 14,
    marginTop: 2,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    marginTop: 12,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  statusPillText: {
    fontSize: 12.5,
    fontWeight: '500',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    marginTop: 20,
    width: '100%',
  },
  actionItem: {
    alignItems: 'center',
    gap: 6,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  actionIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '600',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  detailRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  detailIconBox: {
    width: 32,
    alignItems: 'center',
  },
  detailTextBox: {
    flex: 1,
  },
  detailValue: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  detailCaption: {
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  mediaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  realMediaThumb: {
    width: '23%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  realMediaImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  videoBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 10,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyMediaBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    gap: 6,
  },
  emptyMediaText: {
    fontSize: 14,
    fontWeight: '600',
  },
  emptyMediaSub: {
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 240,
  },
  mediaLoadingBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    gap: 8,
  },
  mediaLoadingText: {
    fontSize: 12,
  },
  dangerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  dangerText: {
    fontSize: 14.5,
    fontWeight: '600',
    color: '#EF4444',
  },
  fullMediaModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullMediaCloseBtn: {
    position: 'absolute',
    top: 40,
    right: 20,
    zIndex: 10,
    padding: 8,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  fullMediaImage: {
    width: '90%',
    height: '75%',
  },
  reportModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  reportModalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 20,
    maxHeight: '85%',
  },
  reportModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reportModalTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  reportModalCloseBtn: {
    padding: 4,
  },
  reportModalSubtitle: {
    fontSize: 13,
    marginTop: 6,
    marginBottom: 16,
    lineHeight: 18,
  },
  reportReasonsList: {
    maxHeight: 280,
  },
  reportReasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  reportReasonText: {
    fontSize: 14,
    fontWeight: '500',
  },
  reportInputLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 10,
    marginBottom: 6,
  },
  reportTextInput: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    fontSize: 14,
    minHeight: 70,
    textAlignVertical: 'top',
    marginBottom: 16,
  },
  reportActionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  reportCancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportCancelText: {
    fontSize: 15,
    fontWeight: '600',
  },
  reportSubmitBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reportSubmitText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pressableRow: {
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  commonGroupsModalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 20,
    maxHeight: '85%',
  },
  commonGroupsList: {
    maxHeight: 260,
    marginTop: 6,
  },
  commonGroupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 8,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  groupAvatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupInfoCol: {
    flex: 1,
  },
  groupNameText: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  groupMemberText: {
    fontSize: 12,
    marginTop: 2,
  },
  groupOpenPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  groupOpenText: {
    fontSize: 12,
    fontWeight: '700',
  },
  commonGroupsEmptyBox: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  commonGroupsEmptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  commonGroupsEmptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  commonGroupsEmptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  createGroupActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 14,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  createGroupActionBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  createGroupFormBox: {
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 12,
  },
  createGroupFormTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 10,
  },
  createGroupInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 12,
  },
  createGroupBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
});
