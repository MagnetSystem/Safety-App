import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Screen } from '../../src/components/PhoneFrame';
import { CloudBackdrop, MascotHero, PawShadow } from '../../src/components/Scenery';
import { useReduceMotion, type MascotHandle, type MascotMood } from '../../src/components/Mascot';
import { BuildReport, Burst, Hello, PickPeople, PLAY_HEIGHT, PracticeSos, type BurstHandle, type PracticeState } from '../../src/components/IntroPlay';
import { Button } from '../../src/components/admin-kit';
import { lightFeedback } from '../../src/services/haptics';
import { markIntroSeen } from '../../src/lib/intro';
import { JUMP } from '../../src/lib/motion';
import { colors, gradients, spacing, typography } from '../../src/constants/theme';

const PAGES: { title: string; body: string; mood: MascotMood }[] = [
  { title: "Hi, I'm Sayaa", body: "I'm here for the moments that don't feel safe. Swipe and I'll show you around.", mood: 'calm' },
  { title: 'Need help? Slide SOS', body: 'Slide it to the right to alert your safety team and trusted contacts.', mood: 'alert' },
  { title: 'Report what happened', body: 'Add what you can, then follow each update in My reports.', mood: 'down' },
  { title: 'Pick people you trust', body: "Add up to 5 family or friends. They're alerted only when you press SOS.", mood: 'calm' },
];
const LAST = PAGES.length - 1;
const SOS_PAGE = 1;
const DOT_STEP = 20;

/** Shown once, before the first sign-in. One character travels through every page and reacts to what you do. */
export default function IntroScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const scroller = useRef<ScrollView>(null);
  const mascot = useRef<MascotHandle>(null);
  const burst = useRef<BurstHandle>(null);
  const cheerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [area, setArea] = useState({ width: 0, height: 0 });
  const [textHeight, setTextHeight] = useState(0);
  const [page, setPage] = useState(0);
  const [cheering, setCheering] = useState(true);
  const [pokes, setPokes] = useState(0);
  const [practice, setPractice] = useState<PracticeState>('idle');
  const [scrollX] = useState(() => new Animated.Value(0));
  const [entrance] = useState(() => new Animated.Value(0));
  const [jump] = useState(() => new Animated.Value(0));
  const [big] = useState(() => new Animated.Value(0));

  const { width } = area;
  const ready = width > 0 && textHeight > 0;

  const cheer = (ms: number) => {
    setCheering(true);
    if (cheerTimer.current) clearTimeout(cheerTimer.current);
    cheerTimer.current = setTimeout(() => setCheering(false), ms);
  };

  // The character drops in, smiles hello, then opens its eyes and looks around.
  useEffect(() => {
    if (!ready) return;
    if (reduceMotion) entrance.setValue(1);
    else Animated.spring(entrance, { toValue: 1, friction: 6, tension: 38, useNativeDriver: true }).start();
    cheerTimer.current = setTimeout(() => setCheering(false), 2400);
    return () => { if (cheerTimer.current) clearTimeout(cheerTimer.current); };
  }, [ready, reduceMotion, entrance]);

  useEffect(() => {
    if (!width) return;
    let last = 0;
    let settle: ReturnType<typeof setTimeout>;
    const id = scrollX.addListener(({ value }) => {
      // While pages move, it looks where you are heading.
      if (Math.abs(value - last) > 1) mascot.current?.look(value > last ? 0.9 : -0.9, 0);
      last = value;
      clearTimeout(settle);
      settle = setTimeout(() => mascot.current?.release(), 160);
      setPage(Math.max(0, Math.min(LAST, Math.round(value / width))));
    });
    return () => { clearTimeout(settle); scrollX.removeListener(id); };
  }, [scrollX, width]);

  const goTo = (index: number) => scroller.current?.scrollTo({ x: index * width, animated: !reduceMotion });

  const finish = async () => {
    await markIntroSeen();
    router.replace('/(auth)/welcome' as any);
  };

  // Android back steps to the previous page before it leaves the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (page === 0) return false;
      scroller.current?.scrollTo({ x: (page - 1) * width, animated: true });
      return true;
    });
    return () => sub.remove();
  }, [page, width]);

  const leap = useCallback((high: boolean) => {
    if (reduceMotion) return;
    // The curves in JUMP hold the timing, so the values themselves run evenly.
    const run = (value: Animated.Value) => {
      value.setValue(0);
      Animated.timing(value, { toValue: 1, duration: high ? JUMP.ms * 1.3 : JUMP.ms, easing: Easing.linear, useNativeDriver: true }).start();
    };
    run(jump);
    if (high) run(big);
  }, [reduceMotion, jump, big]);

  // It jumps along to every new page. A whole jump each time, however fast or slow the swipe was.
  const shownPage = useRef(0);
  useEffect(() => {
    if (shownPage.current === page) return;
    shownPage.current = page;
    leap(false);
  }, [page, leap]);

  const poke = () => {
    const next = pokes + 1;
    setPokes(next);
    lightFeedback();
    if (next % 3 !== 0) mascot.current?.poke();
    cheer(1300);
    // Every third tap earns a big jump.
    if (next % 3 === 0) { leap(true); if (!reduceMotion) burst.current?.fire(); }
  };

  const celebrate = (complete: boolean) => {
    if (!complete) { mascot.current?.poke(); cheer(700); return; }
    cheer(2600);
    leap(false);
    if (!reduceMotion) burst.current?.fire();
  };

  const onPractice = (state: PracticeState) => {
    setPractice(state);
    if (state === 'done') celebrate(true);
  };

  const w = width || 1;
  const stageHeight = Math.max(area.height - textHeight, 0);
  const ringWidth = Math.max(150, Math.min(w * 0.82, (stageHeight - PLAY_HEIGHT) / 0.75, 360));
  const ringHeight = ringWidth * 0.75;
  const ringTop = Math.max(0, (stageHeight - ringHeight - PLAY_HEIGHT) / 2);
  const bodySize = ringWidth * 0.68;

  // It leans into the swipe and straightens up again, following the finger in a smooth wave.
  const stops = Array.from({ length: LAST * 12 + 1 }, (_, i) => i / 12);
  const lean = scrollX.interpolate({ inputRange: stops.map((s) => s * w), outputRange: stops.map((s) => `${reduceMotion ? 0 : -5 * Math.sin(Math.PI * (s % 1)) ** 2}deg`), extrapolate: 'clamp' });
  const drop = entrance.interpolate({ inputRange: [0, 1], outputRange: [-stageHeight * 0.8, 0] });
  const rose = scrollX.interpolate({ inputRange: [0, w, w * 2], outputRange: [0, 1, 0], extrapolate: 'clamp' });
  const drift = scrollX.interpolate({ inputRange: [0, LAST * w], outputRange: reduceMotion ? [0, 0] : [w * 0.05, -w * 0.05], extrapolate: 'clamp' });

  const mood: MascotMood = cheering ? 'happy' : page === SOS_PAGE && practice === 'sliding' ? 'down' : PAGES[page].mood;

  const playFor = (index: number) => [
    <Hello key="hello" pokes={pokes} />,
    <PracticeSos key="sos" onState={onPractice} />,
    <BuildReport key="report" still={reduceMotion} onAdd={celebrate} />,
    <PickPeople key="people" still={reduceMotion} onAdd={celebrate} />,
  ][index];

  return (
    <Screen padded={false}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift }, { scale: 1.12 }] }]}><CloudBackdrop /></Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: rose }]}>
        <LinearGradient colors={gradients.alertBackground} style={StyleSheet.absoluteFill} />
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: drift }, { scale: 1.12 }] }]}><CloudBackdrop tone="alert" /></Animated.View>
      </Animated.View>

      <View style={[styles.top, { paddingTop: Math.max(insets.top, 12) + 4 }]}>
        {/* The slot stays on the last page so nothing below it jumps. */}
        <View style={styles.skipSlot}>
          {page < LAST && (
            <Pressable accessibilityRole="button" accessibilityLabel="Skip introduction" onPress={finish} hitSlop={8} style={styles.skip}>
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          )}
        </View>
      </View>

      <View
        style={styles.area}
        onLayout={(e) => { const l = e.nativeEvent.layout; setArea({ width: l.width, height: l.height }); }}
      >
        {ready && (
          <View pointerEvents="none" style={[styles.stage, { top: ringTop, height: ringHeight }]}>
            <Burst ref={burst} reach={ringWidth * 0.62} />
            <Animated.View style={{ position: 'absolute', top: ringHeight * 0.03 + bodySize * 0.85, opacity: Animated.multiply(entrance.interpolate({ inputRange: [0.5, 1], outputRange: [0, 1], extrapolate: 'clamp' }), jump.interpolate(JUMP.shadowOpacity)), transform: [{ scale: jump.interpolate(JUMP.shadowScale) }] }}>
              <PawShadow size={bodySize} />
            </Animated.View>
            <Animated.View style={{
              opacity: entrance.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [
                { translateY: drop },
                { translateY: jump.interpolate(JUMP.up(ringHeight * 0.22)) },
                { translateY: big.interpolate(JUMP.up(ringHeight * 0.16)) },
                { rotate: big.interpolate(JUMP.sway) },
              ],
            }}>
              {/* Squashes, stretches and leans from its feet. */}
              <Animated.View style={{ transformOrigin: '50% 91%', transform: [{ rotate: lean }, { scaleX: jump.interpolate(JUMP.scaleX) }, { scaleY: jump.interpolate(JUMP.scaleY) }] }}>
                <MascotHero mascot={mascot} width={ringWidth} mood={mood} shadow={false} />
              </Animated.View>
            </Animated.View>
          </View>
        )}

        {width > 0 && (
          <Animated.ScrollView
            ref={scroller}
            horizontal
            pagingEnabled
            bounces={false}
            // Sliding the practice SOS should not turn the page.
            scrollEnabled={practice !== 'sliding'}
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={16}
            style={StyleSheet.absoluteFill}
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })}
          >
            {PAGES.map((p, i) => (
              <View key={p.title} style={{ width, height: area.height, justifyContent: 'flex-end' }}>
                {ready && (
                  <>
                    <Pressable
                      accessibilityRole="button" accessibilityLabel="Sayaa, a fluffy orange cat" accessibilityHint="Tap to say hello"
                      onPress={poke}
                      style={{ position: 'absolute', top: ringTop + ringHeight * 0.03, left: (width - bodySize) / 2, width: bodySize, height: bodySize }}
                    />
                    <View style={[styles.play, { top: ringTop + ringHeight }]}>{playFor(i)}</View>
                  </>
                )}
                <View style={styles.words} onLayout={(e) => { const h = e.nativeEvent.layout.height; setTextHeight((old) => Math.max(old, h)); }}>
                  <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={styles.title}>{p.title}</Text>
                  <Text maxFontSizeMultiplier={1.4} style={styles.body}>{p.body}</Text>
                </View>
              </View>
            ))}
          </Animated.ScrollView>
        )}
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
        <View accessible accessibilityLabel={`Page ${page + 1} of ${PAGES.length}`} style={styles.dots}>
          {PAGES.map((p) => <View key={p.title} style={styles.dotSlot}><View style={styles.dot} /></View>)}
          <Animated.View style={[styles.dotActive, {
            transform: [{ translateX: scrollX.interpolate({ inputRange: [0, LAST * w], outputRange: [0, LAST * DOT_STEP], extrapolate: 'clamp' }) }],
          }]} />
        </View>
        <Button label={page === LAST ? 'Get started' : 'Next'} onPress={() => (page === LAST ? finish() : goTo(page + 1))} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { alignItems: 'flex-end', paddingHorizontal: spacing.md },
  skipSlot: { minHeight: 44 },
  skip: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center' },
  skipText: { ...typography.label, fontSize: 16, color: colors.subink },
  area: { flex: 1 },
  stage: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  play: { position: 'absolute', left: 0, right: 0, height: PLAY_HEIGHT, alignItems: 'center' },
  words: { paddingHorizontal: spacing.xxl, paddingBottom: spacing.xl, gap: spacing.sm, alignItems: 'center' },
  title: { ...typography.h1, lineHeight: 38, color: colors.ink, textAlign: 'center' },
  body: { ...typography.body, color: colors.subink, textAlign: 'center', maxWidth: 320 },
  footer: { paddingHorizontal: spacing.xl, gap: spacing.xl },
  dots: { flexDirection: 'row', alignSelf: 'center' },
  dotSlot: { width: DOT_STEP, height: 8, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.ink, opacity: 0.18 },
  dotActive: { position: 'absolute', left: 0, top: 0, width: DOT_STEP, height: 8, borderRadius: 4, backgroundColor: colors.action },
});
