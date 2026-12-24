import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { SQUISH } from '../lib/motion';
import { watchTouch } from '../lib/touch';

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

// The cat is cut into layers that share one square canvas, so each can move on its own.
const ART = {
  tail: require('../../assets/mascot/cat/tail.webp'),
  body: require('../../assets/mascot/cat/body.webp'),
  /** Has holes where the eyes are; the irises and lids move behind it. */
  head: require('../../assets/mascot/cat/head.webp'),
  whites: require('../../assets/mascot/cat/whites.webp'),
  iris: require('../../assets/mascot/cat/iris.webp'),
  /** Fur that covers the eyes when they stay closed. */
  lids: require('../../assets/mascot/cat/lids.webp'),
  /** Covers the smile with a small open mouth. */
  mouth: require('../../assets/mascot/cat/mouth.webp'),
};
const LINE = '#421C08';

// Everything below is a fraction of the canvas.
const EYES = [
  { x: 0.591, y: 0.2813, iris: 0.0643, left: -0.016, right: 0.0145, lid: { x: 0.5304, y: 0.2375, width: 0.112, height: 0.082 }, line: { x: 58.75, y: 28.4, half: 3.6 } },
  // Closer to the nose on its left, so it has less room that way.
  { x: 0.7509, y: 0.2643, iris: 0.0625, left: -0.006, right: 0.0195, lid: { x: 0.7179, y: 0.2188, width: 0.091, height: 0.084 }, line: { x: 76.6, y: 26.8, half: 2.9 } },
];
const EYES_BOX = { left: 0.5107, top: 0.2018, width: 0.3214, height: 0.1429 };
const MOUTH_BOX = { left: 0.5821, top: 0.3375, width: 0.2107, height: 0.0679 };
const NECK = '64% 49%';
const TAIL_BASE = '31% 52%';
const FEET = '50% 98%';
const FACE = { x: 0.65, y: 0.28 };
/** Below this size only the head is shown, because a whole cat would be too small to read. */
const PORTRAIT_BELOW = 56;
const PORTRAIT_ZOOM = 1.86;
/** Keeps looking for a moment after a tap, so a quick one is still noticed. */
const LINGER_MS = 600;

export function useReduceMotion() {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

/** Sayaa's character: a fluffy cat that breathes, wags its tail, blinks, and turns to what it looks at. */
export function Mascot({ ref, size, mood = 'calm', still = false, watch, onReady, style }: {
  ref?: React.Ref<MascotHandle>;
  size: number;
  mood?: MascotMood;
  /** Small, repeated uses (avatars, list pictures) keep the face but skip the movement. */
  still?: boolean;
  /** Something moving from -1 (left) to 1 (right) that the eyes and face follow. Give the same one every time. */
  watch?: Animated.Value | Animated.AnimatedInterpolation<number>;
  /** Called once all of its parts are on the screen. */
  onReady?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const moving = !still && !reduceMotion && focused;
  const open = mood === 'calm' || mood === 'alert' || mood === 'down';

  const portrait = still && size < PORTRAIT_BELOW;
  /** The eyes stay mounted behind closed lids while it moves, so opening them again is instant. */
  const eyes = open || !still;
  // Its parts load separately, so it stays hidden until it is whole.
  const [loaded, setLoaded] = useState<(keyof typeof ART)[]>([]);
  const whole = (['head', ...(portrait ? [] : ['body', 'tail'] as const), ...(eyes ? ['whites', 'iris'] as const : [])] as const).every((part) => loaded.includes(part));
  const got = (part: keyof typeof ART) => () => setLoaded((now) => (now.includes(part) ? now : [...now, part]));
  const [appear] = useState(() => new Animated.Value(0));
  const ready = useRef(onReady);
  useEffect(() => {
    if (whole) Animated.timing(appear, { toValue: 1, duration: 140, useNativeDriver: true }).start(() => ready.current?.());
  }, [whole, appear]);

  const [breath] = useState(() => new Animated.Value(0));
  const [wag] = useState(() => new Animated.Value(0));
  /** One blink runs from 0 to 1: open, shut, open. */
  const [blink] = useState(() => new Animated.Value(0));
  const [wide] = useState(() => new Animated.Value(1));
  const [gaze] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [squish] = useState(() => new Animated.Value(0));
  const lookX = watch ?? gaze.x;
  const held = useRef(false);
  const frame = useRef<View>(null);
  /** Where the eyes settle for the current mood. */
  const home = useRef({ x: 0, y: 0 });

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
      squish.setValue(0);
      Animated.timing(squish, { toValue: 1, duration: SQUISH.ms, easing: Easing.linear, useNativeDriver: true }).start();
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
    if (!moving) { wag.setValue(0); return; }
    const swing = mood === 'happy' ? 420 : mood === 'rest' ? 2200 : 1300;
    const to = (toValue: number, duration: number) => Animated.timing(wag, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([to(1, swing / 2), to(-1, swing), to(0, swing / 2)]));
    loop.start();
    return () => loop.stop();
  }, [moving, mood, wag]);

  useEffect(() => {
    blink.setValue(0);
    if (!moving || !open) return;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        // A single animation, because a sequence can stall with the eyes shut while the app is busy.
        blink.setValue(0);
        Animated.timing(blink, { toValue: 1, duration: 230, easing: Easing.linear, useNativeDriver: true }).start();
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
    const pupils = mood === 'alert' ? 1.13 : 1; // pupils grow, as a cat's do
    if (moving) Animated.spring(wide, { toValue: pupils, friction: 5, useNativeDriver: true }).start();
    else wide.setValue(pupils);

    home.current = mood === 'alert' ? { x: 0, y: 0 } : mood === 'down' ? { x: 0, y: 1 } : { x: 0, y: 0 };
    if (!held.current) look(home.current.x, home.current.y);
    if (!moving || mood !== 'calm') return;
    const timer = setInterval(() => { if (!held.current) look(Math.random() * 2 - 1, Math.random() * 1.2 - 0.6); }, 2800);
    return () => clearInterval(timer);
  }, [moving, mood, gaze, wide]);

  // Eyes and face follow a finger anywhere on the screen.
  useEffect(() => {
    if (still || !focused || watch) return;
    let middle: { x: number; y: number } | null = null;
    let touch: { x: number; y: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      held.current = false;
      Animated.timing(gaze, { toValue: home.current, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    };
    const stop = watchTouch((point) => {
      clearTimeout(timer);
      touch = point;
      if (!point) { middle = null; timer = setTimeout(settle, LINGER_MS); return; }
      held.current = true;
      const follow = () => {
        if (!middle || !touch) return;
        const x = (touch.x - middle.x) / size;
        const y = (touch.y - middle.y) / size;
        const far = Math.max(1, Math.hypot(x, y));
        Animated.spring(gaze, { toValue: { x: x / far, y: y / far }, speed: 28, bounciness: 0, useNativeDriver: true }).start();
      };
      if (middle) { follow(); return; }
      // Measured on each new touch, because the page may have scrolled since the last one.
      frame.current?.measure((_x, _y, width, height, pageX, pageY) => {
        if (!touch) return; // already lifted
        middle = { x: pageX + width * FACE.x, y: pageY + height * FACE.y };
        follow();
      });
    });
    return () => { stop(); clearTimeout(timer); if (held.current) settle(); };
  }, [still, focused, watch, size, gaze]);

  // Head-only pictures draw the same canvas larger, with the head in the middle of the box.
  const canvas = portrait ? size * PORTRAIT_ZOOM : size;
  const at = portrait ? { left: size / 2 - canvas * 0.639, top: size / 2 - canvas * 0.268 } : { left: 0, top: 0 };
  const turn = still || reduceMotion ? 0 : 1;
  const between = (v: Animated.Value | Animated.AnimatedInterpolation<number>, low: number, middle: number, high: number) => v.interpolate({ inputRange: [-1, 0, 1], outputRange: [low, middle, high] });
  const box = (b: { left: number; top: number; width: number; height: number }) => ({
    position: 'absolute' as const, left: b.left * canvas, top: b.top * canvas, width: b.width * canvas, height: b.height * canvas,
  });

  return (
    <View ref={frame} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[{ width: size, height: size }, style]}>
      {/* Breathes and squashes from its feet, so they stay planted. */}
      <Animated.View style={[{ position: 'absolute', ...at, width: canvas, height: canvas, opacity: appear, transformOrigin: FEET }, {
        transform: [
          { scaleX: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 0.992] }) },
          { scaleY: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.016] }) },
          { scaleX: squish.interpolate(SQUISH.amount(1, 1.08)) },
          { scaleY: squish.interpolate(SQUISH.amount(1, 0.88)) },
        ],
      }]}>
        {!portrait && (
          <>
            <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: TAIL_BASE, transform: [{ rotate: wag.interpolate({ inputRange: [-1, 1], outputRange: ['-7deg', '8deg'] }) }] }]}>
              <Image source={ART.tail} onLoadEnd={got('tail')} style={StyleSheet.absoluteFill} contentFit="contain" />
            </Animated.View>
            <Image source={ART.body} onLoadEnd={got('body')} style={StyleSheet.absoluteFill} contentFit="contain" />
          </>
        )}

        <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: NECK, transform: [
          { translateX: between(lookX, -canvas * 0.016 * turn, 0, canvas * 0.012 * turn) },
          { translateY: between(gaze.y, -canvas * 0.012 * turn, 0, canvas * 0.014 * turn) },
          { rotate: lookX.interpolate({ inputRange: [-1, 1], outputRange: [`${-4 * turn}deg`, `${4 * turn}deg`] }) },
        ] }]}>
          {eyes && (
            <>
              <Image source={ART.whites} onLoadEnd={got('whites')} style={box(EYES_BOX)} contentFit="fill" />
              {EYES.map((e) => (
                <React.Fragment key={e.x}>
                  <Animated.View style={[box({ left: e.x - e.iris / 2, top: e.y - e.iris / 2, width: e.iris, height: e.iris }), { transform: [
                    { translateX: between(lookX, e.left * canvas, 0, e.right * canvas) },
                    { translateY: between(gaze.y, -0.009 * canvas, 0, 0.009 * canvas) },
                    { scale: wide },
                  ] }]}>
                    <Image source={ART.iris} onLoadEnd={got('iris')} style={StyleSheet.absoluteFill} contentFit="fill" />
                  </Animated.View>
                  {/* Waits behind the forehead and drops over the eye to blink. */}
                  <Animated.View style={[box({ left: e.lid.x, top: e.lid.y, width: e.lid.width, height: e.lid.height }), styles.lid, {
                    borderBottomLeftRadius: canvas * 0.05, borderBottomRightRadius: canvas * 0.05, borderBottomWidth: canvas * 0.008,
                    transform: [{ translateY: blink.interpolate({ inputRange: [0, 0.36, 0.46, 1], outputRange: [-e.lid.height * canvas, 0, 0, -e.lid.height * canvas] }) }],
                  }]}>
                    <LinearGradient colors={['#C67A38', '#E7A35F']} style={StyleSheet.absoluteFill} />
                  </Animated.View>
                </React.Fragment>
              ))}
            </>
          )}
          <Image source={ART.head} onLoadEnd={got('head')} style={StyleSheet.absoluteFill} contentFit="contain" />

          {/* Kept ready while it moves, so a change of mood does not flash. */}
          {(!open || !still) && <Image source={ART.lids} style={[box(EYES_BOX), { opacity: open ? 0 : 1 }]} contentFit="fill" />}
          {(mood === 'alert' || !still) && <Image source={ART.mouth} style={[box(MOUTH_BOX), { opacity: mood === 'alert' ? 1 : 0 }]} contentFit="fill" />}
          {!open && (
            <Svg width={canvas} height={canvas} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
              {EYES.map(({ x, line }) => {
                const y = line.y + (mood === 'happy' ? 0.9 : -0.2);
                return <Path key={x} d={`M${line.x - line.half} ${y} q${line.half} ${mood === 'happy' ? -3.9 : 3.2} ${line.half * 2} 0`} stroke={LINE} strokeWidth={portrait ? 1.1 : 0.8} strokeLinecap="round" fill="none" />;
              })}
            </Svg>
          )}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  lid: { overflow: 'hidden', borderColor: LINE },
});
