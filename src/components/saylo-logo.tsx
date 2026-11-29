import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export function SayloLogo({ size = 64 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="-8 -8 144 144" accessibilityLabel="Saylo logo">
      <Defs>
        <LinearGradient id="sayloMark" x1="0.05" y1="0.05" x2="0.9" y2="0.95">
          <Stop offset="0" stopColor="#2A38FF" /><Stop offset="0.48" stopColor="#4914FF" />
          <Stop offset="1" stopColor="#E522F4" />
        </LinearGradient>
        <LinearGradient id="sayloPanel" x1="0" y1="0" x2="0.9" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" /><Stop offset="1" stopColor="#E7E9FF" />
        </LinearGradient>
      </Defs>
      <Path fill="url(#sayloMark)" stroke="#07187D" strokeWidth="1.6" d="M27 40c0-14 13-24 28-24h42c15 0 26 9 26 22 0 12-11 21-26 23l-16 2 12 5c7 3 12 8 14 15l-17 5c-3-8-12-12-24-13l-20-2C36 71 27 59 27 40Z" />
      <Path fill="url(#sayloPanel)" d="M30 38c0-11 11-19 25-19h42c13 0 22 7 22 18 0 10-9 17-22 19l-25 4-19-2C39 57 30 49 30 38Z" />
      <Circle cx="58" cy="38" r="5.2" fill="#0D125A" /><Circle cx="77" cy="38" r="5.2" fill="#0D125A" /><Circle cx="96" cy="38" r="5.2" fill="#0D125A" />
      <Path fill="url(#sayloMark)" stroke="#07187D" strokeWidth="1.6" d="M19 79c0-9 8-17 18-18l31 5c14 2 26 10 29 21 4 16-9 27-27 27H43l-16 9 5-14c-8-4-13-11-13-20Z" />
      <Path fill="url(#sayloPanel)" d="M25 79c0-6 6-12 13-12l31 5c11 2 20 9 22 17 2 11-8 19-21 19H42l-11 6 3-10c-5-3-9-8-9-15Z" />
      <Path fill="#F4F4FF" stroke="#07187D" strokeWidth="1.5" d="M91 70h20c5 0 9 4 9 9v23c0 6-5 10-11 10H85c-5 0-8-4-8-9V80c0-6 6-10 14-10Z" />
      <Path fill="#FFFFFF" stroke="#07187D" strokeWidth="1.4" d="M100 85h20v14h-20c-5 0-8-3-8-7s3-7 8-7Z" />
      <Circle cx="104" cy="92" r="3.3" fill="url(#sayloMark)" />
      <Rect x="6" y="58" width="15" height="5" rx="2.5" fill="url(#sayloMark)" />
      <Rect x="3" y="68" width="21" height="5" rx="2.5" fill="url(#sayloMark)" />
      <Rect x="10" y="78" width="12" height="5" rx="2.5" fill="url(#sayloMark)" />
    </Svg>
  );
}
