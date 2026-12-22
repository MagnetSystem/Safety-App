import { Keyboard } from 'react-native';

type Player = (title: string, covered: () => void) => void;
let player: Player | null = null;
let over: Promise<void> = Promise.resolve();
let finish = () => {};

/** Used by the clouds in the root layout, which stay ready behind the scenes. Returns an unregister function. */
export function onWelcome(next: Player): () => void {
  player = next;
  return () => { if (player === next) player = null; };
}

/** Plays the cloud welcome over everything. Resolves once the screen is covered, so the page can change unseen. */
export function playWelcome(title: string): Promise<void> {
  Keyboard.dismiss();
  if (!player) return Promise.resolve();
  finish();
  over = new Promise((resolve) => { finish = resolve; });
  const play = player;
  return new Promise((covered) => play(title, covered));
}

export function welcomeFinished() { finish(); }

/** Resolves at once unless the welcome is playing. For anything that would pop up on top of it. */
export function whenWelcomeOver(): Promise<void> { return over; }
