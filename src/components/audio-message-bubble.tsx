import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface AudioMessageBubbleProps {
  uri: string;
  isMe: boolean;
  label?: string;
}

const WAVE_BARS = [8, 16, 12, 20, 14, 22, 10, 18, 15, 22, 12, 16, 9, 19, 13, 10];

export function AudioMessageBubble({ uri, isMe, label }: AudioMessageBubbleProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const togglePlay = () => {
    if (Platform.OS !== 'web' || typeof Audio === 'undefined') {
      return;
    }

    if (!audioRef.current) {
      const audio = new Audio(uri);
      audioRef.current = audio;
      audio.ontimeupdate = () => {
        if (audio.duration && isFinite(audio.duration)) {
          setProgress(audio.currentTime / audio.duration);
        }
      };
      audio.onended = () => {
        setIsPlaying(false);
        setProgress(0);
      };
    }

    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      void audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const accentColor = isMe ? '#FFFFFF' : '#6366F1';
  const mutedBarColor = isMe ? 'rgba(255,255,255,0.35)' : 'rgba(99,102,241,0.28)';

  return (
    <View style={styles.container}>
      <Pressable
        onPress={togglePlay}
        style={[
          styles.playBtn,
          { backgroundColor: isMe ? 'rgba(255,255,255,0.22)' : 'rgba(99,102,241,0.14)' },
        ]}
        accessibilityLabel={isPlaying ? 'Pause voice note' : 'Play voice note'}>
        <Ionicons name={isPlaying ? 'pause' : 'play'} size={16} color={accentColor} />
      </Pressable>

      <View style={styles.waveWrapper}>
        <View style={styles.waveRow}>
          {WAVE_BARS.map((h, i) => {
            const filled = i / WAVE_BARS.length <= progress && progress > 0;
            return (
              <View
                key={i}
                style={[
                  styles.bar,
                  {
                    height: h,
                    backgroundColor: filled ? accentColor : mutedBarColor,
                  },
                ]}
              />
            );
          })}
        </View>
        <Text style={[styles.caption, { color: isMe ? 'rgba(255,255,255,0.8)' : '#64748B' }]}>
          {label || 'Voice message'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 185,
    paddingVertical: 2,
  },
  playBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  waveWrapper: {
    flex: 1,
    gap: 4,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 24,
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
  caption: {
    fontSize: 11,
    fontWeight: '500',
  },
});
