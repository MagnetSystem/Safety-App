import { getItem, setItem } from '../services/storage';
import type { StudentProfile } from '../types';

const MIN_AGE = 13;
const ADULT_AGE = 18;
const PAUSED_UNTIL = 'signUpPausedUntil';
const PAUSE_MS = 24 * 60 * 60 * 1000;

/** `iso` is a calendar date, YYYY-MM-DD. The server checks this again; it has the last word. */
function isUnder(years: number, iso: string): boolean {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year + years, month - 1, day).getTime() > Date.now();
}

export const isTooYoung = (iso: string) => isUnder(MIN_AGE, iso);
export const isMinor = (iso: string) => isUnder(ADULT_AGE, iso);

/** Under 18, and the organization has not confirmed a parent's permission yet. */
export function waitsForParent(profile: Pick<StudentProfile, 'parentPermission'> | null | undefined): boolean {
  return profile?.parentPermission === 'NEEDED';
}

/** Someone who was turned away should not simply go back and pick another year. */
export async function pauseSignUp() {
  await setItem(PAUSED_UNTIL, String(Date.now() + PAUSE_MS)).catch(() => {});
}

export async function isSignUpPaused(): Promise<boolean> {
  const until = Number(await getItem(PAUSED_UNTIL).catch(() => null));
  return until > Date.now();
}
