import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useIsFocused } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Check, ChevronRight, Siren } from 'lucide-react-native';
import { colors, fonts } from '../constants/theme';
import { tellTouch } from '../lib/touch';
import { lightFeedback, tapFeedback } from '../services/haptics';
import { useReduceMotion } from './Mascot';

const PAD = 6;
/** Letting go this close to the end still counts, so nobody has to be exact. */
const NEARLY = 0.85;

/**
 * Slide the knob to the right end. One bar of red glass: clouds behind it show through softly, it stays red enough
 * for the words to be readable, and nothing is drawn around it. It fires once, on reaching the end, and is ready
 * again when the screen comes back into view or `done` is cleared.
 */
export function SosSlider({ label, height = 76, done = false, onSlid, onSlidingChange, onShort, onActivate, accessibilityLabel, accessibilityHint }: {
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
  const drag = useRef<{ from: number; room: number; at: number } | null>(null);

  const knob = height - PAD * 2;
  const travel = Math.max(1, width - knob - PAD * 2);

  const goBack = useCallback(() => {
    Animated.spring(progress, { toValue: 0, speed: 16, bounciness: 5, useNativeDriver: true }).start();
  }, [progress]);

  useFocusEffect(useCallback(() => {
    fired.current = false;
    drag.current = null;
    progress.setValue(0);
  }, [progress]));
  useEffect(() => { if (!done && fired.current) { fired.current = false; goBack(); } }, [done, goBack]);

  // The arrows ripple to the right while it waits.
  const waiting = focused && !reduceMotion && !sliding && !done;
  useEffect(() => {
    beckon.setValue(0);
    if (!waiting) return;
    const loop = Animated.loop(Animated.timing(beckon, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [waiting, beckon]);

  const change = (next: boolean) => { setSliding(next); onSlidingChange?.(next); };

  const arrive = () => {
    if (fired.current) return;
    fired.current = true;
    drag.current = null;
    Animated.timing(progress, { toValue: 1, duration: 90, useNativeDriver: true }).start();
    change(false);
    onSlid();
  };

  const start = (pageX: number, x: number) => {
    if (fired.current) return;
    // Grabbing it a little to the right of the knob still leaves enough room to reach the end.
    drag.current = { from: pageX, room: Math.min(travel, width - x - knob / 3), at: 0 };
    progress.stopAnimation();
    progress.setValue(0);
    tapFeedback();
    change(true);
  };

  const follow = (pageX: number) => {
    const now = drag.current;
    if (!now) return;
    const at = Math.max(0, Math.min(1, (pageX - now.from) / now.room));
    if (Math.floor(at * 5) > Math.floor(now.at * 5)) lightFeedback();
    now.at = at;
    if (at >= 1) arrive(); else progress.setValue(at);
  };

  const letGo = (completed: boolean) => {
    const now = drag.current;
    if (!now) return;
    if (completed && now.at >= NEARLY) { arrive(); return; }
    drag.current = null;
    goBack();
    change(false);
    onShort?.();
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
    .onUpdate((e) => { tellTouch({ x: e.absoluteX, y: e.absoluteY }); follow(e.absoluteX); })
    .onFinalize((_e, completed) => { tellTouch(null); letGo(completed); });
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
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, round, styles.clip]}>
          <LinearGradient
            colors={done ? [colors.success, colors.success] : ['rgba(226,66,58,0.84)', 'rgba(206,48,42,0.87)', 'rgba(179,33,31,0.9)']}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill}
          />
          {/* The part already slid over turns a deeper red. */}
          {!done && <Animated.View style={[StyleSheet.absoluteFill, round, styles.passed, { opacity: progress.interpolate({ inputRange: [0, 0.08], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ translateX: Animated.subtract(slide, travel) }] }]} />}
          {/* Light on the top of the glass and caught along the bottom. */}
          <LinearGradient colors={['rgba(255,255,255,0.3)', 'rgba(255,255,255,0.03)', 'rgba(255,255,255,0)', 'rgba(255,170,150,0.26)']} locations={[0, 0.42, 0.66, 1]} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, round, styles.edge]} />
        </View>

        <Animated.View pointerEvents="none" style={[styles.words, { left: knob + PAD * 2, opacity: done ? 0 : progress.interpolate({ inputRange: [0, 0.45], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.label, { fontSize: height * 0.27 }]}>{label}</Text>
          <View style={styles.arrows}>
            {[0, 1, 2].map((i) => (
              <Animated.View key={i} style={{ marginLeft: i ? -height * 0.17 : 0, opacity: reduceMotion ? 0.9 : beckon.interpolate({ inputRange: [0, 0.15 + i * 0.15, 0.3 + i * 0.15, 0.5 + i * 0.15, 1], outputRange: [0.45, 0.45, 1, 0.45, 0.45] }) }}>
                <ChevronRight size={height * 0.33} color="#FFFFFF" strokeWidth={2.8} />
              </Animated.View>
            ))}
          </View>
        </Animated.View>

        <Animated.View pointerEvents="none" style={[styles.knob, { width: knob, height: knob, borderRadius: knob / 2, transform: [{ translateX: slide }] }]}>
          <LinearGradient colors={done ? ['rgba(255,255,255,0.3)', 'rgba(255,255,255,0.12)'] : ['#F0695E', '#CE302A', '#B3211F']} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: knob / 2 }]} />
          <View style={[StyleSheet.absoluteFill, styles.knobEdge, { borderRadius: knob / 2 }]} />
          {/* In a view of its own, or browsers paint the knob over the icon. */}
          <View>{done ? <Check size={knob * 0.5} color="#FFFFFF" strokeWidth={3} /> : <Siren size={knob * 0.48} color="#FFFFFF" strokeWidth={2.3} />}</View>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  bar: { alignSelf: 'stretch', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
  passed: { backgroundColor: 'rgba(128,14,14,0.42)' },
  edge: { borderWidth: 1.4, borderColor: 'rgba(255,255,255,0.5)' },
  words: { position: 'absolute', right: 14, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  label: { fontFamily: fonts.bold, color: '#FFFFFF', flexShrink: 1 },
  arrows: { flexDirection: 'row', alignItems: 'center' },
  knob: { position: 'absolute', left: PAD, alignItems: 'center', justifyContent: 'center' },
  knobEdge: { borderWidth: 1.6, borderColor: 'rgba(255,255,255,0.85)' },
});
