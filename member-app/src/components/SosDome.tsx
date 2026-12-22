import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop, type CircleProps } from 'react-native-svg';
import { colors } from '../constants/theme';

// Animated adds `collapsable`, which browsers reject on an SVG circle.
function RingCircle({ collapsable: _unused, ...props }: CircleProps & { collapsable?: boolean; ref?: React.Ref<Circle> }) {
  return <Circle {...props} />;
}
const AnimatedCircle = Animated.createAnimatedComponent(RingCircle);
const TRACK = 72;
const LENGTH = 2 * Math.PI * TRACK;

/**
 * The look of the round SOS button: a red glass dome floating in a frosted glass ring that fills as it is held.
 * The screen shows through the ring; the middle of the dome stays solid so the label is always readable.
 * `progress` runs 0 to 1 and must not use the native driver (it draws an SVG stroke).
 */
export function SosDome({ size, progress, pressed = false, done = false, children }: {
  size: number; progress: Animated.Value; pressed?: boolean; done?: boolean; children: React.ReactNode;
}) {
  const id = done ? 'glass-done' : 'glass-sos';
  const [light, mid, deep, glow] = done
    ? ['#5DBB82', colors.success, colors.success, '#A9E8C2']
    : ['#F0695E', '#C93A33', '#C4302C', '#FFB4A0'];
  const spill = size * 0.2;
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      {/* Coloured light falling through the glass onto the page. */}
      <Svg width={size + spill * 2} height={size + spill * 2} viewBox="0 0 200 200" style={{ position: 'absolute', left: -spill, top: -spill * 0.45 }}>
        <Defs>
          <RadialGradient id={`${id}-cast`} cx="50%" cy="50%" r="50%">
            <Stop offset="0.45" stopColor={mid} stopOpacity={0.42} />
            <Stop offset="0.75" stopColor={mid} stopOpacity={0.13} />
            <Stop offset="1" stopColor={mid} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={100} cy={100} r={98} fill={`url(#${id}-cast)`} />
      </Svg>
      <Svg width={size} height={size} viewBox="0 0 160 160" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`${id}-ring`} x1="0.15" y1="0" x2="0.85" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.85} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.3} />
            <Stop offset="1" stopColor={colors.lavender} stopOpacity={0.55} />
          </LinearGradient>
          <LinearGradient id={`${id}-rim`} x1="0.15" y1="0" x2="0.85" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={1} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.35} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.95} />
          </LinearGradient>
        </Defs>
        <Circle cx={80} cy={80} r={78.5} fill={`url(#${id}-ring)`} stroke={`url(#${id}-rim)`} strokeWidth={2} />
        <AnimatedCircle
          cx={80} cy={80} r={TRACK} fill="none" stroke={done ? colors.success : colors.error} strokeWidth={7}
          strokeLinecap="round"
          // The extra gap keeps the round end from showing as a dot while empty.
          strokeDasharray={[LENGTH, LENGTH + 20]}
          strokeDashoffset={progress.interpolate({ inputRange: [0, 1], outputRange: [LENGTH + 8, 0] })}
          transform="rotate(-90 80 80)"
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, pressed && styles.squashed]}>
        <Svg width={size} height={size} viewBox="0 0 160 160" style={StyleSheet.absoluteFill}>
          <Defs>
            <RadialGradient id={`${id}-body`} cx="50%" cy="46%" r="54%">
              <Stop offset="0" stopColor={mid} stopOpacity={0.98} />
              <Stop offset="0.62" stopColor={deep} stopOpacity={0.94} />
              <Stop offset="0.88" stopColor={light} stopOpacity={0.8} />
              <Stop offset="1" stopColor={glow} stopOpacity={0.7} />
            </RadialGradient>
            <LinearGradient id={`${id}-gloss`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.62} />
              <Stop offset="0.9" stopColor="#FFFFFF" stopOpacity={0} />
            </LinearGradient>
            <RadialGradient id={`${id}-bounce`} cx="50%" cy="100%" r="60%">
              <Stop offset="0" stopColor={glow} stopOpacity={0.9} />
              <Stop offset="1" stopColor={glow} stopOpacity={0} />
            </RadialGradient>
            <LinearGradient id={`${id}-edge`} x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.95} />
              <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity={0.15} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.75} />
            </LinearGradient>
          </Defs>
          <Circle cx={80} cy={80} r={62} fill={`url(#${id}-body)`} />
          {/* Light gathers at the bottom of the glass and shines off the top. */}
          <Path d="M28 104 a57 57 0 0 0 104 0 a66 42 0 0 1 -104 0" fill={`url(#${id}-bounce)`} />
          <Path d="M29 62 a54 54 0 0 1 102 0 a70 34 0 0 0 -102 0" fill={`url(#${id}-gloss)`} />
          <Circle cx={80} cy={80} r={61.2} fill="none" stroke={`url(#${id}-edge)`} strokeWidth={1.8} />
        </Svg>
        <View style={styles.face}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  squashed: { transform: [{ scale: 0.94 }] },
  face: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
