/** Points along a curve, for `value.interpolate(...)`. Enough of them that the movement has no corners. */
function curve(at: (t: number) => number, points = 40) {
  const inputRange = Array.from({ length: points + 1 }, (_, i) => i / points);
  return { inputRange, outputRange: inputRange.map(at), extrapolate: 'clamp' as const };
}

/** Eases from one key to the next, like the in-between drawings of an animation. */
function through(keys: [at: number, value: number][]) {
  return (t: number) => {
    const next = keys.findIndex(([at]) => at >= t);
    if (next <= 0) return keys[0][1];
    const [from, a] = keys[next - 1];
    const [to, b] = keys[next];
    return a + (b - a) * (0.5 - Math.cos((Math.PI * (t - from)) / (to - from)) / 2);
  };
}

const LEAVES = 0.21;
const LANDS = 0.72;
const height = (t: number) => {
  if (t <= LEAVES || t >= LANDS) return 0;
  const air = (t - LEAVES) / (LANDS - LEAVES);
  return 4 * air * (1 - air);
};
// Crouch, stretch off the ground, float, reach for the ground, squash, settle.
const tall = through([[0, 1], [0.14, 0.87], [0.26, 1.07], [0.46, 1], [0.68, 1.05], [0.79, 0.87], [0.91, 1.025], [1, 1]]);

/** A jump as a value runs evenly from 0 to 1. Scale it from the feet. */
export const JUMP = {
  ms: 720,
  up: (by: number) => curve((t) => -by * height(t)),
  scaleY: curve(tall),
  scaleX: curve((t) => 1 + (1 - tall(t)) * 0.75),
  /** A happy sway in the air, for the biggest jumps. */
  sway: (() => { const { outputRange, ...rest } = curve((t) => 7 * height(t) * Math.sin(Math.PI * 4 * (t - LEAVES) / (LANDS - LEAVES))); return { ...rest, outputRange: outputRange.map((turn) => `${turn}deg`) }; })(),
  /** The shadow on the ground shrinks and fades as the body leaves it. */
  shadowScale: curve((t) => 1 - 0.3 * height(t)),
  shadowOpacity: curve((t) => 1 - 0.55 * height(t)),
};

/** Rolling from side to side for ever, from -1 to 1, as a value runs evenly from 0 to 1. Slows at each end. */
export const ROLL = { ms: 2600, across: curve((t) => Math.sin(Math.PI * 2 * t), 60) };

/** A press that sinks in quickly and wobbles back, as a value runs evenly from 0 to 1. */
export const SQUISH = {
  ms: 760,
  amount: (still: number, pressed: number) => curve((t) => {
    if (t >= 1) return still;
    const wobble = t < 0.14 ? Math.sin((Math.PI / 2) * (t / 0.14)) : Math.exp(-4.6 * (t - 0.14)) * Math.cos(Math.PI * 3.5 * (t - 0.14)) * (1 - t) / 0.86;
    return still + (pressed - still) * wobble;
  }),
};
