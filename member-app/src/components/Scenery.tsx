import React, { useEffect, useMemo } from 'react';
import { Animated, Platform, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useIsFocused } from 'expo-router';
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { radius } from '../constants/theme';
import { driftAcross, keepWindBlowing } from '../lib/wind';
import { Cloud, CloudPaint, CloudPuffs, type CloudShape } from './Clouds';
import { Mascot, useReduceMotion, type MascotHandle, type MascotMood } from './Mascot';

export type SceneTone = 'dawn' | 'alert';

const SKY = {
  dawn: { top: '#E3D3FF', middle: '#FFDDCB', tints: ['#F3E6FF', '#FFEBE1'] },
  alert: { top: '#FFC4B8', middle: '#FFD3C6', tints: ['#FFE3DC', '#FFEBE3'] },
} as const;
// Drawn for a 390-wide screen. Bigger clouds feel closer, so they pass a little faster.
const SKY_CLOUDS: { shape: CloudShape; x: number; y: number; width: number; tint: 0 | 1; laps: number }[] = [
  { shape: 'small', x: -58, y: 104, width: 150, tint: 1, laps: 4 },
  { shape: 'back', x: 292, y: 128, width: 156, tint: 0, laps: 5 },
  { shape: 'right', x: -72, y: 262, width: 148, tint: 0, laps: 4 },
  { shape: 'left', x: 306, y: 316, width: 150, tint: 1, laps: 5 },
  { shape: 'small', x: -44, y: 424, width: 126, tint: 1, laps: 3 },
  { shape: 'small', x: 300, y: 474, width: 118, tint: 0, laps: 3 },
];

/** Fluffy clouds drifting slowly through a soft sky behind a whole screen. Content scrolls over it. */
export function CloudBackdrop({ tone = 'dawn' }: { tone?: SceneTone }) {
  const sky = SKY[tone];
  const window = useWindowDimensions();
  // On a wide browser window the app sits in a phone-sized frame.
  const span = Platform.OS === 'web' && window.width > 480 ? 380 : window.width;
  const scale = span / 390;
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const moving = focused && !reduceMotion;
  useEffect(() => (moving ? keepWindBlowing() : undefined), [moving]);
  const clouds = useMemo(() => SKY_CLOUDS.map((c) => ({
    ...c, width: c.width * scale, left: c.x * scale, drift: driftAcross(c.x * scale, c.width * scale, span, c.laps),
  })), [scale, span]);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sky]}>
      <Svg width="100%" height={600 * scale} viewBox="0 0 390 600" preserveAspectRatio="none">
        <Defs>
          {/* White clouds need a little colour behind them; it fades into the page further down. */}
          <LinearGradient id={`sky-${tone}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={sky.top} stopOpacity={0.75} />
            <Stop offset="0.5" stopColor={sky.middle} stopOpacity={0.75} />
            <Stop offset="1" stopColor={sky.middle} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Path d="M0 0h390v600H0z" fill={`url(#sky-${tone})`} />
      </Svg>
      {clouds.map((c) => (
        <Animated.View key={c.y} renderToHardwareTextureAndroid style={{ position: 'absolute', left: 0, top: c.y * scale, transform: [{ translateX: reduceMotion ? c.left : c.drift }] }}>
          <Cloud shape={c.shape} width={c.width} tint={sky.tints[c.tint]} />
        </Animated.View>
      ))}
    </View>
  );
}

/** The character floating in its glass ring: the picture at the heart of Home, SOS and sign-in. */
export function MascotRing({ mascot, width = 320, mood = 'calm', tone = 'dawn', style }: {
  mascot?: React.Ref<MascotHandle>; width?: number; mood?: MascotMood; tone?: SceneTone; style?: StyleProp<ViewStyle>;
}) {
  const height = width * 0.75;
  const body = width * 0.53;
  const glow = tone === 'alert' ? '#FF9E90' : '#FFB99A';
  const id = `ring-${tone}`;
  return (
    <View pointerEvents="none" style={[{ width, height, alignSelf: 'center' }, style]}>
      <Svg width={width} height={height} viewBox="0 0 320 240" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`${id}-dome`} cx="50%" cy="42%" r="58%">
            <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="0.95" stopColor={glow} stopOpacity={0.32} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.8} />
          </RadialGradient>
          <RadialGradient id={`${id}-pool`} cx="50%" cy="60%" r="55%">
            <Stop offset="0" stopColor={tone === 'alert' ? '#FF8E80' : '#FFD98F'} stopOpacity={0.95} />
            <Stop offset="1" stopColor={glow} stopOpacity={0.25} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={160} cy={116} rx={150} ry={112} stroke="#FFFFFF" strokeOpacity={0.75} strokeWidth={1.5} strokeDasharray="150 60 240 90" fill="none" />
        <Ellipse cx={160} cy={112} rx={122} ry={104} fill={`url(#${id}-dome)`} />
        <Ellipse cx={160} cy={158} rx={138} ry={46} fill={`url(#${id}-pool)`} />
        <Path d="M16 158 a144 50 0 0 1 288 0" stroke={glow} strokeOpacity={0.6} strokeWidth={18} fill="none" />
        <Path d="M8 158 a152 58 0 0 1 304 0" stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={2} fill="none" />
        <Path d="M25 158 a135 42 0 0 1 270 0" stroke="#FFFFFF" strokeOpacity={0.6} strokeWidth={2} fill="none" />
      </Svg>
      <Mascot ref={mascot} size={body} mood={mood} style={{ position: 'absolute', left: (width - body) / 2, top: height * 0.205 }} />
      <Svg width={width} height={height} viewBox="0 0 320 240" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={`${id}-front`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={glow} stopOpacity={0.6} />
            <Stop offset="0.5" stopColor="#FFDCCB" stopOpacity={0.82} />
            <Stop offset="1" stopColor={glow} stopOpacity={0.6} />
          </LinearGradient>
        </Defs>
        <Path d="M16 158 a144 50 0 0 0 288 0" stroke={`url(#${id}-front)`} strokeWidth={18} fill="none" />
        <Path d="M8 158 a152 58 0 0 0 304 0" stroke="#FFFFFF" strokeOpacity={0.9} strokeWidth={2} fill="none" />
        <Path d="M25 158 a135 42 0 0 0 270 0" stroke="#FFFFFF" strokeOpacity={0.95} strokeWidth={2.5} fill="none" />
        <Path d="M52 195 a144 50 0 0 0 84 14" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={4} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}

/** Small picture of the character sitting in the clouds, for the left side of a card. */
export function MascotPicture({ width = 116, height = 96, tone = 'lavender', mood = 'calm', style }: {
  width?: number; height?: number; tone?: 'lavender' | 'sun' | 'rose'; mood?: MascotMood; style?: StyleProp<ViewStyle>;
}) {
  const sky = { lavender: ['#D3BCFF', '#EEE2FF'], sun: ['#FFDC85', '#FFEFC6'], rose: ['#FFC0B1', '#FFE4DB'] }[tone];
  const tint = { lavender: '#EADBFF', sun: '#FFEBC0', rose: '#FFDDD3' }[tone];
  const id = `picture-${tone}`;
  // The drawing is always 96 tall and as wide as the picture's shape needs, so clouds never stretch.
  const wide = (96 * width) / height;
  const box = `0 0 ${wide} 96`;
  const bank = wide * 0.64;
  return (
    <View pointerEvents="none" style={[styles.picture, { width, height }, style]}>
      <Svg width="100%" height={height} viewBox={box} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={sky[0]} /><Stop offset="1" stopColor={sky[1]} /></LinearGradient>
          <CloudPaint id={`${id}-far`} tint={tint} />
        </Defs>
        <Path d={`M0 0h${wide}v96H0z`} fill={`url(#${id})`} />
        <CloudPuffs shape="small" paint={`${id}-far`} x={wide * 0.05 - 12} y={20} width={38} />
        <CloudPuffs shape="back" paint={`${id}-far`} x={wide * 0.95 - 32} y={9} width={44} />
      </Svg>
      <Mascot size={height * 0.72} mood={mood} still style={{ alignSelf: 'center', marginTop: height * 0.15 }} />
      <Svg width="100%" height={height} viewBox={box} preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Defs><CloudPaint id={`${id}-near`} tint={tint} /></Defs>
        <CloudPuffs shape="left" paint={`${id}-near`} x={-wide * 0.1} y={86 - bank * 0.2} width={bank} />
        <CloudPuffs shape="right" paint={`${id}-near`} x={wide * 0.46} y={86 - bank * 0.2} width={bank} />
        {/* In front of its feet, so it sits in the clouds instead of hovering over them. */}
        <CloudPuffs shape="back" paint={`${id}-near`} x={wide / 2 - 41} y={71} width={82} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  sky: { overflow: 'hidden' },
  picture: { overflow: 'hidden', borderRadius: radius.lg },
});
