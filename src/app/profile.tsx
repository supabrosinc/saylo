import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Image,
  Switch,
  Platform,
  Modal,
  Alert,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/context/theme-context';
import { useAuth } from '@/context/auth-context';
import { SavedStoriesModal } from '@/components/saved-stories-modal';
import { StoryViewerModal, StoryData } from '@/components/story-viewer-modal';
import {
  getSavedStories,
  removeSavedStory,
  subscribeToSavedStories,
  SavedStory,
} from '@/services/saved-stories-service';
import { uploadMedia, fetchAllConversations, toggleFavoriteContact } from '@/services/supabase-service';
import { supabase } from '@/lib/supabase';
import { showAlert } from '@/utils/clipboard';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const { isDark, colors, setDarkMode } = useAppTheme();
  const { profile, signOut, updateProfile } = useAuth();
  const [notifications, setNotifications] = useState(true);
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [scannerPermission, requestScannerPermission] = useCameraPermissions();
  const [hasScannedQr, setHasScannedQr] = useState(false);
  const [isAddingScannedUser, setIsAddingScannedUser] = useState(false);
  const [savedModalVisible, setSavedModalVisible] = useState(false);
  const [savedStoriesList, setSavedStoriesList] = useState<SavedStory[]>([]);
  const [viewingSavedStory, setViewingSavedStory] = useState<StoryData | null>(null);
  const [statusText, setStatusText] = useState(profile?.status || 'Available');
  const [totalChatsCount, setTotalChatsCount] = useState(0);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarPreviewUri, setAvatarPreviewUri] = useState<string | null>(null);

  // Edit Profile & Privacy Modals
  const [editProfileModalVisible, setEditProfileModalVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [editName, setEditName] = useState(profile?.name || '');
  const [editHandle, setEditHandle] = useState(profile?.handle || '');
  const [editBio, setEditBio] = useState(profile?.bio || '');
  const [editPhone, setEditPhone] = useState(profile?.phone || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState(true);
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);

  useEffect(() => {
    AsyncStorage.multiGet([
      '@saylo_notifications_enabled',
      '@saylo_read_receipts_enabled',
      '@saylo_show_online_status',
    ])
      .then((entries) => {
        for (const [key, val] of entries) {
          if (val === null) continue;
          const boolVal = val === 'true';
          if (key === '@saylo_notifications_enabled') setNotifications(boolVal);
          if (key === '@saylo_read_receipts_enabled') setReadReceiptsEnabled(boolVal);
          if (key === '@saylo_show_online_status') setShowOnlineStatus(boolVal);
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleNotifications = (val: boolean) => {
    setNotifications(val);
    AsyncStorage.setItem('@saylo_notifications_enabled', String(val)).catch(() => {});
  };

  const handleOpenEditProfile = () => {
    setEditName(profile?.name || '');
    setEditHandle(profile?.handle || '');
    setEditBio(profile?.bio || '');
    setEditPhone(profile?.phone || '');
    setEditProfileModalVisible(true);
  };

  const handleSaveProfile = async () => {
    const trimmedName = editName.trim();
    if (!trimmedName) {
      showAlert('Name Required', 'Please enter your display name.');
      return;
    }
    const cleanHandle = editHandle.trim()
      ? editHandle.trim().startsWith('@')
        ? editHandle.trim()
        : `@${editHandle.trim()}`
      : profile?.handle || '';

    setIsSavingProfile(true);
    try {
      const { error } = await updateProfile({
        name: trimmedName,
        handle: cleanHandle,
        bio: editBio.trim() || null,
        phone: editPhone.trim() || null,
      });
      if (error) {
        showAlert('Update Failed', error.message || 'Could not save profile changes.');
        return;
      }
      setEditProfileModalVisible(false);
      showAlert('Profile Updated', 'Your profile changes have been saved.');
    } catch (err) {
      showAlert('Update Failed', err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const qrPayload = JSON.stringify({
    app: 'saylo',
    type: 'profile',
    version: 1,
    userId: profile?.id || '',
    name: profile?.name || 'Saylo User',
    handle: profile?.handle || '',
  });

  const openScanner = async () => {
    if (Platform.OS === 'web') {
      Alert.alert('QR scanning', 'QR scanning is available on the mobile app.');
      return;
    }
    const result = scannerPermission?.granted
      ? scannerPermission
      : await requestScannerPermission();
    if (!result.granted) {
      Alert.alert('Camera permission needed', 'Allow camera access to scan a Saylo profile QR code.');
      return;
    }
    setQrModalVisible(false);
    setHasScannedQr(false);
    setScannerVisible(true);
  };

  const handleProfileQrScanned = async ({ data }: { data: string }) => {
    if (hasScannedQr || isAddingScannedUser) return;
    setHasScannedQr(true);
    setIsAddingScannedUser(true);

    try {
      const parsed = JSON.parse(data) as {
        app?: string;
        type?: string;
        userId?: string;
      };
      if (parsed.app !== 'saylo' || parsed.type !== 'profile' || !parsed.userId || parsed.userId === profile?.id) {
        throw new Error('That QR code is not a valid Saylo profile code.');
      }

      const { data: scannedProfile, error } = await supabase
        .from('profiles')
        .select('id, name, handle, avatar_url')
        .eq('id', parsed.userId)
        .maybeSingle();
      if (error) throw error;
      if (!scannedProfile) throw new Error('This Saylo profile could not be found.');

      const added = await toggleFavoriteContact(profile?.id || '', scannedProfile.id, true);
      if (!added) throw new Error('Could not add this user right now.');

      setScannerVisible(false);
      Alert.alert(
        'User added',
        `${scannedProfile.name} (${scannedProfile.handle}) was added to your Saylo contacts.`,
        [{ text: 'View profile', onPress: () => router.push({ pathname: '/friend-profile', params: { id: scannedProfile.id } }) }, { text: 'Done' }]
      );
    } catch (error) {
      setHasScannedQr(false);
      Alert.alert('Invalid QR code', error instanceof Error ? error.message : 'Scan a valid Saylo profile QR code.');
    } finally {
      setIsAddingScannedUser(false);
    }
  };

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

  useEffect(() => {
    if (profile?.id) {
      fetchAllConversations(profile.id).then((convs) => {
        setTotalChatsCount(convs.length);
      });
    }
  }, [profile?.id]);

  const handleLogOut = async () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const ok = window.confirm('Are you sure you want to log out of Saylo?');
      if (ok) {
        await signOut();
        router.replace('/');
      }
    } else {
      await signOut();
      router.replace('/');
    }
  };

  const cycleStatus = async () => {
    const statuses = ['Available', 'In a meeting', 'At work', 'Focus mode'];
    const nextIdx = (statuses.indexOf(statusText) + 1) % statuses.length;
    const nextStatus = statuses[nextIdx];
    setStatusText(nextStatus);
    await updateProfile({ status: nextStatus });
  };

  const handlePickAvatarPhoto = async () => {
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
        const fileName = `avatar_${profile?.id || 'me'}_${Date.now()}.jpg`;
        const uploadedUrl = await uploadMedia('avatars', picked.uri, fileName);
        if (!uploadedUrl) {
          throw new Error('The image could not be uploaded to Saylo storage.');
        }

        const { error: profileError } = await updateProfile({ avatar_url: uploadedUrl });
        if (profileError) {
          throw profileError;
        }
        // Keep the selected file visible immediately while the profile state
        // and remote image cache settle.
        setAvatarPreviewUri(picked.uri);

        if (Platform.OS === 'web') {
          alert('Profile photo (DP) updated successfully!');
        } else {
          Alert.alert('Success', 'Profile photo (DP) updated successfully!');
        }
      }
    } catch (err) {
      console.warn('Error updating profile photo:', err);
      const message = err instanceof Error ? err.message : 'Could not update profile photo.';
      if (Platform.OS === 'web') {
        alert(`Upload Failed: ${message}`);
      } else {
        Alert.alert('Upload Failed', message);
      }
    } finally {
      setIsUploadingAvatar(false);
    }
  };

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
        {/* Top Header Bar */}
        <View style={styles.topBar}>
          <Pressable
            style={[
              styles.circleButton,
              { backgroundColor: colors.circleBtnBg, borderColor: colors.circleBtnBorder },
            ]}
            onPress={() => router.back()}
            accessibilityLabel="Back to chats">
            <Ionicons name="arrow-back" size={20} color={colors.text} />
          </Pressable>

          <Text style={[styles.screenTitle, { color: colors.text }]}>Profile</Text>

          <Pressable
            style={[
              styles.circleButton,
              { backgroundColor: colors.circleBtnBg, borderColor: colors.circleBtnBorder },
            ]}
            onPress={() => setQrModalVisible(true)}
            accessibilityLabel="Show QR code">
            <Ionicons name="qr-code-outline" size={20} color={colors.text} />
          </Pressable>
        </View>

        {/* Scrollable Content */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom + 90, 100) },
          ]}
          showsVerticalScrollIndicator={false}>
          {/* Avatar & Identity Hero */}
          <View style={styles.heroSection}>
            <View
              style={[
                styles.avatarHalo,
                { backgroundColor: isDark ? '#1E293B' : '#E0F2FE' },
              ]}>
              {isUploadingAvatar ? (
                <ActivityIndicator size="large" color={colors.pillBtnBg} />
              ) : avatarPreviewUri || profile?.avatar_url ? (
                <Image
                  key={avatarPreviewUri || profile?.avatar_url}
                  source={{ uri: avatarPreviewUri || profile?.avatar_url || '' }}
                  style={styles.avatarImage}
                  onError={(event) => console.warn('Could not display profile image:', event.nativeEvent.error)}
                />
              ) : (
                <View
                  style={[
                    styles.avatarPlaceholder,
                    { backgroundColor: isDark ? '#334155' : '#E2E8F0' },
                  ]}>
                  <Ionicons
                    name="person"
                    size={46}
                    color={isDark ? '#94A3B8' : '#64748B'}
                  />
                </View>
              )}
              <Pressable
                style={[
                  styles.cameraBadge,
                  { backgroundColor: colors.pillBtnBg, borderColor: colors.card },
                ]}
                onPress={handlePickAvatarPhoto}
                disabled={isUploadingAvatar}
                accessibilityLabel="Change profile picture">
                <Ionicons name="camera" size={13} color={colors.pillBtnText} />
              </Pressable>
            </View>

            <Text style={[styles.userName, { color: colors.text }]}>
              {profile?.name || 'Saylo User'}
            </Text>
            <Text style={[styles.userHandle, { color: colors.textSecondary }]}>
              {profile?.handle || '@saylo_user'}
            </Text>

            {/* Clickable Status Pill */}
            <Pressable
              style={[
                styles.statusPill,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.cardBorder,
                  borderWidth: 1,
                },
              ]}
              onPress={cycleStatus}
              accessibilityLabel="Change status">
              <View style={styles.onlineDot} />
              <Text style={[styles.statusText, { color: colors.text }]}>{statusText}</Text>
              <Ionicons
                name="chevron-forward"
                size={12}
                color={colors.textSecondary}
                style={{ marginLeft: 3 }}
              />
            </Pressable>
          </View>

          {/* Minimal 2-Stat Counter Card (Chats & Saved Stories) */}
          <View
            style={[
              styles.statsCard,
              {
                backgroundColor: colors.statsCardBg,
                borderColor: colors.statsCardBorder,
              },
            ]}>
            <View style={styles.statCol}>
              <Text style={[styles.statNumber, { color: colors.text }]}>{totalChatsCount}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Chats</Text>
            </View>
            <View
              style={[styles.statDivider, { backgroundColor: colors.statDivider }]}
            />
            <View style={styles.statCol}>
              <Text style={[styles.statNumber, { color: colors.text }]}>{savedStoriesList.length}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Saved</Text>
            </View>
          </View>

          {/* Quick Preferences Card */}
          <View
            style={[
              styles.menuCard,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
            ]}>
            {/* Edit Profile */}
            <Pressable
              style={styles.menuRow}
              onPress={handleOpenEditProfile}
              accessibilityLabel="Edit Profile">
              <View
                style={[
                  styles.menuIconBox,
                  { backgroundColor: isDark ? '#1E1B4B' : '#E0E7FF' },
                ]}>
                <Ionicons
                  name="create-outline"
                  size={19}
                  color={isDark ? '#A5B4FC' : '#4F46E5'}
                />
              </View>
              <Text style={[styles.menuText, { color: colors.text }]}>Edit Profile</Text>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>

            <View
              style={[styles.rowDivider, { backgroundColor: colors.cardBorder }]}
            />

            {/* Notifications Toggle */}
            <View style={styles.menuRow}>
              <View
                style={[
                  styles.menuIconBox,
                  { backgroundColor: isDark ? '#2E1065' : '#EDE9FE' },
                ]}>
                <Ionicons
                  name="notifications-outline"
                  size={19}
                  color={isDark ? '#C4B5FD' : '#7C3AED'}
                />
              </View>
              <Text style={[styles.menuText, { color: colors.text }]}>Notifications</Text>
              <Switch
                value={notifications}
                onValueChange={handleToggleNotifications}
                trackColor={{ false: isDark ? '#334155' : '#E2E8F0', true: colors.pillBtnBg }}
                thumbColor={isDark ? colors.pillBtnText : '#FFFFFF'}
              />
            </View>

            <View
              style={[styles.rowDivider, { backgroundColor: colors.cardBorder }]}
            />

            {/* Privacy */}
            <Pressable
              style={styles.menuRow}
              onPress={() => setPrivacyModalVisible(true)}>
              <View
                style={[
                  styles.menuIconBox,
                  { backgroundColor: isDark ? '#052E16' : '#DCFCE7' },
                ]}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={19}
                  color={isDark ? '#86EFAC' : '#16A34A'}
                />
              </View>
              <Text style={[styles.menuText, { color: colors.text }]}>Privacy</Text>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textSecondary}
              />
            </Pressable>

            <View
              style={[styles.rowDivider, { backgroundColor: colors.cardBorder }]}
            />

            {/* Saved Stories */}
            <Pressable
              style={styles.menuRow}
              onPress={() => setSavedModalVisible(true)}
              accessibilityLabel="View Saved Stories">
              <View
                style={[
                  styles.menuIconBox,
                  { backgroundColor: isDark ? '#451A03' : '#FEF3C7' },
                ]}>
                <Ionicons
                  name="bookmark"
                  size={19}
                  color={isDark ? '#FCD34D' : '#D97706'}
                />
              </View>
              <Text style={[styles.menuText, { color: colors.text }]}>Saved Stories</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: colors.textSecondary, marginRight: 6 }}>
                  {savedStoriesList.length}
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textSecondary}
                />
              </View>
            </Pressable>

            <View
              style={[styles.rowDivider, { backgroundColor: colors.cardBorder }]}
            />

            {/* Dark Mode Toggle */}
            <View style={styles.menuRow}>
              <View
                style={[
                  styles.menuIconBox,
                  { backgroundColor: isDark ? '#082F49' : '#E0F2FE' },
                ]}>
                <Ionicons
                  name="moon-outline"
                  size={19}
                  color={isDark ? '#7DD3FC' : '#0284C7'}
                />
              </View>
              <Text style={[styles.menuText, { color: colors.text }]}>Dark Mode</Text>
              <Switch
                value={isDark}
                onValueChange={setDarkMode}
                trackColor={{ false: isDark ? '#334155' : '#E2E8F0', true: colors.pillBtnBg }}
                thumbColor={isDark ? colors.pillBtnText : '#FFFFFF'}
              />
            </View>
          </View>

          {/* Log Out Button */}
          <Pressable
            style={({ pressed }) => [
              styles.logoutCard,
              {
                backgroundColor: colors.card,
                borderColor: isDark ? '#7F1D1D' : '#FEE2E2',
              },
              pressed && (isDark ? styles.logoutCardPressedDark : styles.logoutCardPressed),
            ]}
            onPress={handleLogOut}
            accessibilityRole="button"
            accessibilityLabel="Log Out">
            <View
              style={[
                styles.menuIconBox,
                { backgroundColor: isDark ? '#450A0A' : '#FEE2E2' },
              ]}>
              <Ionicons name="log-out-outline" size={19} color="#EF4444" />
            </View>
            <Text style={styles.logoutText}>Log Out</Text>
          </Pressable>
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
            onPress={() => router.push('/chats')}
            accessibilityLabel="Chats">
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={23}
              color={colors.tabInactive}
            />
          </Pressable>

          {/* Center Pill Button */}
          <Pressable
            style={({ pressed }) => [
              styles.newPillButton,
              { backgroundColor: colors.pillBtnBg },
              pressed && styles.newPillButtonPressed,
            ]}
            onPress={() => setQrModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Share QR Code">
            <Ionicons
              name="qr-code"
              size={16}
              color={colors.pillBtnText}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.newPillText, { color: colors.pillBtnText }]}>
              Share QR
            </Text>
          </Pressable>

          {/* Right Profile Icon (Active State) */}
          <Pressable
            style={styles.dockIconButton}
            accessibilityLabel="Profile (Active)">
            <Ionicons name="person" size={22} color={colors.tabActive} />
          </Pressable>
        </View>
      </View>

      {/* QR Code Modal */}
      <Modal
        transparent
        animationType="fade"
        visible={qrModalVisible}
        onRequestClose={() => setQrModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setQrModalVisible(false)}
          />
          <View
            style={[
              styles.qrCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
                borderWidth: isDark ? 1 : 0,
              },
            ]}>
            <View
              style={[
                styles.qrAvatarCircle,
                { backgroundColor: isDark ? '#1E293B' : '#E0F2FE' },
              ]}>
              {profile?.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={styles.qrAvatarImg} />
              ) : (
                <Ionicons name="person" size={26} color={isDark ? '#94A3B8' : '#64748B'} />
              )}
            </View>
            <Text style={[styles.qrTitle, { color: colors.text }]}>{profile?.name || 'Saylo User'}</Text>
            <Text style={[styles.qrSubtitle, { color: colors.textSecondary }]}>
              Scan to add on Saylo
            </Text>

            {/* Styled QR Visual */}
            <View
              style={[
                styles.qrGraphicBox,
                {
                  backgroundColor: colors.backgroundSecondary,
                  borderColor: colors.border,
                },
              ]}>
              <QRCode
                value={qrPayload}
                size={170}
                color={colors.text}
                backgroundColor={colors.backgroundSecondary}
                quietZone={8}
              />
            </View>

            <Pressable
              style={[styles.qrScanButton, { borderColor: colors.cardBorder }]}
              onPress={openScanner}>
              <Ionicons name="scan-outline" size={18} color={colors.pillBtnBg} />
              <Text style={[styles.qrScanText, { color: colors.pillBtnBg }]}>Scan someone’s QR</Text>
            </Pressable>

            <Pressable
              style={[styles.qrDoneButton, { backgroundColor: colors.pillBtnBg }]}
              onPress={() => setQrModalVisible(false)}>
              <Text style={[styles.qrDoneText, { color: colors.pillBtnText }]}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Real profile QR scanner */}
      <Modal
        visible={scannerVisible}
        animationType="slide"
        onRequestClose={() => setScannerVisible(false)}>
        <View style={[styles.scannerScreen, { backgroundColor: isDark ? '#070B1F' : '#08133D' }]}>
          <View style={[styles.scannerHeader, { paddingTop: Math.max(insets.top, 18) }]}>
            <Pressable style={styles.scannerCloseButton} onPress={() => setScannerVisible(false)}>
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </Pressable>
            <View>
              <Text style={styles.scannerTitle}>Add a Saylo user</Text>
              <Text style={styles.scannerSubtitle}>Point your camera at their profile QR code</Text>
            </View>
            <View style={styles.scannerCloseButton} />
          </View>

          <View style={styles.scannerCameraFrame}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={hasScannedQr ? undefined : handleProfileQrScanned}
            />
            <View style={styles.scannerCorners} pointerEvents="none">
              <View style={[styles.corner, styles.cornerTopLeft]} />
              <View style={[styles.corner, styles.cornerTopRight]} />
              <View style={[styles.corner, styles.cornerBottomLeft]} />
              <View style={[styles.corner, styles.cornerBottomRight]} />
            </View>
            {isAddingScannedUser && (
              <View style={styles.scannerLoading}>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.scannerLoadingText}>Adding user…</Text>
              </View>
            )}
          </View>

          <Text style={styles.scannerHint}>Only Saylo profile QR codes can be added here.</Text>
        </View>
      </Modal>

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

      {/* Single Saved Story Viewer */}
      {viewingSavedStory && (
        <StoryViewerModal
          visible={!!viewingSavedStory}
          story={viewingSavedStory}
          onClose={() => setViewingSavedStory(null)}
          onToggleSaveStory={async () => {
            const updated = await getSavedStories();
            setSavedStoriesList(updated);
          }}
        />
      )}

      {/* Edit Profile Modal */}
      <Modal
        transparent
        animationType="fade"
        visible={editProfileModalVisible}
        onRequestClose={() => setEditProfileModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setEditProfileModalVisible(false)}
          />
          <View
            style={[
              styles.qrCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
                borderWidth: isDark ? 1 : 0,
                alignItems: 'stretch',
              },
            ]}>
            <Text style={[styles.qrTitle, { color: colors.text, marginBottom: 14, textAlign: 'center' }]}>
              Edit Profile
            </Text>

            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 4 }}>
              Display Name
            </Text>
            <TextInput
              style={{
                backgroundColor: colors.inputBg,
                color: colors.text,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 10,
                marginBottom: 10,
                fontSize: 14,
              }}
              value={editName}
              onChangeText={setEditName}
              placeholder="Your name"
              placeholderTextColor={colors.textSecondary}
            />

            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 4 }}>
              Handle
            </Text>
            <TextInput
              style={{
                backgroundColor: colors.inputBg,
                color: colors.text,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 10,
                marginBottom: 10,
                fontSize: 14,
              }}
              value={editHandle}
              onChangeText={setEditHandle}
              placeholder="@username"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
            />

            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 4 }}>
              Bio
            </Text>
            <TextInput
              style={{
                backgroundColor: colors.inputBg,
                color: colors.text,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 10,
                marginBottom: 10,
                fontSize: 14,
                minHeight: 64,
                textAlignVertical: 'top',
              }}
              value={editBio}
              onChangeText={setEditBio}
              placeholder="Tell people about yourself..."
              placeholderTextColor={colors.textSecondary}
              multiline
            />

            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary, marginBottom: 4 }}>
              Phone Number
            </Text>
            <TextInput
              style={{
                backgroundColor: colors.inputBg,
                color: colors.text,
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 10,
                marginBottom: 16,
                fontSize: 14,
              }}
              value={editPhone}
              onChangeText={setEditPhone}
              placeholder="+234..."
              placeholderTextColor={colors.textSecondary}
              keyboardType="phone-pad"
            />

            <Pressable
              style={[styles.qrDoneButton, { backgroundColor: colors.pillBtnBg, opacity: isSavingProfile ? 0.6 : 1 }]}
              onPress={() => void handleSaveProfile()}
              disabled={isSavingProfile}>
              {isSavingProfile ? (
                <ActivityIndicator size="small" color={colors.pillBtnText} />
              ) : (
                <Text style={[styles.qrDoneText, { color: colors.pillBtnText }]}>Save Changes</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Privacy & Security Modal */}
      <Modal
        transparent
        animationType="fade"
        visible={privacyModalVisible}
        onRequestClose={() => setPrivacyModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setPrivacyModalVisible(false)}
          />
          <View
            style={[
              styles.qrCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.cardBorder,
                borderWidth: isDark ? 1 : 0,
                alignItems: 'stretch',
              },
            ]}>
            <Text style={[styles.qrTitle, { color: colors.text, marginBottom: 14, textAlign: 'center' }]}>
              Privacy & Security
            </Text>

            <View style={styles.menuRow}>
              <Text style={[styles.menuText, { color: colors.text }]}>Read Receipts</Text>
              <Switch
                value={readReceiptsEnabled}
                onValueChange={(val) => {
                  setReadReceiptsEnabled(val);
                  AsyncStorage.setItem('@saylo_read_receipts_enabled', String(val)).catch(() => {});
                }}
                trackColor={{ false: isDark ? '#334155' : '#E2E8F0', true: colors.pillBtnBg }}
                thumbColor={isDark ? colors.pillBtnText : '#FFFFFF'}
              />
            </View>

            <View style={[styles.rowDivider, { backgroundColor: colors.cardBorder }]} />

            <View style={styles.menuRow}>
              <Text style={[styles.menuText, { color: colors.text }]}>Show Online Status</Text>
              <Switch
                value={showOnlineStatus}
                onValueChange={(val) => {
                  setShowOnlineStatus(val);
                  AsyncStorage.setItem('@saylo_show_online_status', String(val)).catch(() => {});
                }}
                trackColor={{ false: isDark ? '#334155' : '#E2E8F0', true: colors.pillBtnBg }}
                thumbColor={isDark ? colors.pillBtnText : '#FFFFFF'}
              />
            </View>

            <Pressable
              style={[styles.qrDoneButton, { backgroundColor: colors.pillBtnBg, marginTop: 16 }]}
              onPress={() => setPrivacyModalVisible(false)}>
              <Text style={[styles.qrDoneText, { color: colors.pillBtnText }]}>Done</Text>
            </Pressable>
          </View>
        </View>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  screenTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  circleButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  scrollArea: {
    flex: 1,
    marginTop: 6,
  },
  scrollContent: {
    paddingTop: 8,
  },
  heroSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  avatarHalo: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 12,
  },
  avatarImage: {
    width: 90,
    height: 90,
    borderRadius: 45,
    resizeMode: 'cover',
  },
  avatarPlaceholder: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  userName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 2,
  },
  userHandle: {
    fontSize: 13.5,
    fontWeight: '500',
    color: '#94A3B8',
    marginBottom: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    gap: 6,
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 18,
  },
  statCol: {
    alignItems: 'center',
    flex: 1,
  },
  statNumber: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  statLabel: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#94A3B8',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 26,
    backgroundColor: '#E2E8F0',
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1.2,
    borderColor: '#F1F5F9',
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 14,
    ...Platform.select({
      web: {
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.03,
        shadowRadius: 8,
        elevation: 1,
      },
    }),
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  menuIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  menuText: {
    flex: 1,
    fontSize: 14.5,
    fontWeight: '600',
    color: '#0F172A',
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F1F5F9',
    marginLeft: 48,
  },
  logoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#FEE2E2',
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  logoutCardPressed: {
    backgroundColor: '#FEF2F2',
  },
  logoutCardPressedDark: {
    backgroundColor: '#2A0B0B',
  },
  logoutText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#EF4444',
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
    flexDirection: 'row',
    paddingHorizontal: 18,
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
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(6px)',
      },
    }),
  },
  qrCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    ...Platform.select({
      web: {
        boxShadow: '0 20px 50px rgba(0, 0, 0, 0.2)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 12 },
        shadowOpacity: 0.2,
        shadowRadius: 24,
        elevation: 12,
      },
    }),
  },
  qrAvatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  qrAvatarImg: {
    width: 52,
    height: 52,
    resizeMode: 'contain',
  },
  qrTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
  },
  qrSubtitle: {
    fontSize: 12.5,
    color: '#94A3B8',
    marginBottom: 16,
  },
  qrGraphicBox: {
    padding: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  qrScanButton: {
    width: '100%',
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  qrScanText: {
    fontSize: 14,
    fontWeight: '700',
  },
  qrDoneButton: {
    width: '100%',
    height: 46,
    borderRadius: 23,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrDoneText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  scannerScreen: {
    flex: 1,
    alignItems: 'center',
  },
  scannerHeader: {
    width: '100%',
    paddingHorizontal: 20,
    paddingBottom: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  scannerCloseButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  scannerTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    textAlign: 'center',
  },
  scannerSubtitle: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center',
  },
  scannerCameraFrame: {
    width: '86%',
    maxWidth: 380,
    aspectRatio: 1,
    borderRadius: 28,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#111827',
  },
  scannerCorners: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  corner: {
    position: 'absolute',
    width: 42,
    height: 42,
    borderColor: '#FFFFFF',
  },
  cornerTopLeft: {
    top: 24,
    left: 24,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 10,
  },
  cornerTopRight: {
    top: 24,
    right: 24,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 10,
  },
  cornerBottomLeft: {
    bottom: 24,
    left: 24,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 10,
  },
  cornerBottomRight: {
    bottom: 24,
    right: 24,
    borderBottomWidth: 4,
    borderRightWidth: 4,
    borderBottomRightRadius: 10,
  },
  scannerLoading: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 19, 61, 0.72)',
    gap: 10,
  },
  scannerLoadingText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  scannerHint: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 24,
    paddingHorizontal: 24,
  },
});
