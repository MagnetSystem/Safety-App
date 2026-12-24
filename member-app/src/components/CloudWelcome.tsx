import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, typography } from '../constants/theme';
import { onWelcome, welcomeFinished } from '../lib/welcome';
import { lightFeedback } from '../services/haptics';
import { Cloud } from './Clouds';
import { Mascot, useReduceMotion, type MascotHandle, type MascotMood } from './Mascot';

const COVER_MS = 200;
const LEAVE_MS = 520;
const DRIFT_MS = 8000;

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
  const [mood, setMood] = useState<MascotMood>(still ? 'happy' : 'alert');
  const [sky] = useState(() => new Animated.Value(0));
  const [gather] = useState(() => new Animated.Value(still ? 1 : 0));
  const [rise] = useState(() => new Animated.Value(still ? 1 : 0));
  const [puff] = useState(() => new Animated.Value(0));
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
    const perform = () => play([
      [0, () => Animated.spring(rise, { toValue: 0.73, friction: 7, tension: 70, ...native }).start()],
      [260, () => mascot.current?.look(-1, 0)],
      [380, () => mascot.current?.look(1, 0)],
      [380, () => {
        mascot.current?.release();
        setMood('happy');
        lightFeedback();
        Animated.spring(rise, { toValue: 1, friction: 4.5, tension: 90, ...native }).start();
        Animated.timing(puff, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), ...native }).start();
      }],
      [900, () => goAway()],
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
  }, [still, sky, gather, rise, puff, drift, goAway, onCovered]);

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

        {/* On the way out it floats up to where Home keeps it. */}
        <Animated.View style={[place(-cat * 0.56, ledge - cat * 1.15), { width: cat, height: cat * 1.15, overflow: 'hidden', transform: [{ translateY: part(-height * 0.17) }, { scale: leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) }] }]}>
          <Animated.View style={{ position: 'absolute', bottom: 0, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [cat, 0] }) }] }}>
            <Mascot ref={mascot} size={cat} mood={mood} />
          </Animated.View>
        </Animated.View>

        {PUFFS.map(({ x, y, r }) => (
          <Animated.View key={x} style={[place(-r, cloudTop + body * 0.12 - r), {
            width: r * 2, height: r * 2, borderRadius: r, backgroundColor: '#FFFFFF',
            opacity: puff.interpolate({ inputRange: [0, 0.05, 0.6, 1], outputRange: [0, 1, 0.8, 0] }),
            transform: [
              { translateX: puff.interpolate({ inputRange: [0, 1], outputRange: [x * body * 0.45, x * body] }) },
              { translateY: puff.interpolate({ inputRange: [0, 1], outputRange: [0, y * body] }) },
              { scale: puff.interpolate({ inputRange: [0, 1], outputRange: [1, 0.4] }) },
            ],
          }]} />
        ))}

        <Animated.View style={[place(-front * 0.86, cloudTop), { opacity: gather, transform: [{ translateX: part(-width * 0.6) }, { scale: grow }] }]}><Cloud shape="left" width={front} /></Animated.View>
        <Animated.View style={[place(-front * 0.14, cloudTop), { opacity: gather, transform: [{ translateX: part(width * 0.6) }, { scale: grow }] }]}><Cloud shape="right" width={front} /></Animated.View>

        <Animated.Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={[styles.title, { top: cloudTop + front / 2 + 24, opacity: gather }]}>{title}</Animated.Text>
      </Pressable>
    </Animated.View>
  );
}

// Bits of cloud knocked loose when the character hops out. x and y are in body widths.
const PUFFS = [
  { x: -1.05, y: -0.42, r: 11 }, { x: -0.72, y: -0.8, r: 8 }, { x: -0.5, y: -0.55, r: 13 },
  { x: 0.52, y: -0.6, r: 12 }, { x: 0.75, y: -0.85, r: 7 }, { x: 1.08, y: -0.4, r: 10 },
];

const styles = StyleSheet.create({
  top: { zIndex: 10 },
  title: { ...typography.h1, position: 'absolute', left: 24, right: 24, textAlign: 'center', color: colors.ink },
});
