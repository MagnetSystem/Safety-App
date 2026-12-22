import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { colors, radius } from '../constants/theme';
import { Mascot, type MascotHandle, type MascotMood } from './Mascot';

export type SceneTone = 'dawn' | 'alert';

/** Soft clouds behind a whole screen. Sits still; content scrolls over it. */
export function CloudBackdrop({ tone = 'dawn' }: { tone?: SceneTone }) {
  const near = tone === 'alert' ? colors.rose : colors.lavender;
  const far = tone === 'alert' ? '#FFD0BC' : colors.peach;
  const clouds = [
    { x: 18, y: 150, r: 74, c: far }, { x: 372, y: 165, r: 84, c: near }, { x: 58, y: 232, r: 78, c: near },
    { x: 350, y: 300, r: 70, c: far }, { x: 6, y: 352, r: 72, c: far }, { x: 384, y: 420, r: 76, c: near },
  ];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height={560} viewBox="0 0 390 560" preserveAspectRatio="xMidYMin slice">
        <Defs>
          {[near, far].map((c, i) => (
            <LinearGradient key={c} id={`cloud-${tone}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c} stopOpacity={0.5} />
              <Stop offset="0.75" stopColor={c} stopOpacity={0} />
            </LinearGradient>
          ))}
        </Defs>
        {clouds.map((c) => <Circle key={`${c.x}-${c.y}`} cx={c.x} cy={c.y} r={c.r} fill={`url(#cloud-${tone}-${c.c === near ? 0 : 1})`} />)}
      </Svg>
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

/** Small landscape with the character in it, for the left side of a card. */
export function MascotPicture({ width = 116, height = 96, tone = 'lavender', mood = 'calm', style }: {
  width?: number; height?: number; tone?: 'lavender' | 'sun' | 'rose'; mood?: MascotMood; style?: StyleProp<ViewStyle>;
}) {
  const sky = { lavender: ['#DCC9FF', '#F3EAFF'], sun: ['#FFE49A', '#FFF3D4'], rose: ['#FFC9BC', '#FFECE5'] }[tone];
  const hill = { lavender: '#FFFFFF', sun: colors.leaf, rose: '#FFFFFF' }[tone];
  const id = `picture-${tone}`;
  // Banner-shaped pictures stretch the landscape instead of cropping the hills away.
  const fit = width > height * 1.6 ? 'none' : 'xMidYMid slice';
  return (
    <View pointerEvents="none" style={[styles.picture, { width, height }, style]}>
      <Svg width="100%" height={height} viewBox="0 0 116 96" preserveAspectRatio={fit} style={StyleSheet.absoluteFill}>
        <Defs><LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={sky[0]} /><Stop offset="1" stopColor={sky[1]} /></LinearGradient></Defs>
        <Path d="M0 0h116v96H0z" fill={`url(#${id})`} />
        <Circle cx={14} cy={34} r={16} fill="#FFFFFF" fillOpacity={0.4} />
        <Circle cx={104} cy={26} r={20} fill="#FFFFFF" fillOpacity={0.35} />
      </Svg>
      <Mascot size={height * 0.72} mood={mood} still style={{ alignSelf: 'center', marginTop: height * 0.17 }} />
      <Svg width="100%" height={height} viewBox="0 0 116 96" preserveAspectRatio={fit} style={StyleSheet.absoluteFill}>
        <Circle cx={8} cy={98} r={26} fill={hill} fillOpacity={0.9} />
        <Circle cx={112} cy={100} r={28} fill={hill} fillOpacity={0.9} />
        <Ellipse cx={60} cy={102} rx={40} ry={18} fill={hill} fillOpacity={0.75} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { overflow: 'hidden', borderRadius: radius.lg },
});
