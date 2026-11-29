import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  Image,
  TextInput,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { showAlert } from '@/utils/clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';

interface CreateStoryModalProps {
  visible: boolean;
  mediaUri: string | null;
  mediaType: 'image' | 'video' | 'gradient';
  onClose: () => void;
  onPublish: (caption: string, gradientColors?: [string, string]) => void;
}

const GRADIENT_PRESETS: [string, string][] = [
  ['#6366F1', '#8B5CF6'], // Indigo / Purple
  ['#EC4899', '#F43F5E'], // Rose / Red
  ['#0EA5E9', '#10B981'], // Sky / Emerald
  ['#F59E0B', '#EF4444'], // Amber / Warm sunset
  ['#0F172A', '#334155'], // Slate / Dark
];

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

export function CreateStoryModal({
  visible,
  mediaUri,
  mediaType,
  onClose,
  onPublish,
}: CreateStoryModalProps) {
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState('');
  const [selectedGradientIndex, setSelectedGradientIndex] = useState(0);

  if (!visible) return null;

  const isGradient = mediaType === 'gradient' || !mediaUri;
  const currentGradient = GRADIENT_PRESETS[selectedGradientIndex];

  const handleShare = () => {
    if (!caption.trim() && isGradient) {
      showAlert('Caption Required', 'Please type a message or quote for your story.');
      return;
    }
    onPublish(caption.trim(), isGradient ? currentGradient : undefined);
    setCaption('');
  };

  return (
    <Modal
      transparent={false}
      animationType="slide"
      visible={visible}
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Full-bleed Media Preview or Gradient */}
        <View style={styles.mediaContainer}>
          {isGradient ? (
            <LinearGradient
              colors={currentGradient}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          ) : mediaType === 'video' ? (
            <VideoPreview uri={mediaUri!} />
          ) : (
            <Image
              source={{ uri: mediaUri! }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          )}

          {/* Top Controls Overlay */}
          <View
            style={[
              styles.topOverlay,
              { paddingTop: Math.max(insets.top + 10, 20) },
            ]}>
            <Pressable
              style={styles.iconCircle}
              onPress={onClose}
              accessibilityLabel="Cancel story">
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </Pressable>

            <View style={styles.badgePill}>
              <Ionicons
                name={isGradient ? 'color-palette' : mediaType === 'video' ? 'videocam' : 'image'}
                size={14}
                color="#FFFFFF"
                style={{ marginRight: 5 }}
              />
              <Text style={styles.badgeText}>
                {isGradient ? 'Text Story' : mediaType === 'video' ? 'Video Story' : 'Photo Story'}
              </Text>
            </View>

            <View style={{ width: 40 }} />
          </View>

          {/* If Gradient story, center input for writing status */}
          {isGradient ? (
            <View style={styles.gradientCenterBox}>
              <TextInput
                style={styles.gradientBigInput}
                placeholder="What's on your mind?..."
                placeholderTextColor="rgba(255, 255, 255, 0.6)"
                value={caption}
                onChangeText={setCaption}
                multiline
                maxLength={200}
                textAlign="center"
              />

              {/* Gradient selector pills */}
              <View style={styles.gradientPickerRow}>
                {GRADIENT_PRESETS.map((preset, idx) => (
                  <Pressable
                    key={idx}
                    style={[
                      styles.gradientCircle,
                      { backgroundColor: preset[0] },
                      selectedGradientIndex === idx && styles.gradientCircleSelected,
                    ]}
                    onPress={() => setSelectedGradientIndex(idx)}>
                    {selectedGradientIndex === idx ? (
                      <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {/* Bottom Caption & Share Bar */}
          <View
            style={[
              styles.bottomOverlay,
              { paddingBottom: Math.max(insets.bottom + 16, 24) },
            ]}>
            {!isGradient && (
              <View style={styles.captionInputBox}>
                <TextInput
                  style={styles.captionInput}
                  placeholder="Add a caption..."
                  placeholderTextColor="rgba(255, 255, 255, 0.7)"
                  value={caption}
                  onChangeText={setCaption}
                  maxLength={120}
                />
              </View>
            )}

            <Pressable
              style={({ pressed }) => [
                styles.shareButton,
                pressed && styles.shareButtonPressed,
              ]}
              onPress={handleShare}
              accessibilityRole="button"
              accessibilityLabel="Share Story">
              <Text style={styles.shareButtonText}>Share Story</Text>
              <Ionicons
                name="arrow-forward"
                size={18}
                color="#0F172A"
                style={{ marginLeft: 6 }}
              />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  mediaContainer: {
    flex: 1,
    position: 'relative',
    justifyContent: 'space-between',
    backgroundColor: '#000000',
  },
  topOverlay: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    zIndex: 20,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  badgeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  gradientCenterBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  gradientBigInput: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    width: '100%',
    lineHeight: 34,
    marginBottom: 24,
  },
  gradientPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  gradientCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  gradientCircleSelected: {
    transform: [{ scale: 1.15 }],
    borderColor: '#F59E0B',
  },
  bottomOverlay: {
    paddingHorizontal: 20,
    zIndex: 20,
    gap: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    paddingTop: 16,
  },
  captionInputBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 22,
    paddingHorizontal: 18,
    height: 46,
    justifyContent: 'center',
  },
  captionInput: {
    color: '#FFFFFF',
    fontSize: 14.5,
    padding: 0,
  },
  shareButton: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 6,
      },
    }),
  },
  shareButtonPressed: {
    backgroundColor: '#E2E8F0',
    transform: [{ scale: 0.98 }],
  },
  shareButtonText: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 0.2,
  },
});
