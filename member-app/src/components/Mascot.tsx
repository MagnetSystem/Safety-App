import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { SQUISH } from '../lib/motion';
import { watchTouch } from '../lib/touch';
import { lightFeedback } from '../services/haptics';

/**
 * calm: breathing, blinking, tail swaying. alert: wide eyes on you. down: watching what is below it.
 * rest: eyes closed, at ease. happy: laughing.
 */
export type MascotMood = 'calm' | 'alert' | 'down' | 'rest' | 'happy';
/** Something it does once, before it goes back to its mood. */
export type MascotAct = 'head' | 'tummy';

/** Lets a screen play with the character directly, without re-rendering it on every touch. */
export type MascotHandle = {
  /** Lean to a side, from -1 (left) to 1 (right), until `release`. */
  look: (x: number) => void;
  release: () => void;
  /** A soft squish, as if pressed with a finger. */
  poke: () => void;
  play: (act: MascotAct) => void;
};

type Box = { left: number; top: number; width: number; height: number };
// The clips are cut from one 720-pixel video frame. The character's own square is 542 of those pixels, starting
// at 66, 107; the tail reaches outside it.
const cut = (left: number, top: number, width: number, height: number): Box => ({ left: (left - 66) / 542, top: (top - 107) / 542, width: width / 542, height: height / 542 });
const STAND = cut(60, 84, 560, 560);

/** `ms` is how long a clip lasts. The ones without it repeat for ever. */
const CLIPS = {
  calm: { source: require('../../assets/mascot/kitten/calm.webp'), box: STAND },
  alert: { source: require('../../assets/mascot/kitten/alert.webp'), box: STAND },
  down: { source: require('../../assets/mascot/kitten/down.webp'), box: STAND },
  rest: { source: require('../../assets/mascot/kitten/rest.webp'), box: STAND },
  happy: { source: require('../../assets/mascot/kitten/happy.webp'), box: STAND },
  // From standing into a mood. Each ends on the picture its mood starts with.
  'alert-in': { source: require('../../assets/mascot/kitten/alert-in.webp'), box: STAND, ms: 644 },
  'down-in': { source: require('../../assets/mascot/kitten/down-in.webp'), box: STAND, ms: 800 },
  'rest-in': { source: require('../../assets/mascot/kitten/rest-in.webp'), box: STAND, ms: 648 },
  'happy-in': { source: require('../../assets/mascot/kitten/happy-in.webp'), box: STAND, ms: 960 },
  head: { source: require('../../assets/mascot/kitten/head.webp'), box: STAND, ms: 2688 },
  tummy: { source: require('../../assets/mascot/kitten/tummy.webp'), box: STAND, ms: 2560 },
} satisfies Record<string, { source: number; box: Box; ms?: number }>;
type Clip = keyof typeof CLIPS;

/** The first picture of each mood, for small uses and for people who turn animations off. */
const STILLS: Record<MascotMood, number> = {
  calm: require('../../assets/mascot/kitten/still-calm.webp'),
  alert: require('../../assets/mascot/kitten/still-alert.webp'),
  down: require('../../assets/mascot/kitten/still-down.webp'),
  rest: require('../../assets/mascot/kitten/still-rest.webp'),
  happy: require('../../assets/mascot/kitten/still-happy.webp'),
};
const FACE = require('../../assets/mascot/kitten/face.webp');

const FEET = '50% 98%';
/** Below this size only the face is shown, because a whole cat would be too small to read. */
const PORTRAIT_BELOW = 56;
/** Touches above this part of the character are on its head. */
const HEAD_ENDS = 0.44;
const FADE_MS = 140;
/** How long a waiting clip needs to draw its first picture. */
const START_MS = 50;
const WARM_MS = 350;
/** Keeps leaning for a moment after a tap, so a quick one is still noticed. */
const LINGER_MS = 600;
const TAP = { ms: 350, slop: 6 };

export function useReduceMotion() {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

const place = (box: Box, size: number) => ({
  position: 'absolute' as const, left: box.left * size, top: box.top * size, width: box.width * size, height: box.height * size,
});

/** Sayaa's character: a fluffy kitten that changes with its mood and enjoys being stroked. */
export function Mascot({ ref, size, mood = 'calm', still = false, playful = false, soon, style }: {
  ref?: React.Ref<MascotHandle>;
  size: number;
  mood?: MascotMood;
  /** Small, repeated uses (avatars, list pictures) keep the picture but skip the movement. */
  still?: boolean;
  /** Reacts to being tapped or stroked. Never for the SOS screens. */
  playful?: boolean;
  /** Moods this screen can change to at any moment, kept ready so they start at once. Read once, when it first shows. */
  soon?: MascotMood[];
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReduceMotion();
  const focused = useIsFocused();
  const moving = !still && !reduceMotion && focused;
  const portrait = still && size < PORTRAIT_BELOW;

  const [appear] = useState(() => new Animated.Value(0));
  const [lean] = useState(() => new Animated.Value(0));
  const [squish] = useState(() => new Animated.Value(0));
  /** The clips cover the still picture once the first of them is showing. */
  const [covered, setCovered] = useState(false);
  const [hearts, setHearts] = useState<{ x: number; y: number; id: number } | null>(null);
  const frame = useRef<View>(null);
  const film = useRef<FilmHandle>(null);

  const [actions] = useState(() => ({
    look: (x: number) => Animated.spring(lean, { toValue: Math.max(-1, Math.min(1, x)), speed: 28, bounciness: 0, useNativeDriver: true }).start(),
    release: () => Animated.timing(lean, { toValue: 0, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(),
    squish: () => {
      squish.setValue(0);
      Animated.timing(squish, { toValue: 1, duration: SQUISH.ms, easing: Easing.linear, useNativeDriver: true }).start();
    },
  }));

  useImperativeHandle(ref, () => ({
    look: (x) => { if (!reduceMotion) actions.look(x); },
    release: actions.release,
    poke: () => { if (!reduceMotion) actions.squish(); },
    play: (act) => film.current?.play(act),
  }), [actions, reduceMotion]);

  const shown = () => Animated.timing(appear, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start();

  // Leans to a finger anywhere on the screen, and reacts to one on its fur. It only listens, so buttons still work.
  useEffect(() => {
    if (still || !focused) return;
    let box: { x: number; y: number; width: number; height: number } | null = null;
    let from: { x: number; y: number; at: number } | null = null;
    let touch: { x: number; y: number } | null = null;
    let far = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let stroke: ReturnType<typeof setTimeout> | undefined;

    const follow = () => {
      if (box && touch && moving) actions.look((touch.x - box.x - box.width / 2) / box.width);
    };
    const react = (point: { x: number; y: number }) => {
      if (!playful || !box) return;
      const x = (point.x - box.x) / box.width;
      const y = (point.y - box.y) / box.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      lightFeedback();
      if (!moving) return;
      actions.squish();
      film.current?.play(y < HEAD_ENDS ? 'head' : 'tummy');
      setHearts({ x, y, id: Date.now() });
    };

    const stop = watchTouch((point) => {
      if (!point) {
        clearTimeout(stroke);
        if (from && far < TAP.slop && Date.now() - from.at < TAP.ms) react(from);
        from = null; touch = null; box = null;
        settle = setTimeout(actions.release, LINGER_MS);
        return;
      }
      touch = point;
      if (from) {
        far = Math.max(far, Math.hypot(point.x - from.x, point.y - from.y));
        follow();
        return;
      }
      clearTimeout(settle);
      from = { ...point, at: Date.now() };
      far = 0;
      stroke = setTimeout(() => { if (touch) react(touch); }, TAP.ms);
      // Measured on each new touch, because the page may have scrolled since the last one.
      frame.current?.measure((_x, _y, width, height, pageX, pageY) => {
        if (!width) return;
        box = { x: pageX, y: pageY, width, height };
        follow();
      });
    });
    return () => { stop(); clearTimeout(settle); clearTimeout(stroke); actions.release(); };
  }, [still, focused, moving, playful, actions]);

  if (portrait) {
    return (
      <Animated.View pointerEvents="none" {...HIDDEN} style={[{ width: size, height: size, opacity: appear }, style]}>
        <Image source={FACE} cachePolicy="memory" onDisplay={shown} style={StyleSheet.absoluteFill} contentFit="contain" />
      </Animated.View>
    );
  }

  return (
    <View ref={frame} pointerEvents="none" {...HIDDEN} style={[{ width: size, height: size }, style]}>
      {/* Leans and squashes from its feet, so they stay planted. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: appear, transformOrigin: FEET }, {
        transform: [
          { rotate: lean.interpolate({ inputRange: [-1, 1], outputRange: ['-3deg', '3deg'] }) },
          { scaleX: squish.interpolate(SQUISH.amount(1, 1.08)) },
          { scaleY: squish.interpolate(SQUISH.amount(1, 0.88)) },
        ],
      }]}>
        <Image source={STILLS[mood]} cachePolicy="memory" onDisplay={shown} style={[place(STAND, size), { opacity: covered ? 0 : 1 }]} contentFit="fill" />
        {moving && <Film ref={film} size={size} mood={mood} playful={playful} soon={soon} onCover={setCovered} />}
      </Animated.View>
      {hearts && moving && <Hearts key={hearts.id} left={hearts.x * size} top={hearts.y * size} size={size} onDone={() => setHearts(null)} />}
    </View>
  );
}

const HIDDEN = { accessible: false, importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true } as const;

type FilmHandle = { play: (act: MascotAct) => void };
type Player = { image: Image; opacity: Animated.Value };

const ORDER = Object.keys(CLIPS) as Clip[];
const into = (mood: MascotMood): Clip => (mood === 'calm' ? 'calm' : `${mood}-in`);

/**
 * Decides which clip shows. Reading a clip takes long enough to see, so the ones that may come next are
 * loaded beforehand and wait, stopped and invisible, until it is their turn.
 */
function direct(first: Clip, startMood: MascotMood, waiting: Clip[], setCast: (cast: Clip[]) => void, onCover: (covered: boolean) => void) {
  const players = new Map<Clip, Player>();
  let mood = startMood;
  let wanted = first;
  let showing: Clip | null = null;
  let warm: Clip[] = [];
  let next: ReturnType<typeof setTimeout> | undefined;
  let warming: ReturnType<typeof setInterval> | undefined;

  const lasts = (clip: Clip) => (CLIPS[clip] as { ms?: number }).ms;
  const after = (clip: Clip): Clip => (clip.endsWith('-in') ? (clip.slice(0, -3) as Clip) : into(mood));
  const recast = () => {
    const needed = new Set<Clip | null>([showing, wanted, lasts(wanted) ? after(wanted) : null, ...warm]);
    setCast(ORDER.filter((clip) => needed.has(clip)));
  };

  const show = (clip: Clip) => {
    const player = players.get(clip);
    if (!player) return;
    const from = showing;
    const old = from ? players.get(from) : undefined;
    showing = clip;
    player.image.startAnimating()?.catch(() => {});

    const ms = lasts(clip);
    clearTimeout(next);
    // The next one starts a moment early, so it is already moving when this one stops.
    if (ms) next = setTimeout(() => want(after(clip)), ms - START_MS);

    const settled = ({ finished }: { finished: boolean }) => {
      if (!finished || showing !== clip) return;
      players.forEach((other, name) => {
        if (name === clip) return;
        other.opacity.setValue(0);
        other.image.stopAnimating()?.catch(() => {});
      });
      recast();
    };
    if (!old || from === clip) {
      player.opacity.setValue(1);
      setTimeout(() => onCover(true), START_MS * 2);
      warming ??= setInterval(() => {
        // One at a time, once the screen has settled.
        if (warm.length === waiting.length) { clearInterval(warming); return; }
        warm = waiting.slice(0, warm.length + 1);
        recast();
      }, WARM_MS);
      return;
    }
    // The clip into a mood ends on the mood's first picture, so there is nothing to blend.
    const duration = from === `${clip}-in` ? 0 : FADE_MS;
    const blend = { duration, delay: START_MS, useNativeDriver: true };
    if (ORDER.indexOf(clip) > ORDER.indexOf(from as Clip)) {
      Animated.timing(player.opacity, { toValue: 1, ...blend }).start(settled);
    } else {
      // It sits underneath, so the one on top fades away instead.
      player.opacity.setValue(1);
      Animated.timing(old.opacity, { toValue: 0, ...blend }).start(settled);
    }
  };

  const want = (clip: Clip) => {
    clearTimeout(next);
    wanted = clip;
    recast();
    // One that repeats for ever just carries on.
    if (players.has(clip) && (clip !== showing || lasts(clip))) show(clip);
  };

  return {
    arrive: (clip: Clip, player: Player) => {
      if (players.has(clip)) return;
      players.set(clip, player);
      if (clip === wanted && clip !== showing) show(clip);
    },
    leave: (clip: Clip) => { players.delete(clip); },
    play: (act: MascotAct) => { if (wanted !== act) want(act); },
    feel: (now: MascotMood) => { if (now !== mood) { mood = now; want(into(now)); } },
    stop: () => { clearTimeout(next); clearInterval(warming); onCover(false); },
  };
}

function Film({ ref, size, mood, playful, soon, onCover }: {
  ref: React.Ref<FilmHandle>; size: number; mood: MascotMood; playful: boolean; soon?: MascotMood[]; onCover: (covered: boolean) => void;
}) {
  const [first] = useState<Clip>(mood);
  const [cast, setCast] = useState<Clip[]>([first]);
  const [director] = useState(() => direct(
    first, mood, ['calm', ...(playful ? ['head', 'tummy'] as const : []), ...(soon ?? []).map(into)], setCast, onCover,
  ));

  useImperativeHandle(ref, () => ({ play: director.play }), [director]);
  useEffect(() => { director.feel(mood); }, [director, mood]);
  useEffect(() => director.stop, [director]);

  return cast.map((clip) => <FilmPlayer key={clip} clip={clip} size={size} onArrive={director.arrive} onLeave={director.leave} />);
}

function FilmPlayer({ clip, size, onArrive, onLeave }: { clip: Clip; size: number; onArrive: (clip: Clip, player: Player) => void; onLeave: (clip: Clip) => void }) {
  const [opacity] = useState(() => new Animated.Value(0));
  const image = useRef<Image>(null);
  const { source, box } = CLIPS[clip];
  useEffect(() => () => onLeave(clip), [clip, onLeave]);
  return (
    <Animated.View style={[place(box, size), { opacity }]}>
      <Image
        ref={image}
        source={source}
        autoplay={false}
        // Never cached. In memory, two kittens would share one player. On disk, Android names a copy after a number
        // that changes with each build, so an update could show the wrong clip.
        cachePolicy="none"
        onDisplay={() => { if (image.current) onArrive(clip, { image: image.current, opacity }); }}
        style={StyleSheet.absoluteFill}
        contentFit="fill"
      />
    </Animated.View>
  );
}

const HEARTS = [{ x: -0.13, rise: 0.3, width: 0.075, wait: 0.12 }, { x: 0.02, rise: 0.42, width: 0.1, wait: 0 }, { x: 0.15, rise: 0.27, width: 0.065, wait: 0.2 }];

/** A few hearts that float up from where it was touched. */
function Hearts({ left, top, size, onDone }: { left: number; top: number; size: number; onDone: () => void }) {
  const [time] = useState(() => new Animated.Value(0));
  const done = useRef(onDone);
  useEffect(() => {
    const float = Animated.timing(time, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: true });
    float.start(({ finished }) => { if (finished) done.current(); });
    return () => float.stop();
  }, [time]);

  return HEARTS.map(({ x, rise, width, wait }) => {
    const w = width * size;
    return (
      <Animated.View key={x} style={{ position: 'absolute', left: left + x * size - w / 2, top: top - w, width: w, height: w,
        opacity: time.interpolate({ inputRange: [wait, wait + 0.15, 0.7, 1], outputRange: [0, 1, 1, 0], extrapolate: 'clamp' }),
        transform: [
          { translateY: time.interpolate({ inputRange: [wait, 1], outputRange: [0, -rise * size], extrapolate: 'clamp' }) },
          { scale: time.interpolate({ inputRange: [wait, wait + 0.2], outputRange: [0.3, 1], extrapolate: 'clamp' }) },
        ],
      }}>
        <Svg width={w} height={w} viewBox="0 0 24 24"><Path d="M12 21C5 15.5 2 12 2 8a5.2 5.2 0 0 1 10-2 5.2 5.2 0 0 1 10 2c0 4-3 7.5-10 13z" fill="#FF7A8A" /></Svg>
      </Animated.View>
    );
  });
}
