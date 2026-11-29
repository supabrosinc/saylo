import React, { useEffect } from 'react';
import { View, StyleSheet, Platform, Text } from 'react-native';
import Svg, {
  Defs,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
  Stop,
  Circle,
  Path,
  Ellipse,
} from 'react-native-svg';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  withDelay,
  Easing,
  interpolate,
} from 'react-native-reanimated';

import { GlobeVideo } from './globe-video';

export function RotatingGlobe() {
  // Flight progress of the message plane from 0 (Point A) to 1 (Point B)
  const flightProgress = useSharedValue(0);

  // Delivered notification pop-up scale
  const deliveredScale = useSharedValue(0);

  useEffect(() => {
    // Message plane flight animation sequence:
    // Takeoff from Point A -> Fly on arc to Point B -> Message Delivered -> Reset
    flightProgress.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.cubic) }),
        withDelay(1200, withTiming(0, { duration: 0 }))
      ),
      -1,
      false
    );

    // Message delivered pop-up appears when plane lands
    deliveredScale.value = withRepeat(
      withSequence(
        withDelay(3000, withTiming(1, { duration: 300, easing: Easing.out(Easing.back(2)) })),
        withDelay(900, withTiming(0, { duration: 250 })),
        withDelay(200, withTiming(0, { duration: 0 }))
      ),
      -1,
      false
    );
  }, [flightProgress, deliveredScale]);

  // Flight path coordinates: Point A (West) -> Point B (East)
  const P0 = { x: 55, y: 140 }; // Start
  const Pc = { x: 120, y: 35 }; // Apex control point (high arc above globe)
  const P1 = { x: 185, y: 135 }; // Destination

  // Compute quadratic bezier position and angle for the message plane
  const animatedPlaneStyle = useAnimatedStyle(() => {
    const t = flightProgress.value;
    const invT = 1 - t;

    // B(t) = (1-t)^2 P0 + 2(1-t)t Pc + t^2 P1
    const x = invT * invT * P0.x + 2 * invT * t * Pc.x + t * t * P1.x;
    const y = invT * invT * P0.y + 2 * invT * t * Pc.y + t * t * P1.y;

    // Tangent derivative: B'(t) = 2(1-t)(Pc - P0) + 2t(P1 - Pc)
    const dx = 2 * invT * (Pc.x - P0.x) + 2 * t * (P1.x - Pc.x);
    const dy = 2 * invT * (Pc.y - P0.y) + 2 * t * (P1.y - Pc.y);
    const angleRad = Math.atan2(dy, dx);
    const angleDeg = (angleRad * 180) / Math.PI;

    // Banking scale for depth
    const scale = interpolate(t, [0, 0.5, 1], [0.85, 1.25, 0.95]);

    return {
      transform: [
        { translateX: x - 16 },
        { translateY: y - 16 },
        { rotate: `${angleDeg}deg` },
        { scale },
      ],
    };
  });

  // Animated delivered pop-up badge style
  const animatedDeliveredStyle = useAnimatedStyle(() => ({
    transform: [{ scale: deliveredScale.value }],
    opacity: deliveredScale.value,
  }));

  return (
    <View style={styles.container}>
      {/* Caustic light glow under the globe matching the crystal earth aesthetic */}
      <View style={styles.causticsGlow} pointerEvents="none" />

      {/* Main Glass Sphere with the user's video of the rotating globe */}
      <View style={styles.sphereContainer}>
        {/* The rotating globe MP4 video */}
        <GlobeVideo />

        {/* Glass Specular Highlights & 3D Shading Overlay */}
        <Svg width={240} height={240} viewBox="0 0 240 240" style={styles.overlaySvg} pointerEvents="none">
          <Defs>
            {/* 3D Sphere Edge Vignette */}
            <SvgRadialGradient id="edgeShadow" cx="50%" cy="50%" r="50%">
              <Stop offset="82%" stopColor="#0369A1" stopOpacity="0" />
              <Stop offset="98%" stopColor="#0284C7" stopOpacity="0.35" />
              <Stop offset="100%" stopColor="#0F172A" stopOpacity="0.55" />
            </SvgRadialGradient>

            {/* Top-Left Specular Glass Reflection */}
            <SvgLinearGradient id="glassGlare" x1="0%" y1="0%" x2="100%" y2="100%">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.75" />
              <Stop offset="40%" stopColor="#FFFFFF" stopOpacity="0.25" />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </SvgLinearGradient>
          </Defs>

          {/* Spherical Rim Shadow for 3D depth */}
          <Circle cx="120" cy="120" r="116" fill="url(#edgeShadow)" />

          {/* Glass Crescent Specular Glare */}
          <Ellipse
            cx="85"
            cy="65"
            rx="55"
            ry="25"
            transform="rotate(-25 85 65)"
            fill="url(#glassGlare)"
          />

          {/* Outer Glass Rim */}
          <Circle
            cx="120"
            cy="120"
            r="116"
            fill="none"
            stroke="rgba(255, 255, 255, 0.75)"
            strokeWidth="2.5"
          />
        </Svg>
      </View>

      {/* Flight Arc and Beacons Layer */}
      <View style={styles.flightLayer} pointerEvents="none">
        <Svg width={240} height={240} viewBox="0 0 240 240" style={styles.flightSvg}>
          <Defs>
            <SvgLinearGradient id="arcGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#0284C7" stopOpacity="0.8" />
              <Stop offset="50%" stopColor="#00E5FF" stopOpacity="1" />
              <Stop offset="100%" stopColor="#38BDF8" stopOpacity="0.9" />
            </SvgLinearGradient>
          </Defs>

          {/* Glowing Flight Path Arc from Point A to Point B */}
          <Path
            d="M 55 140 Q 120 35 185 135"
            fill="none"
            stroke="url(#arcGradient)"
            strokeWidth="2.5"
            strokeDasharray="5 4"
            strokeLinecap="round"
          />

          {/* Point A Marker (Origin) */}
          <Circle cx="55" cy="140" r="5" fill="#00E5FF" />
          <Circle cx="55" cy="140" r="9" fill="none" stroke="#00E5FF" strokeWidth="1.5" opacity="0.6" />

          {/* Point B Marker (Destination) */}
          <Circle cx="185" cy="135" r="5" fill="#0284C7" />
          <Circle cx="185" cy="135" r="9" fill="none" stroke="#0284C7" strokeWidth="1.5" opacity="0.6" />
        </Svg>
      </View>

      {/* Animated Message Plane (Paper Airplane) traveling along the flight arc */}
      <Animated.View style={[styles.planeContainer, animatedPlaneStyle]} pointerEvents="none">
        <Svg width={34} height={34} viewBox="0 0 32 32">
          {/* Paper airplane body */}
          <Path
            d="M 4 16 L 28 4 L 18 28 L 14 18 Z"
            fill="#FFFFFF"
            stroke="#0284C7"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {/* Fold crease */}
          <Path
            d="M 28 4 L 14 18"
            stroke="#94A3B8"
            strokeWidth="1.2"
          />
          {/* Shadow underside */}
          <Path
            d="M 14 18 L 18 28 L 20 20 Z"
            fill="#CBD5E1"
          />
        </Svg>
      </Animated.View>

      {/* Delivered Message Pop-up Badge at Destination */}
      <Animated.View style={[styles.deliveredBadge, animatedDeliveredStyle]} pointerEvents="none">
        <View style={styles.deliveredInner}>
          <Text style={styles.deliveredCheck}>✓</Text>
          <Text style={styles.deliveredText}>Delivered</Text>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 280,
    height: 280,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginVertical: 14,
  },
  causticsGlow: {
    position: 'absolute',
    bottom: -15,
    width: 260,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(56, 189, 248, 0.28)',
    transform: [{ scaleX: 1.2 }],
  },
  sphereContainer: {
    width: 240,
    height: 240,
    borderRadius: 120,
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#021024',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        boxShadow:
          '0 20px 45px rgba(2, 132, 199, 0.28), 0 0 0 1px rgba(255, 255, 255, 0.95)',
      },
      default: {
        shadowColor: '#0284C7',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.35,
        shadowRadius: 25,
        elevation: 12,
      },
    }),
  },
  overlaySvg: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 240,
    height: 240,
    zIndex: 10,
  },
  flightLayer: {
    position: 'absolute',
    top: 20,
    left: 20,
    width: 240,
    height: 240,
    zIndex: 20,
  },
  flightSvg: {
    width: 240,
    height: 240,
  },
  planeContainer: {
    position: 'absolute',
    top: 20,
    left: 20,
    width: 34,
    height: 34,
    zIndex: 30,
  },
  deliveredBadge: {
    position: 'absolute',
    top: 155,
    right: 25,
    zIndex: 40,
  },
  deliveredInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0284C7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    ...Platform.select({
      web: {
        boxShadow: '0 6px 16px rgba(2, 132, 199, 0.45)',
      },
      default: {
        shadowColor: '#0284C7',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.4,
        shadowRadius: 8,
        elevation: 6,
      },
    }),
  },
  deliveredCheck: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  deliveredText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 11,
    letterSpacing: 0.3,
  },
});
