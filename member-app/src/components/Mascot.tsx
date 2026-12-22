import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import Svg, { Path } from 'react-native-svg';

/**
 * calm: eyes open, blinking, looking around. alert: wide eyes on you. down: watching what is below it.
 * rest: eyes closed, at ease. happy: smiling eyes.
 */
export type MascotMood = 'calm' | 'alert' | 'down' | 'rest' | 'happy';

/** Lets a screen play with the character directly, without re-rendering it on every touch. */
export type MascotHandle = {
  /** Point the eyes somewhere, from -1 to 1 on each axis, until `release`. */
  look: (x: number, y: number) => void;
  release: () => void;
  /** A soft squish, as if pressed with a finger. */
  poke: () => void;
};

const BODY = require('../../assets/mascot/body.webp');
const LINE = '#0F0B2B';

// Where the face sits on the body art, as fractions of its width.
const EYES = [
  { x: 0.398, y: 0.412, squash: 1.04 },
  { x: 0.764, y: 0.394, squash: 0.82 },
];
const EYE = 0.236;
const PUPIL = 0.178;
const MOUTH = { x: 0.612, y: 0.535 };

export function useReduceMotion() {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/** Sayaa's character. The body is a picture; the face is drawn on top so it can blink, look and react. */
export function Mascot({ ref, size, mood = 'calm', still = false, style }: {
  ref?: React.Ref<MascotHandle>;
  size: number;
  mood?: MascotMood;
  /** Small, repeated uses (avatars, list pictures) keep the face but skip the movement. */
  still?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const moving = !still && !reduceMotion && focused;
  const open = mood === 'calm' || mood === 'alert' || mood === 'down';

  const [breath] = useState(() => new Animated.Value(0));
  const [blink] = useState(() => new Animated.Value(1));
  const [wide] = useState(() => new Animated.Value(1));
  const [gaze] = useState(() => new Animated.ValueXY({ x: 0.3, y: 0 }));
  const [squish] = useState(() => new Animated.Value(0));
  const held = useRef(false);
  /** Where the eyes settle for the current mood. */
  const home = useRef({ x: 0.3, y: 0 });

  useImperativeHandle(ref, () => ({
    look: (x, y) => {
      held.current = true;
      const far = Math.max(1, Math.hypot(x, y));
      gaze.setValue({ x: x / far, y: y / far });
    },
    release: () => {
      held.current = false;
      Animated.timing(gaze, { toValue: home.current, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    },
    poke: () => {
      if (reduceMotion) return;
      squish.setValue(1);
      Animated.spring(squish, { toValue: 0, friction: 3, tension: 130, useNativeDriver: true }).start();
    },
  }), [gaze, squish, reduceMotion]);

  useEffect(() => {
    if (!moving) { breath.setValue(0); return; }
    const half = mood === 'alert' ? 700 : 2100;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(breath, { toValue: 0, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [moving, mood, breath]);

  useEffect(() => {
    blink.setValue(1);
    if (!moving || !open) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        Animated.sequence([
          Animated.timing(blink, { toValue: 0.06, duration: 80, useNativeDriver: true }),
          Animated.timing(blink, { toValue: 1, duration: 130, useNativeDriver: true }),
        ]).start();
        next();
      }, 2200 + Math.random() * 3200);
    };
    next();
    return () => clearTimeout(timer);
  }, [moving, open, blink]);

  useEffect(() => {
    const look = (x: number, y: number) => {
      if (!moving) { gaze.setValue({ x, y }); return; }
      Animated.timing(gaze, { toValue: { x, y }, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    };
    const eyes = mood === 'alert' ? 1.14 : 1;
    if (moving) Animated.spring(wide, { toValue: eyes, friction: 5, useNativeDriver: true }).start();
    else wide.setValue(eyes);

    home.current = mood === 'alert' ? { x: 0, y: 0 } : mood === 'down' ? { x: 0, y: 1 } : { x: 0.3, y: 0 };
    if (!held.current) look(home.current.x, home.current.y);
    if (!moving || mood !== 'calm') return;
    const timer = setInterval(() => { if (!held.current) look(Math.random() * 2 - 1, Math.random() * 1.2 - 0.6); }, 2800);
    return () => clearInterval(timer);
  }, [moving, mood, gaze, wide]);

  const eye = EYE * size;
  const pupil = PUPIL * size;
  const travel = (eye - pupil) / 2 - size * 0.006;
  const shift = (v: Animated.Value) => v.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] });

  return (
    <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ width: size, height: size }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, {
        transform: [
          { translateY: breath.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.03] }) },
          { scaleX: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.985] }) },
          { scaleY: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] }) },
          // Keeps its base planted while it squashes and springs back.
          { translateY: squish.interpolate({ inputRange: [0, 1], outputRange: [0, size * 0.075] }) },
          { scaleX: squish.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
          { scaleY: squish.interpolate({ inputRange: [0, 1], outputRange: [1, 0.83] }) },
        ],
      }]}>
        <Image source={BODY} style={StyleSheet.absoluteFill} contentFit="contain" />

        {open && EYES.map((e) => (
          <Animated.View key={e.x} style={[styles.eye, {
            left: e.x * size - eye / 2, top: e.y * size - eye / 2, width: eye, height: eye, borderRadius: eye / 2,
            transform: [{ scaleX: Animated.multiply(wide, e.squash) }, { scaleY: Animated.multiply(wide, blink) }],
          }]}>
            <LinearGradient colors={['#FFFFFF', '#C6CBFA']} style={StyleSheet.absoluteFill} />
            <Animated.View style={{
              position: 'absolute', left: (eye - pupil) / 2, top: (eye - pupil) / 2, width: pupil, height: pupil,
              borderRadius: pupil / 2, backgroundColor: '#07060F',
              transform: [{ translateX: shift(gaze.x) }, { translateY: shift(gaze.y) }],
            }}>
              <View style={{ position: 'absolute', left: pupil * 0.56, top: pupil * 0.13, width: pupil * 0.25, height: pupil * 0.21, borderRadius: pupil * 0.13, backgroundColor: '#DDE3FF' }} />
            </Animated.View>
          </Animated.View>
        ))}

        <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
          {!open && EYES.map((e) => {
            const w = 8.5 * e.squash;
            const bend = mood === 'happy' ? -8 : 8;
            const y = e.y * 100 + (mood === 'happy' ? 3 : 0);
            return <Path key={e.x} d={`M${e.x * 100 - w} ${y} q${w} ${bend} ${w * 2} 0`} stroke={LINE} strokeWidth={3} strokeLinecap="round" fill="none" />;
          })}
          {open
            ? <Path d={`M${MOUTH.x * 100 - 3} ${MOUTH.y * 100} a3 ${mood === 'alert' ? 3.4 : 2.5} 0 1 0 6 0 a3 ${mood === 'alert' ? 3.4 : 2.5} 0 1 0 -6 0`} fill={LINE} />
            : <Path d={`M${MOUTH.x * 100 - 4} ${MOUTH.y * 100 - 1} q4 4.5 8 0`} stroke={LINE} strokeWidth={2.4} strokeLinecap="round" fill="none" />}
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  eye: { position: 'absolute', overflow: 'hidden' },
});
