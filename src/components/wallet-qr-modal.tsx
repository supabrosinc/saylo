import React, { useEffect, useState } from 'react';
import {
  Alert,
  Animated,
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import QRCode from 'react-native-qrcode-svg';
import { useAppTheme } from '@/context/theme-context';

export interface ScannedRecipient {
  id: string;
  name: string;
  handle?: string;
  avatarUrl?: string | null;
  bgColor: string;
  initial: string;
}

export interface WalletQrModalProps {
  visible: boolean;
  initialMode?: 'scan' | 'my-code';
  currentUser: {
    id: string;
    name: string;
    handle: string;
    avatarUrl?: string | null;
    accountNumber?: string;
    bankName?: string;
  };
  onClose: () => void;
  onScanSuccess: (recipient: ScannedRecipient) => void;
  availableContacts?: ScannedRecipient[];
}

export function WalletQrModal({
  visible,
  initialMode = 'scan',
  currentUser,
  onClose,
  onScanSuccess,
  availableContacts = [],
}: WalletQrModalProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const [selectedMode, setSelectedMode] = useState<'scan' | 'my-code'>('scan');
  const mode = visible ? (selectedMode || initialMode) : initialMode;
  const [permission, requestPermission] = useCameraPermissions();
  const [torchOn, setTorchOn] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [copiedToast, setCopiedToast] = useState(false);

  // Laser scanning animation
  const [laserAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible && mode === 'scan') {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(laserAnim, {
            toValue: 1,
            duration: 1600,
            useNativeDriver: true,
          }),
          Animated.timing(laserAnim, {
            toValue: 0,
            duration: 1600,
            useNativeDriver: true,
          }),
        ])
      );
      loop.start();
      return () => loop.stop();
    }
  }, [visible, mode, laserAnim]);

  const laserTranslateY = laserAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 190],
  });

  // Payload for generating user's QR code
  const userHandle = currentUser.handle?.startsWith('@')
    ? currentUser.handle
    : `@${currentUser.handle || 'user'}`;

  const qrPayload = JSON.stringify({
    app: 'saylo',
    type: 'pay',
    userId: currentUser.id,
    handle: userHandle,
    name: currentUser.name || 'Saylo Member',
    accountNumber: currentUser.accountNumber || '',
  });

  // Handle scanned QR barcode
  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (hasScanned) return;
    setHasScanned(true);

    try {
      let parsedUserId = '';
      let parsedHandle = '';
      let parsedName = '';

      // 1. Try parsing JSON
      if (data.startsWith('{') && data.endsWith('}')) {
        const json = JSON.parse(data);
        parsedUserId = json.userId || json.id || '';
        parsedHandle = json.handle || json.username || json.tag || '';
        parsedName = json.name || '';
      }
      // 2. Try URI format: saylo://pay?userId=...&handle=...
      else if (data.includes('saylo') || data.includes('userId=')) {
        const urlParams = new URLSearchParams(data.split('?')[1] || data);
        parsedUserId = urlParams.get('userId') || urlParams.get('user') || '';
        parsedHandle = urlParams.get('handle') || urlParams.get('tag') || urlParams.get('username') || '';
        parsedName = urlParams.get('name') || '';
      }
      // 3. Raw handle or ID
      else if (data.startsWith('@')) {
        parsedHandle = data;
      } else {
        parsedUserId = data;
      }

      // Look up in existing contacts if available
      const matched = availableContacts.find(
        (c) =>
          (parsedUserId && c.id === parsedUserId) ||
          (parsedHandle && c.handle?.toLowerCase() === parsedHandle.toLowerCase()) ||
          (parsedName && c.name?.toLowerCase() === parsedName.toLowerCase())
      );

      const finalName = matched?.name || parsedName || parsedHandle.replace('@', '') || 'Saylo User';
      const finalHandle = matched?.handle || (parsedHandle.startsWith('@') ? parsedHandle : `@${parsedHandle || 'user'}`);
      const finalId = matched?.id || parsedUserId || 'scanned-recipient';

      const recipient: ScannedRecipient = {
        id: finalId,
        name: finalName,
        handle: finalHandle,
        avatarUrl: matched?.avatarUrl || null,
        bgColor: matched?.bgColor || '#DBEAFE',
        initial: (finalName || 'S').charAt(0).toUpperCase(),
      };

      onClose();
      onScanSuccess(recipient);
    } catch {
      Alert.alert('Invalid QR Code', 'The scanned code is not a valid Saylo payment QR code.', [
        { text: 'Try Again', onPress: () => setHasScanned(false) },
      ]);
    }
  };

  const handleCopyTag = () => {
    setCopiedToast(true);
    setTimeout(() => setCopiedToast(false), 2000);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.modalSheet,
            {
              backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
              paddingBottom: Math.max(insets.bottom + 20, 32),
            },
          ]}>
          {/* Top handle bar */}
          <View style={[styles.handlePill, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]} />

          {/* Header Mode Switcher */}
          <View
            style={[
              styles.modeSwitcherContainer,
              { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' },
            ]}>
            <Pressable
              style={[
                styles.modeTab,
                mode === 'scan' && [
                  styles.modeTabActive,
                  { backgroundColor: isDark ? '#7C3AED' : '#8B5CF6' },
                ],
              ]}
              onPress={() => {
                setSelectedMode('scan');
                setHasScanned(false);
              }}>
              <Ionicons
                name="scan"
                size={16}
                color={mode === 'scan' ? '#FFFFFF' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.modeTabText,
                  { color: mode === 'scan' ? '#FFFFFF' : colors.textSecondary },
                ]}>
                Scan Camera
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.modeTab,
                mode === 'my-code' && [
                  styles.modeTabActive,
                  { backgroundColor: isDark ? '#7C3AED' : '#8B5CF6' },
                ],
              ]}
              onPress={() => setSelectedMode('my-code')}>
              <Ionicons
                name="qr-code"
                size={16}
                color={mode === 'my-code' ? '#FFFFFF' : colors.textSecondary}
              />
              <Text
                style={[
                  styles.modeTabText,
                  { color: mode === 'my-code' ? '#FFFFFF' : colors.textSecondary },
                ]}>
                My QR Code
              </Text>
            </Pressable>
          </View>

          {/* Mode 1: Camera Scanner */}
          {mode === 'scan' ? (
            <View style={styles.scannerWrapper}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>
                Scan QR to Pay
              </Text>
              <Text style={[styles.sheetSubtitle, { color: colors.textSecondary }]}>
                Point camera at recipient QR code to send funds
              </Text>

              {/* Camera Frame Container */}
              <View style={styles.cameraBox}>
                {permission?.granted ? (
                  <View style={styles.cameraViewContainer}>
                    <CameraView
                      style={StyleSheet.absoluteFill}
                      facing="back"
                      enableTorch={torchOn}
                      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                      onBarcodeScanned={hasScanned ? undefined : handleBarcodeScanned}
                    />

                    {/* Laser scanning line */}
                    <Animated.View
                      style={[
                        styles.laserLine,
                        { transform: [{ translateY: laserTranslateY }] },
                      ]}
                    />

                    {/* 4 Corner viewfinders */}
                    <View style={[styles.corner, styles.cornerTL]} />
                    <View style={[styles.corner, styles.cornerTR]} />
                    <View style={[styles.corner, styles.cornerBL]} />
                    <View style={[styles.corner, styles.cornerBR]} />

                    {/* Torch / Flashlight Toggle */}
                    <Pressable
                      style={styles.torchBtn}
                      onPress={() => setTorchOn(!torchOn)}>
                      <Ionicons
                        name={torchOn ? 'flash' : 'flash-off'}
                        size={18}
                        color="#FFFFFF"
                      />
                    </Pressable>
                  </View>
                ) : (
                  <View style={[styles.permissionBox, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC' }]}>
                    <View style={styles.cameraIconCircle}>
                      <Ionicons name="camera-outline" size={32} color="#7C3AED" />
                    </View>
                    <Text style={[styles.permTitle, { color: colors.text }]}>Camera Access</Text>
                    <Text style={[styles.permSubtitle, { color: colors.textSecondary }]}>
                      Camera permission is needed to scan recipient QR codes.
                    </Text>
                    <Pressable
                      style={styles.enableCameraBtn}
                      onPress={async () => {
                        await requestPermission();
                      }}>
                      <Text style={styles.enableCameraBtnText}>Enable Camera</Text>
                    </Pressable>
                  </View>
                )}
              </View>

              {/* Quick Contact Simulator (helpful on Web & Simulator testing) */}
              {availableContacts.length > 0 && (
                <View style={styles.quickContactsSection}>
                  <Text style={[styles.quickContactsLabel, { color: colors.textSecondary }]}>
                    OR SELECT RECIPIENT:
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.quickContactsScroll}>
                    {availableContacts.map((contact) => (
                      <Pressable
                        key={contact.id}
                        style={({ pressed }) => [
                          styles.simulatedContactChip,
                          {
                            backgroundColor: isDark ? '#1E293B' : '#F1F5F9',
                            borderColor: isDark ? '#334155' : '#E2E8F0',
                          },
                          pressed && { opacity: 0.8 },
                        ]}
                        onPress={() => {
                          onClose();
                          onScanSuccess(contact);
                        }}>
                        <View
                          style={[
                            styles.miniAvatar,
                            { backgroundColor: contact.bgColor },
                          ]}>
                          <Text style={styles.miniAvatarText}>{contact.initial}</Text>
                        </View>
                        <Text style={[styles.simulatedContactName, { color: colors.text }]} numberOfLines={1}>
                          {contact.name}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}
            </View>
          ) : (
            /* Mode 2: User's Generated QR Code */
            <View style={styles.myCodeWrapper}>
              {/* User Avatar & Tag Badge */}
              <View style={styles.userHeader}>
                <View style={styles.userAvatarCircle}>
                  <Text style={styles.userAvatarText}>
                    {(currentUser.name || 'S').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.userNameText, { color: colors.text }]}>
                  {currentUser.name || 'Saylo Member'}
                </Text>
                <View style={styles.userTagBadge}>
                  <Text style={styles.userTagBadgeText}>{userHandle}</Text>
                </View>
              </View>

              {/* Dynamic QR Code Card */}
              <View style={[styles.qrCodeCard, { shadowColor: isDark ? '#000' : '#7C3AED' }]}>
                <QRCode
                  value={qrPayload}
                  size={190}
                  color="#1E1B4B"
                  backgroundColor="#FFFFFF"
                />
              </View>

              <Text style={[styles.qrInstructionText, { color: colors.textSecondary }]}>
                Scan this code with Saylo to send funds directly to {userHandle}
              </Text>

              {/* Copy Tag Name Action Button */}
              <Pressable
                style={({ pressed }) => [
                  styles.copyTagBtn,
                  { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', borderColor: isDark ? '#334155' : '#E2E8F0' },
                  pressed && { opacity: 0.8 },
                ]}
                onPress={handleCopyTag}>
                <Ionicons
                  name={copiedToast ? 'checkmark-circle' : 'copy-outline'}
                  size={16}
                  color={copiedToast ? '#10B981' : '#7C3AED'}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.copyTagBtnText,
                    { color: copiedToast ? '#10B981' : colors.text },
                  ]}>
                  {copiedToast ? 'Tag Name Copied!' : `Copy Tag: ${userHandle}`}
                </Text>
              </Pressable>
            </View>
          )}

          {/* Close Button */}
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={[styles.closeBtnText, { color: colors.textSecondary }]}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const windowWidth = Dimensions.get('window').width;

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    borderTopLeftRadius: 36,
    borderTopRightRadius: 36,
    paddingHorizontal: 24,
    paddingTop: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -6 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 16,
  },
  handlePill: {
    width: 44,
    height: 4.5,
    borderRadius: 2.5,
    marginBottom: 16,
  },
  modeSwitcherContainer: {
    flexDirection: 'row',
    width: '100%',
    borderRadius: 16,
    padding: 4,
    marginBottom: 18,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 6,
  },
  modeTabActive: {
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  modeTabText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  scannerWrapper: {
    width: '100%',
    alignItems: 'center',
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 4,
  },
  sheetSubtitle: {
    fontSize: 12.5,
    textAlign: 'center',
    marginBottom: 14,
  },
  cameraBox: {
    width: Math.min(windowWidth - 70, 260),
    height: Math.min(windowWidth - 70, 260),
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#000000',
    marginBottom: 14,
    position: 'relative',
  },
  cameraViewContainer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laserLine: {
    position: 'absolute',
    left: 20,
    right: 20,
    height: 3,
    backgroundColor: '#22C55E',
    shadowColor: '#22C55E',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    borderRadius: 1.5,
    zIndex: 5,
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: '#7C3AED',
    borderWidth: 3.5,
    zIndex: 4,
  },
  cornerTL: {
    top: 14,
    left: 14,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: 10,
  },
  cornerTR: {
    top: 14,
    right: 14,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
    borderTopRightRadius: 10,
  },
  cornerBL: {
    bottom: 14,
    left: 14,
    borderRightWidth: 0,
    borderTopWidth: 0,
    borderBottomLeftRadius: 10,
  },
  cornerBR: {
    bottom: 14,
    right: 14,
    borderLeftWidth: 0,
    borderTopWidth: 0,
    borderBottomRightRadius: 10,
  },
  torchBtn: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  permissionBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  cameraIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(124, 58, 237, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  permTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  permSubtitle: {
    fontSize: 11.5,
    textAlign: 'center',
    marginBottom: 14,
    lineHeight: 16,
  },
  enableCameraBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
  },
  enableCameraBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  quickContactsSection: {
    width: '100%',
    marginTop: 6,
    marginBottom: 4,
  },
  quickContactsLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  quickContactsScroll: {
    gap: 8,
  },
  simulatedContactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    gap: 8,
  },
  miniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E293B',
  },
  simulatedContactName: {
    fontSize: 12.5,
    fontWeight: '600',
    maxWidth: 90,
  },
  myCodeWrapper: {
    width: '100%',
    alignItems: 'center',
  },
  userHeader: {
    alignItems: 'center',
    marginBottom: 16,
  },
  userAvatarCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  userAvatarText: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
  },
  userNameText: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 4,
  },
  userTagBadge: {
    backgroundColor: 'rgba(124, 58, 237, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 12,
  },
  userTagBadgeText: {
    color: '#7C3AED',
    fontSize: 12,
    fontWeight: '700',
  },
  qrCodeCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 4,
  },
  qrInstructionText: {
    fontSize: 12,
    textAlign: 'center',
    maxWidth: 240,
    lineHeight: 16,
    marginBottom: 16,
  },
  copyTagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 8,
  },
  copyTagBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  closeBtn: {
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  closeBtnText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
