import type { GestureResponderEvent } from 'react-native';

type Point = { x: number; y: number };
/** Gets the finger's place on the page, or null once it lifts or starts scrolling. */
type Watcher = (point: Point | null) => void;

const watchers = new Set<Watcher>();

/** Follows the finger anywhere in the app. Returns an unregister function. */
export function watchTouch(watcher: Watcher): () => void {
  watchers.add(watcher);
  return () => { watchers.delete(watcher); };
}

/** For gestures the native side takes over, which the root view stops hearing about. */
export const tellTouch = (point: Point | null) => watchers.forEach((watcher) => watcher(point));
const at = (e: GestureResponderEvent) => tellTouch({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });

/** For the root view. These only listen: they never take a touch away from a button, a scroll or the SOS slider. */
export const touchReporter = {
  onTouchStart: at,
  onTouchMove: at,
  onTouchEnd: (e: GestureResponderEvent) => { if (!e.nativeEvent.touches?.length) tellTouch(null); },
  onTouchCancel: () => tellTouch(null),
};
