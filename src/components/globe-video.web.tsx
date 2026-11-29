import React, { useRef, useEffect } from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';

interface GlobeVideoProps {
  style?: StyleProp<ViewStyle>;
}

export function GlobeVideo({ style }: GlobeVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().catch(() => {});
    }
  }, []);

  return (
    <View style={[styles.backgroundVideo, style]}>
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          border: 'none',
          outline: 'none',
        }}>
        <source src="/videos/rotating-globe.mp4?v=1052" type="video/mp4" />
      </video>
    </View>
  );
}

const styles = StyleSheet.create({
  backgroundVideo: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
});
