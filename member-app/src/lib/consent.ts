import { useSyncExternalStore } from 'react';
import { POLICY_VERSION } from '../constants/legal';
import { recordConsent } from '../services/authService';
import { getItem, setItem } from '../services/storage';

const AGREED = 'policyAgreed';
const SENT = 'policySent';

/** Whether this phone agreed to the current policy. Null until storage has been read. */
let agreed: boolean | null = null;
const listeners = new Set<() => void>();
const set = (value: boolean) => { agreed = value; listeners.forEach((listener) => listener()); };

// If storage cannot be read, ask again: nobody may be counted as having agreed when we do not know it.
void getItem(AGREED).then((value) => value === POLICY_VERSION, () => false).then((value) => { if (agreed === null) set(value); });

export function usePolicyAgreed(): boolean | null {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => agreed,
    () => agreed,
  );
}

export function agreeToPolicy() {
  set(true);
  void setItem(AGREED, POLICY_VERSION).catch(() => {});
}

/** Tells the server that this account agreed, once per account and version. Without a connection it is tried again later. */
export async function sendConsent(userId: string) {
  const mark = `${userId}:${POLICY_VERSION}`;
  try {
    if (await getItem(SENT) === mark) return;
    await recordConsent(POLICY_VERSION);
    await setItem(SENT, mark);
  } catch { /* tried again the next time the app opens */ }
}
