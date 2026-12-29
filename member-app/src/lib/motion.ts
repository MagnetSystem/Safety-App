/** Points along a curve, for `value.interpolate(...)`. Enough of them that the movement has no corners. */
function curve(at: (t: number) => number, points = 40) {
  const inputRange = Array.from({ length: points + 1 }, (_, i) => i / points);
  return { inputRange, outputRange: inputRange.map(at), extrapolate: 'clamp' as const };
}

/** A press that sinks in quickly and wobbles back, as a value runs evenly from 0 to 1. */
export const SQUISH = {
  ms: 760,
  amount: (still: number, pressed: number) => curve((t) => {
    if (t >= 1) return still;
    const wobble = t < 0.14 ? Math.sin((Math.PI / 2) * (t / 0.14)) : Math.exp(-4.6 * (t - 0.14)) * Math.cos(Math.PI * 3.5 * (t - 0.14)) * (1 - t) / 0.86;
    return still + (pressed - still) * wobble;
  }),
};
