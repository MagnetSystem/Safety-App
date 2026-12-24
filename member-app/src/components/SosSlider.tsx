import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Check, Siren } from 'lucide-react-native';
import { colors, fonts } from '../constants/theme';
import { tellTouch } from '../lib/touch';
import { lightFeedback, tapFeedback } from '../services/haptics';
import { useReduceMotion } from './Mascot';

const PAD = 5;
const RED = '#C9302A';
const CLEAR_RED = 'rgba(201,48,42,0)';
const SHADE_RED = 'rgba(201,48,42,0.32)';

/** Past here the knob finishes the slide by itself. Before it, letting go never sends, however fast the finger was. */
const MIDDLE = 0.5;
/** While it glides, moving the finger back this far calls it off. */
const PULL_BACK = 22;

/**
 * Slide the knob to the right. It follows the finger to the middle, then glides to the end on its own at the speed
 * it was moving. It fires once, on reaching the end, and is ready again when the screen comes back into view or
 * `done` is cleared.
 */
export function SosSlider({ label, height = 68, done = false, onSlid, onSlidingChange, onShort, onActivate, accessibilityLabel, accessibilityHint }: {
  label: string;
  height?: number;
  /** Shows a green tick at the end of the bar. */
  done?: boolean;
  onSlid: () => void;
  onSlidingChange?: (sliding: boolean) => void;
  /** Let go before the end. */
  onShort?: () => void;
  /** Screen reader and keyboard users cannot slide; this runs when they activate it. */
  onActivate: () => void;
  accessibilityLabel: string;
  accessibilityHint: string;
}) {
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const [width, setWidth] = useState(0);
  const [sliding, setSliding] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const [beckon] = useState(() => new Animated.Value(0));
  const fired = useRef(false);
  /** `base` is where the knob was when it was grabbed; `far` is the furthest right the finger has been. */
  const drag = useRef<{ from: number; room: number; base: number; at: number; far: number } | null>(null);
  const gliding = useRef(false);

  const knob = height - PAD * 2;
  const travel = Math.max(1, width - knob - PAD * 2);

  const goBack = useCallback(() => {
    Animated.spring(progress, { toValue: 0, speed: 14, bounciness: 0, useNativeDriver: true }).start();
  }, [progress]);

  useFocusEffect(useCallback(() => {
    fired.current = false;
    gliding.current = false;
    drag.current = null;
    progress.setValue(0);
  }, [progress]));
  useEffect(() => () => { gliding.current = false; }, []);
  useEffect(() => { if (!done && fired.current) { fired.current = false; goBack(); } }, [done, goBack]);

  // Light passes over the words while it waits.
  const waiting = focused && !reduceMotion && !sliding && !done;
  useEffect(() => {
    beckon.setValue(0);
    if (!waiting) return;
    const loop = Animated.loop(Animated.timing(beckon, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [waiting, beckon]);

  const change = (next: boolean) => { setSliding(next); onSlidingChange?.(next); };

  const arrive = () => {
    if (fired.current) return;
    fired.current = true;
    gliding.current = false;
    drag.current = null;
    change(false);
    onSlid();
  };

  const callOff = () => {
    gliding.current = false;
    drag.current = null;
    goBack();
    change(false);
    onShort?.();
  };

  /** Carries on to the end from wherever the knob is, at the speed the finger gave it. `speed` is bar lengths a second. */
  const glide = (speed: number) => {
    if (gliding.current || fired.current) return;
    gliding.current = true;
    tapFeedback();
    Animated.spring(progress, {
      toValue: 1, velocity: Math.max(0, Math.min(speed, 8)), stiffness: 210, damping: 27, mass: 1,
      overshootClamping: true, restDisplacementThreshold: 0.004, restSpeedThreshold: 0.05, useNativeDriver: true,
    }).start(() => { if (gliding.current) arrive(); }); // even if something cut the movement short: they meant it
  };

  const start = (pageX: number, x: number) => {
    if (fired.current || gliding.current) return;
    // Grabbing it a little to the right of the knob still leaves enough room to reach the end.
    const now = { from: pageX, room: Math.min(travel, width - x - knob / 3), base: 0, at: 0, far: pageX };
    drag.current = now;
    // Caught on its way back, it carries on from there instead of jumping to the start.
    progress.stopAnimation((value) => { now.base = Math.max(0, Math.min(value, MIDDLE - 0.1)); });
    lightFeedback();
    change(true);
  };

  const follow = (pageX: number, velocityX: number) => {
    const now = drag.current;
    if (!now) return;
    now.far = Math.max(now.far, pageX);
    if (gliding.current) { if (now.far - pageX > PULL_BACK) callOff(); return; }
    now.at = Math.max(0, Math.min(1, now.base + (pageX - now.from) / now.room));
    progress.setValue(now.at);
    if (now.at >= MIDDLE) glide(velocityX / now.room);
  };

  const letGo = (pageX: number, completed: boolean) => {
    const now = drag.current;
    if (!now) return;
    if (completed) follow(pageX, 0); // a fast finger lifts further on than its last reported move
    drag.current = null;
    if (gliding.current) return; // already on its way
    callOff();
  };

  // A native gesture, not React Native's own touch events: with those, a slanted or shaky slide on a page that
  // scrolls was taken as a scroll and the alert never went out. This one claims the finger from the first movement.
  /* eslint-disable react-hooks/refs -- these callbacks run on touch, never while rendering */
  const slideGesture = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .maxPointers(1)
    .enabled(!done)
    // Only the knob's half answers, so brushing the far end does nothing.
    .hitSlop({ left: 0, width: width / 2 })
    .onBegin((e) => start(e.absoluteX, e.x))
    .onUpdate((e) => { tellTouch({ x: e.absoluteX, y: e.absoluteY }); follow(e.absoluteX, e.velocityX); })
    .onFinalize((e, completed) => { tellTouch(null); letGo(e.absoluteX, completed); });
  /* eslint-enable react-hooks/refs */

  const activate = () => { if (!fired.current && !done) onActivate(); };
  const keyboard = Platform.OS === 'web' ? {
    tabIndex: 0,
    onKeyDown: (e: { key: string; preventDefault: () => void }) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); } },
  } as object : null;

  const round = { borderRadius: height / 2 };
  const slide = progress.interpolate({ inputRange: [0, 1], outputRange: [0, travel] });
  return (
    <GestureDetector gesture={slideGesture}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={activate}
        onAccessibilityTap={activate} // iPhone only sends this one
        {...keyboard}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[styles.bar, round, { height }]}
      >
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, round, styles.clip, { backgroundColor: done ? colors.success : RED }]}>
          <Animated.View style={[StyleSheet.absoluteFill, styles.words, { paddingLeft: knob + PAD, opacity: done ? 0 : progress.interpolate({ inputRange: [0, 0.4], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.label, { fontSize: height * 0.27 }]}>{label}</Text>
            {/* The bar's own red, thinly over the words, with a clear gap that travels across them. */}
            {waiting && width > 0 && (
              <Animated.View style={[styles.shade, { left: -width, width: width * 3, transform: [{ translateX: beckon.interpolate({ inputRange: [0, 0.75, 1], outputRange: [-width * 0.6, width * 0.95, width * 0.95] }) }] }]}>
                <LinearGradient colors={[SHADE_RED, SHADE_RED, CLEAR_RED, SHADE_RED, SHADE_RED]} locations={[0, 0.38, 0.5, 0.62, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
              </Animated.View>
            )}
          </Animated.View>
        </View>

        <Animated.View pointerEvents="none" style={[styles.knob, { width: knob, height: knob, borderRadius: knob / 2, transform: [{ translateX: slide }] }]}>
          {done ? <Check size={knob * 0.48} color={colors.success} strokeWidth={3} /> : <Siren size={knob * 0.46} color={RED} strokeWidth={2.3} />}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  bar: { alignSelf: 'stretch', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
  words: { alignItems: 'center', justifyContent: 'center', paddingRight: 18 },
  shade: { position: 'absolute', top: 0, bottom: 0 },
  label: { fontFamily: fonts.semibold, color: '#FFFFFF' },
  knob: { position: 'absolute', left: PAD, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
});
