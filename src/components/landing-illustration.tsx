import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, {
  Path,
  Rect,
  Circle,
  Defs,
  LinearGradient as SvgLinearGradient,
  Stop,
  G,
} from 'react-native-svg';

interface LandingIllustrationProps {
  width?: number;
  height?: number;
}

export function LandingIllustration({ width = 340, height = 440 }: LandingIllustrationProps) {
  return (
    <View style={[styles.container, { width, height }]}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 340 440"
        fill="none"
        preserveAspectRatio="xMidYMid meet">
        <Defs>
          {/* Subtle background curved glow */}
          <SvgLinearGradient id="bgGlow" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#6C45D1" stopOpacity="0.35" />
            <Stop offset="100%" stopColor="#41249A" stopOpacity="0.05" />
          </SvgLinearGradient>

          {/* Golden outline gradient */}
          <SvgLinearGradient id="goldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FBD668" />
            <Stop offset="100%" stopColor="#E9A825" />
          </SvgLinearGradient>

          {/* Coral accent gradient */}
          <SvgLinearGradient id="coralGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFA177" />
            <Stop offset="100%" stopColor="#EB6941" />
          </SvgLinearGradient>

          {/* Hair gradient */}
          <SvgLinearGradient id="hairGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#E76A36" />
            <Stop offset="100%" stopColor="#B34419" />
          </SvgLinearGradient>

          {/* Yellow sweater gradient */}
          <SvgLinearGradient id="sweaterGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#F5D05B" />
            <Stop offset="100%" stopColor="#E5B530" />
          </SvgLinearGradient>

          {/* Navy pants gradient */}
          <SvgLinearGradient id="pantsGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#252759" />
            <Stop offset="100%" stopColor="#141538" />
          </SvgLinearGradient>

          {/* Bag gradient */}
          <SvgLinearGradient id="bagGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#E77543" />
            <Stop offset="100%" stopColor="#C85324" />
          </SvgLinearGradient>
        </Defs>

        {/* Ambient background curves matching mockup */}
        <Path
          d="M170 10 C270 50, 360 140, 320 280 C290 380, 180 430, 90 410"
          fill="none"
          stroke="url(#bgGlow)"
          strokeWidth="60"
          strokeLinecap="round"
          opacity="0.6"
        />

        {/* Floating Accent: Gold Diamond at Top Right */}
        <G transform="translate(245, 20) rotate(45)">
          <Rect
            x="0"
            y="0"
            width="26"
            height="26"
            rx="5"
            fill="none"
            stroke="url(#goldGrad)"
            strokeWidth="4"
          />
        </G>

        {/* Floating Accent: Coral Square at Bottom Left */}
        <G transform="translate(100, 380) rotate(35)">
          <Rect
            x="0"
            y="0"
            width="22"
            height="22"
            rx="4"
            fill="none"
            stroke="url(#coralGrad)"
            strokeWidth="3.5"
          />
        </G>

        {/* ================= CHARACTER VECTOR ART ================= */}
        <G id="character" transform="translate(25, 45)">
          {/* Back Hair Silhouette */}
          <Path
            d="M95 105 C85 130, 72 170, 48 200 C43 206, 52 216, 60 214 C82 208, 105 185, 115 150 Z"
            fill="#A33A12"
          />

          {/* Body: High-waisted Navy Trousers */}
          {/* Left Leg */}
          <Path
            d="M98 270 L88 395 C87 400, 110 405, 115 395 L125 270 Z"
            fill="url(#pantsGrad)"
          />
          {/* Right Leg */}
          <Path
            d="M125 270 L148 395 C150 402, 175 396, 172 388 L146 270 Z"
            fill="#121331"
          />
          {/* Pelvis & Hips */}
          <Path
            d="M86 200 C86 200, 90 275, 96 275 C108 275, 118 275, 126 275 C136 275, 146 275, 150 270 C154 265, 152 200, 152 200 C138 205, 100 205, 86 200 Z"
            fill="url(#pantsGrad)"
          />
          {/* Trouser Crease line */}
          <Path d="M102 230 L102 380" stroke="#363973" strokeWidth="1.5" strokeLinecap="round" />
          <Path d="M142 245 L158 375" stroke="#252754" strokeWidth="1.5" strokeLinecap="round" />

          {/* Shoes */}
          <Path
            d="M87 395 C82 400, 78 406, 92 408 C105 410, 116 405, 114 397 Z"
            fill="#0F1026"
          />
          <Path
            d="M148 393 C145 398, 145 406, 160 408 C173 409, 178 402, 172 391 Z"
            fill="#090A1A"
          />
          {/* White shoe sole accents */}
          <Path d="M83 406 C92 409, 108 409, 115 404" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />
          <Path d="M147 405 C156 408, 170 408, 176 401" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.9" />

          {/* Crossbody Bag Strap (under arm) */}
          <Path
            d="M106 142 L80 230"
            stroke="url(#bagGrad)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />

          {/* Yellow Sweater Body & Neck */}
          {/* Neck / Turtleneck */}
          <Path
            d="M104 90 C104 84, 118 84, 120 90 L122 110 C114 112, 108 112, 102 110 Z"
            fill="#DFAC24"
          />
          <Path
            d="M101 98 C107 101, 117 101, 123 98"
            stroke="#C99413"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <Path
            d="M102 104 C108 107, 118 107, 124 104"
            stroke="#C99413"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Sweater Torso */}
          <Path
            d="M98 110 C86 122, 85 160, 86 200 C98 206, 140 206, 152 200 C154 165, 146 122, 132 110 C122 113, 108 113, 98 110 Z"
            fill="url(#sweaterGrad)"
          />
          {/* Sweater subtle shade folds */}
          <Path
            d="M90 180 C100 185, 120 185, 146 178"
            stroke="#DFAC24"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Crossbody Orange Bag */}
          <G transform="translate(68, 205)">
            <Rect
              x="0"
              y="0"
              width="36"
              height="30"
              rx="6"
              fill="url(#bagGrad)"
            />
            {/* Bag flap */}
            <Path
              d="M0 6 C0 6, 12 18, 18 18 C24 18, 36 6, 36 6 L36 0 L0 0 Z"
              fill="#D45821"
            />
            {/* Bag gold buckle clasp */}
            <Rect x="15" y="14" width="6" height="8" rx="2" fill="#FCE182" />
          </G>

          {/* Woman's Head & Face (Clean Profile) */}
          {/* Face & Neck Skin Tone */}
          <Path
            d="M110 70 C110 58, 124 55, 128 65 C132 74, 130 82, 126 88 L122 105 L108 105 L110 85 Z"
            fill="#ECC2A0"
          />
          {/* Sleek Profile Jaw / Nose bump */}
          <Path
            d="M125 65 C129 68, 131 73, 128 78 C126 82, 122 84, 118 84"
            fill="#ECC2A0"
          />

          {/* Auburn Flowing Hair (Main Front & Crown) */}
          <Path
            d="M102 65 C102 46, 118 36, 130 44 C138 50, 140 60, 138 72 C134 68, 128 68, 124 72 C120 76, 122 85, 118 90 C112 85, 108 76, 105 85 C98 100, 78 170, 50 195 C46 198, 48 185, 54 170 C66 140, 85 100, 94 78 Z"
            fill="url(#hairGrad)"
          />
          {/* Hair highlight strand */}
          <Path
            d="M122 43 C132 47, 136 55, 134 66"
            stroke="#FFA573"
            strokeWidth="2"
            strokeLinecap="round"
            opacity="0.8"
          />

          {/* Left Arm & Elbow holding phone */}
          <Path
            d="M130 115 C138 125, 146 142, 146 160 C146 172, 136 178, 124 176 L118 168"
            stroke="url(#sweaterGrad)"
            strokeWidth="16"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Right Arm (closer to camera) */}
          <Path
            d="M100 118 C92 135, 96 155, 108 174 L142 178"
            stroke="#DFAC24"
            strokeWidth="15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path
            d="M100 118 C92 135, 96 155, 108 174 L142 178"
            stroke="url(#sweaterGrad)"
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Hands holding smartphone */}
          <Circle cx="145" cy="174" r="6" fill="#ECC2A0" />
          <Circle cx="152" cy="172" r="5.5" fill="#ECC2A0" />

          {/* Smartphone device */}
          <G transform="translate(144, 150) rotate(18)">
            <Rect
              x="0"
              y="0"
              width="14"
              height="26"
              rx="3"
              fill="#222744"
              stroke="#E8EEF8"
              strokeWidth="1.2"
            />
            {/* Screen screen glow */}
            <Rect x="2" y="2" width="10" height="22" rx="1.5" fill="#93B4F5" opacity="0.9" />
          </G>
        </G>

        {/* ================= FLOATING SPEECH / MESSAGE BUBBLE ================= */}
        <G id="speechBubble" transform="translate(160, 130)">
          {/* Shadow */}
          <Rect
            x="2"
            y="6"
            width="148"
            height="56"
            rx="14"
            fill="#1B0F40"
            opacity="0.3"
          />

          {/* Bubble Pointer Tail pointing to phone */}
          <Path
            d="M12 40 L-10 65 L26 48 Z"
            fill="#FFFFFF"
          />

          {/* Main Bubble Card */}
          <Rect
            x="0"
            y="0"
            width="150"
            height="56"
            rx="14"
            fill="#FFFFFF"
          />

          {/* Avatar circle inside bubble */}
          <Circle cx="26" cy="28" r="14" fill="#E8EDF8" />
          {/* Avatar figure inside */}
          <G transform="translate(16, 18)">
            {/* Head */}
            <Circle cx="10" cy="7" r="4.5" fill="#2E3C75" />
            {/* Torso */}
            <Path d="M4 18 C4 13, 7 12, 10 12 C13 12, 16 13, 16 18 Z" fill="#E8AA35" />
            {/* Hair */}
            <Path d="M6 7 C6 4, 14 3, 14 7 C14 8, 12 10, 10 10 C8 10, 6 8, 6 7 Z" fill="#2E3C75" />
          </G>

          {/* Message placeholder lines */}
          {/* Line 1 (long) */}
          <Rect x="48" y="18" width="86" height="5" rx="2.5" fill="#94B0EA" />
          {/* Line 2 (medium) */}
          <Rect x="48" y="27" width="68" height="5" rx="2.5" fill="#BDD0F6" />
          {/* Line 3 (short) */}
          <Rect x="48" y="36" width="46" height="5" rx="2.5" fill="#DCE6FA" />
        </G>
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
});
