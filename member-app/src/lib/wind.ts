import { Animated, Easing } from 'react-native';

const PERIOD_MS = 180_000;

/**
 * One slow clock, 0 to 1 and round again, that every cloud in the app drifts by. Sharing it means the clouds
 * are where you left them when the screen changes. It only runs while a screen showing clouds is in view.
 */
export const wind = new Animated.Value(0);

let watchers = 0;
let running = false;

function blow(from: number) {
  if (watchers === 0) { running = false; return; }
  Animated.timing(wind, { toValue: 1, duration: (1 - from) * PERIOD_MS, easing: Easing.linear, useNativeDriver: true, isInteraction: false })
    .start(({ finished }) => { if (finished) { wind.setValue(0); blow(0); } });
}

/** Keeps the wind blowing until the returned function is called. */
export function keepWindBlowing(): () => void {
  watchers += 1;
  if (!running) { running = true; wind.stopAnimation(blow); }
  return () => {
    watchers -= 1;
    // Moving to another screen with clouds hands over within a moment; only stop if nobody took over.
    setTimeout(() => { if (watchers === 0 && running) { running = false; wind.stopAnimation(); } }, 400);
  };
}

/**
 * Where a cloud is at each moment: it starts at `x`, drifts off the right edge and comes back in from the left,
 * `laps` whole times per turn of the clock so the start and end always meet.
 */
export function driftAcross(x: number, width: number, span: number, laps: number) {
  const path = span + width;
  const start = (x + width) / path;
  const inputRange = [0];
  const outputRange = [x];
  for (let lap = 1; lap <= laps; lap++) {
    const edge = (lap - start) / laps;
    inputRange.push(edge, edge + 0.00001);
    outputRange.push(span, -width);
  }
  inputRange.push(1);
  outputRange.push(x);
  return wind.interpolate({ inputRange, outputRange });
}
