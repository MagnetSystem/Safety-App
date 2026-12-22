import { getItem, setItem } from '../services/storage';

const KEY = 'introSeen';
// Also held in memory, so a failed write can never send someone round the intro twice in one session.
let seen = false;

/** True once this phone has been through (or skipped) the intro. */
export async function hasSeenIntro(): Promise<boolean> {
  if (seen) return true;
  // If storage cannot be read, going straight to sign-in is the safer way to be wrong.
  seen = await getItem(KEY).then((value) => value === '1', () => true);
  return seen;
}

export async function markIntroSeen(): Promise<void> {
  if (seen) return;
  seen = true;
  await setItem(KEY, '1').catch(() => {});
}
