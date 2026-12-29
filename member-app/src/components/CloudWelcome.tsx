import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, typography } from '../constants/theme';
import { onWelcome, welcomeFinished } from '../lib/welcome';
import { lightFeedback } from '../services/haptics';
import { Cloud } from './Clouds';
import { Mascot, useReduceMotion, type MascotHandle } from './Mascot';

const COVER_MS = 200;
const LEAVE_MS = 520;
const DRIFT_MS = 8000;
/** How far it comes out of the cloud: 1 would be all of it. */
const PEEK = 0.73;

/** Sits in the root layout, invisible until `playWelcome` is called. */
export function CloudWelcome() {
  const reduceMotion = useReduceMotion();
  const [show, setShow] = useState<{ title: string; covered: () => void; key: number } | null>(null);
  useEffect(() => onWelcome((title, covered) => setShow({ title, covered, key: Date.now() })), []);
  const done = useCallback(() => { setShow(null); welcomeFinished(); }, []);
  if (!show) return null;
  return <Scene key={show.key} title={show.title} still={reduceMotion} onCovered={show.covered} onDone={done} />;
}

function Scene({ title, still, onCovered, onDone }: { title: string; still: boolean; onCovered: () => void; onDone: () => void }) {
  const { width: windowWidth, height } = useWindowDimensions();
  const width = Math.min(windowWidth, 440);
  const mascot = useRef<MascotHandle>(null);
  const [sky] = useState(() => new Animated.Value(0));
  const [gather] = useState(() => new Animated.Value(still ? 1 : 0));
  const [rise] = useState(() => new Animated.Value(still ? PEEK : 0));
  const [drift] = useState(() => new Animated.Value(0));
  const [leave] = useState(() => new Animated.Value(0));
  const leaving = useRef(false);

  const goAway = useCallback((duration = LEAVE_MS) => {
    if (leaving.current) return;
    leaving.current = true;
    onCovered(); // skipped before the page changed: let it change now
    Animated.timing(leave, { toValue: 1, duration, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(onDone);
  }, [leave, onCovered, onDone]);

  useEffect(() => {
    const native = { useNativeDriver: true } as const;
    Animated.timing(sky, { toValue: 1, duration: COVER_MS, ...native }).start();
    let timer: ReturnType<typeof setTimeout>;
    // One step after another, so a busy phone stretches the scene instead of squashing it together.
    const play = ([step, ...rest]: [wait: number, run: () => void][]) => {
      if (step) timer = setTimeout(() => { step[1](); play(rest); }, step[0]);
    };
    // Home is loading underneath. Let it settle first, or the character would stutter; the clouds keep drifting.
    const whenSettled = (run: () => void, latest: number, calm = 0) => {
      const due = Date.now() + 50;
      timer = setTimeout(() => {
        const next = Date.now() - due < 30 ? calm + 1 : 0;
        if (next >= 3 || Date.now() > latest) run(); else whenSettled(run, latest, next);
      }, 50);
    };
    // It peeks over the cloud, looks both ways, and slips back inside.
    const perform = () => play([
      [0, () => Animated.spring(rise, { toValue: PEEK, friction: 8, tension: 60, ...native }).start()],
      [480, () => mascot.current?.look(-1)],
      [460, () => mascot.current?.look(1)],
      [460, () => mascot.current?.release()],
      [260, () => {
        lightFeedback();
        // A little stretch up first, as anyone does before ducking down.
        Animated.timing(rise, { toValue: 0, duration: 420, easing: Easing.in(Easing.back(1.4)), ...native }).start();
      }],
      [460, () => goAway()],
    ]);
    if (!still) {
      Animated.spring(gather, { toValue: 1, friction: 6, tension: 60, ...native }).start();
      Animated.timing(drift, { toValue: 1, duration: DRIFT_MS, easing: Easing.linear, ...native }).start();
    }
    play([[COVER_MS + 30, () => {
      onCovered();
      if (still) play([[900, () => goAway()]]); else whenSettled(perform, Date.now() + 800);
    }]]);
    return () => clearTimeout(timer);
  }, [still, sky, gather, rise, drift, goAway, onCovered]);

  const body = Math.min(width * 0.46, height * 0.26);
  const cat = body * 1.3;
  const front = body * 1.24;
  const cloudTop = height * 0.45;
  const ledge = cloudTop + front * 0.3; // the character is cut off here, inside the cloud
  const part = (to: number) => leave.interpolate({ inputRange: [0, 1], outputRange: [0, to] });
  const gone = leave.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 1, 0] });
  const float = (by: number) => drift.interpolate({ inputRange: [0, 1], outputRange: [-by, by * 2] });
  const grow = gather.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });
  const place = (left: number, top: number): StyleProp<ViewStyle> => ({ position: 'absolute', left: windowWidth / 2 + left, top });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.top, { opacity: Animated.multiply(sky, gone) }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint="Goes straight to Home" onPress={() => goAway(180)} style={StyleSheet.absoluteFill}>
        <LinearGradient colors={['#DCC8FF', '#FFDCCB', colors.background]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />

        <Animated.View style={[place(-width * 0.56, height * 0.13), { opacity: gather, transform: [{ translateX: float(12) }, { translateX: part(-width * 0.5) }] }]}><Cloud shape="small" width={width * 0.4} tint="#FFE9DF" /></Animated.View>
        <Animated.View style={[place(width * 0.17, height * 0.2), { opacity: gather, transform: [{ translateX: float(-16) }, { translateX: part(width * 0.5) }] }]}><Cloud shape="small" width={width * 0.32} /></Animated.View>
        <Animated.View style={[place(-width * 0.44, height * 0.8), { opacity: gather, transform: [{ translateX: float(-12) }, { translateX: part(-width * 0.5) }] }]}><Cloud shape="small" width={width * 0.3} tint="#FFE9DF" /></Animated.View>
        <Animated.View style={[place(width * 0.12, height * 0.84), { opacity: gather, transform: [{ translateX: float(14) }, { translateX: part(width * 0.5) }] }]}><Cloud shape="small" width={width * 0.44} tint="#FFE9DF" /></Animated.View>

        <Animated.View style={[place(-body * 0.86, cloudTop - body * 0.26), { opacity: gather, transform: [{ translateY: part(height * 0.1) }, { scale: grow }] }]}><Cloud shape="back" width={body * 1.72} tint="#DCC8FB" /></Animated.View>

        <Animated.View style={[place(-cat * 0.56, ledge - cat * 1.15), { width: cat, height: cat * 1.15, overflow: 'hidden' }]}>
          <Animated.View style={{ position: 'absolute', bottom: 0, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [cat, 0] }) }] }}>
            <Mascot ref={mascot} size={cat} />
          </Animated.View>
        </Animated.View>

        <Animated.View style={[place(-front * 0.86, cloudTop), { opacity: gather, transform: [{ translateX: part(-width * 0.6) }, { scale: grow }] }]}><Cloud shape="left" width={front} /></Animated.View>
        <Animated.View style={[place(-front * 0.14, cloudTop), { opacity: gather, transform: [{ translateX: part(width * 0.6) }, { scale: grow }] }]}><Cloud shape="right" width={front} /></Animated.View>

        <Animated.Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={[styles.title, { top: cloudTop + front / 2 + 24, opacity: gather }]}>{title}</Animated.Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  top: { zIndex: 10 },
  title: { ...typography.h1, position: 'absolute', left: 24, right: 24, textAlign: 'center', color: colors.ink },
});
