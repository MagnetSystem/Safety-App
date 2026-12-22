import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera, Check, MapPin, PencilLine, Plus, Siren, UserRound } from 'lucide-react-native';
import { colors, fonts, glassSurface, radius, spacing, typography } from '../constants/theme';
import { lightFeedback, successFeedback, tapFeedback } from '../services/haptics';

/** The hands-on part of each intro page. None of it is required, and none of it leaves the phone. */

/** Room every page keeps under the character, so it does not move between pages. */
export const PLAY_HEIGHT = 112;
const SOS_WIDTH = 214;
const HOLD_MS = 2000;

function Caption({ children, good }: { children: string; good?: boolean }) {
  return <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2} style={[styles.caption, good && styles.captionGood]}>{children}</Text>;
}

/** Springs from 0 to 1 when `on`; jumps straight there for people who prefer less motion. */
function usePop(on: boolean, still: boolean, delay = 0) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on || still) { value.setValue(on ? 1 : 0); return; }
    const run = Animated.spring(value, { toValue: 1, friction: 4, tension: 90, delay, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [on, still, delay, value]);
  return value;
}

/** A slow beckoning pulse on things that are waiting to be touched. */
function useBeckon(on: boolean) {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    value.setValue(0);
    if (!on) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.delay(500),
      Animated.timing(value, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(value, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [on, value]);
  return value;
}

const LINES = ['Tap me!', 'Hehe, that tickles', 'One more!', 'Wheee!'];

export function Hello({ pokes }: { pokes: number }) {
  return (
    <View style={styles.bubble}>
      <View style={styles.bubbleTailRow}><View style={styles.bubbleTail} /></View>
      <Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.2} style={styles.bubbleText}>
        {pokes === 0 ? LINES[0] : LINES[((pokes - 1) % 3) + 1]}
      </Text>
    </View>
  );
}

export type PracticeState = 'idle' | 'holding' | 'short' | 'done';

/** The same 2-second hold as the real SOS button. It only changes this screen; it cannot send anything. */
export function PracticeSos({ active, still, onState }: { active: boolean; still: boolean; onState: (state: PracticeState) => void }) {
  const [state, setState] = useState<PracticeState>('idle');
  const [fill] = useState(() => new Animated.Value(0));
  const holding = useRef(false);
  const again = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beckon = useBeckon(active && !still && (state === 'idle' || state === 'short'));

  const move = (next: PracticeState) => { setState(next); onState(next); };
  const empty = () => Animated.timing(fill, { toValue: 0, duration: 220, useNativeDriver: true }).start();
  const finish = () => {
    holding.current = false;
    successFeedback();
    move('done');
    again.current = setTimeout(() => { empty(); move('idle'); }, 3200);
  };

  useEffect(() => () => { if (again.current) clearTimeout(again.current); }, []);

  const press = () => {
    if (state === 'done') return;
    holding.current = true;
    tapFeedback();
    move('holding');
    fill.setValue(0);
    Animated.timing(fill, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
      if (finished && holding.current) finish();
    });
  };
  const release = () => {
    if (!holding.current) return;
    holding.current = false;
    empty();
    move('short');
  };

  return (
    <View style={styles.play}>
      <View style={{ width: SOS_WIDTH, height: 64 }}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sosWave, {
          opacity: beckon.interpolate({ inputRange: [0, 0.05, 1], outputRange: [0, 0.32, 0] }),
          transform: [{ scaleX: beckon.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) }, { scaleY: beckon.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }],
        }]} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Practice SOS button"
          accessibilityHint="Try the two second hold. This is practice and sends nothing."
          onAccessibilityTap={finish}
          onPressIn={press}
          onPressOut={release}
          style={[styles.sos, state === 'done' && styles.sosDone]}
        >
          {state !== 'done' && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.sosFill, { transform: [{ translateX: fill.interpolate({ inputRange: [0, 1], outputRange: [-SOS_WIDTH, 0] }) }] }]} />}
          <View style={styles.sosIcon}>
            {state === 'done' ? <Check size={22} color={colors.success} strokeWidth={3} /> : <Siren size={21} color={colors.error} strokeWidth={2.2} />}
          </View>
          <Text allowFontScaling={false} style={styles.sosText}>
            {state === 'done' ? "That's it!" : state === 'holding' ? 'Keep holding' : 'Hold to try'}
          </Text>
        </Pressable>
      </View>
      <Caption good={state === 'done'}>{state === 'short' ? 'Almost! Hold it for 2 seconds.' : 'Just practice. Nothing gets sent.'}</Caption>
    </View>
  );
}

const PARTS = [
  { label: 'What', icon: PencilLine },
  { label: 'Where', icon: MapPin },
  { label: 'Photo', icon: Camera },
];

function Part({ label, icon: Icon, on, still, onPress }: (typeof PARTS)[number] & { on: boolean; still: boolean; onPress: () => void }) {
  const pop = usePop(on, still);
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={`Add ${label.toLowerCase()}`} accessibilityState={{ selected: on }}
      onPress={onPress} style={({ pressed }) => [styles.part, on && styles.partOn, pressed && styles.pressed]}
    >
      <Icon size={24} color={on ? colors.success : colors.primaryInk} strokeWidth={2.1} />
      <Text allowFontScaling={false} style={[styles.partText, on && { color: colors.success }]}>{label}</Text>
      <Animated.View pointerEvents="none" style={[styles.partTick, { opacity: pop, transform: [{ scale: pop }] }]}><Check size={12} color="#FFFFFF" strokeWidth={3.4} /></Animated.View>
    </Pressable>
  );
}

function Step({ label, index, still }: { label: string; index: number; still: boolean }) {
  const pop = usePop(true, still, 450 + index * 520);
  return (
    <View style={styles.step}>
      <View style={styles.stepSlot}>
        <Animated.View style={[styles.stepTick, { opacity: pop, transform: [{ scale: pop }] }]}><Check size={13} color="#FFFFFF" strokeWidth={3.2} /></Animated.View>
      </View>
      <Text allowFontScaling={false} style={styles.stepText}>{label}</Text>
    </View>
  );
}

/** Tap three parts to fill in a pretend report, then watch it move along. */
export function BuildReport({ still, onAdd }: { still: boolean; onAdd: (complete: boolean) => void }) {
  const [added, setAdded] = useState<string[]>([]);
  const [sent, setSent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const add = (label: string) => {
    if (added.includes(label)) return;
    const next = [...added, label];
    const complete = next.length === PARTS.length;
    setAdded(next);
    if (complete) { successFeedback(); timer.current = setTimeout(() => setSent(true), 650); } else lightFeedback();
    onAdd(complete);
  };

  if (sent) {
    return (
      <View style={styles.play}>
        <View accessible accessibilityLabel="Example report: submitted, under review, resolved" style={styles.report}>
          {['Submitted', 'Under review', 'Resolved'].map((label, i) => <Step key={label} label={label} index={i} still={still} />)}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.play}>
      <View style={styles.row}>
        {PARTS.map((p) => <Part key={p.label} {...p} on={added.includes(p.label)} still={still} onPress={() => add(p.label)} />)}
      </View>
      <Caption>{added.length === 0 ? 'Tap each one to add it' : added.length < PARTS.length ? 'Keep going' : 'Ready to send'}</Caption>
    </View>
  );
}

const PEOPLE = [
  { name: 'first', bg: colors.primaryTint, ink: colors.primaryInk },
  { name: 'second', bg: colors.warningTint, ink: colors.warning },
  { name: 'third', bg: colors.successTint, ink: colors.success },
];

function Person({ name, bg, ink, on, still, onPress }: (typeof PEOPLE)[number] & { on: boolean; still: boolean; onPress: () => void }) {
  const pop = usePop(on, still);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Add ${name} person`} accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [styles.person, pressed && styles.pressed]}>
      <Plus size={24} color={colors.mutedink} strokeWidth={2.2} />
      <Animated.View pointerEvents="none" style={[styles.personOn, { backgroundColor: bg, opacity: pop, transform: [{ scale: pop }] }]}>
        <UserRound size={28} color={ink} strokeWidth={2.1} />
      </Animated.View>
    </Pressable>
  );
}

/** Tap the empty circles to fill them. */
export function PickPeople({ still, onAdd }: { still: boolean; onAdd: (complete: boolean) => void }) {
  const [added, setAdded] = useState<string[]>([]);
  const complete = added.length === PEOPLE.length;
  const add = (name: string) => {
    if (added.includes(name)) return;
    const full = added.length + 1 === PEOPLE.length;
    setAdded([...added, name]);
    if (full) successFeedback(); else lightFeedback();
    onAdd(full);
  };
  return (
    <View style={styles.play}>
      <View style={styles.row}>
        {PEOPLE.map((p) => <Person key={p.name} {...p} on={added.includes(p.name)} still={still} onPress={() => add(p.name)} />)}
      </View>
      <Caption good={complete}>{complete ? "They've got your back" : added.length ? 'Who else?' : 'Tap to add someone'}</Caption>
    </View>
  );
}

export type BurstHandle = { fire: () => void };
const SPARKS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 + 0.2;
  return { x: Math.cos(angle), y: Math.sin(angle), far: i % 2 ? 1 : 0.78, size: i % 3 ? 10 : 15, color: [colors.lavender, colors.sun, colors.rose, colors.leaf][i % 4] };
});

/** A ring of confetti dots flying out from behind the character. */
export function Burst({ ref, reach }: { ref: React.Ref<BurstHandle>; reach: number }) {
  const [t] = useState(() => new Animated.Value(0));
  useImperativeHandle(ref, () => ({
    fire: () => {
      t.setValue(0);
      Animated.timing(t, { toValue: 1, duration: 950, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => t.setValue(0));
    },
  }), [t]);
  return (
    <View pointerEvents="none" style={styles.burst}>
      {SPARKS.map((s, i) => (
        <Animated.View key={i} style={{
          position: 'absolute', width: s.size, height: s.size, borderRadius: s.size / 2, backgroundColor: s.color,
          opacity: t.interpolate({ inputRange: [0, 0.08, 0.65, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, s.x * reach * s.far] }) },
            { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, s.y * reach * s.far] }) },
            { scale: t.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.3, 1, 0.6] }) },
          ],
        }} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  play: { alignItems: 'center', justifyContent: 'center', height: PLAY_HEIGHT, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  pressed: { transform: [{ scale: 0.94 }] },
  caption: { ...typography.caption, fontFamily: fonts.medium, color: colors.subink, textAlign: 'center' },
  captionGood: { color: colors.success, fontFamily: fonts.semibold },

  bubble: { ...glassSurface, overflow: 'visible', borderRadius: radius.lg, paddingHorizontal: spacing.lg, paddingVertical: 10, marginTop: spacing.md },
  bubbleTailRow: { position: 'absolute', top: -7, left: 0, right: 0, alignItems: 'center' },
  bubbleTail: { width: 12, height: 12, backgroundColor: colors.surface, transform: [{ rotate: '45deg' }], borderTopWidth: 1.5, borderLeftWidth: 1.5, borderColor: colors.edge },
  bubbleText: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21, color: colors.ink },

  sosWave: { borderRadius: 32, backgroundColor: colors.error },
  sos: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 32, overflow: 'hidden', backgroundColor: colors.error, paddingHorizontal: 10 },
  sosDone: { backgroundColor: colors.success },
  sosFill: { backgroundColor: colors.errorDeep },
  sosIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  sosText: { flex: 1, textAlign: 'center', paddingRight: 16, fontFamily: fonts.bold, fontSize: 18, color: '#FFFFFF' },

  part: { ...glassSurface, overflow: 'visible', width: 76, height: 72, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: 4 },
  partOn: { backgroundColor: colors.successTint },
  partText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.ink },
  partTick: { position: 'absolute', top: -7, right: -7, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },

  report: { ...glassSurface, borderRadius: radius.lg, paddingVertical: 10, paddingHorizontal: spacing.lg, gap: 5, minWidth: 176 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepSlot: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.neutralTint },
  stepTick: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.ink },

  person: { width: 66, height: 66, borderRadius: 33, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.mutedink, alignItems: 'center', justifyContent: 'center' },
  personOn: { position: 'absolute', left: -2, top: -2, width: 66, height: 66, borderRadius: 33, borderWidth: 2, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },

  burst: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
