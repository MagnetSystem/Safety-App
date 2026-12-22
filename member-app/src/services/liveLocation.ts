import * as Location from 'expo-location';
import api from './api';

export type LiveLocationState = 'starting' | 'sharing' | 'stopped' | 'unavailable';

/** How often the phone sends a fix while an SOS is open. The server ignores anything faster than 10 s. */
const INTERVAL_MS = 15_000;

/** After leaving the screen, how long to keep trying for the first fix so responders have somewhere to go. */
const FIRST_FIX_GRACE_MS = 30_000;

/**
 * Shares the reporter's location with their SOS while this screen is open, asking for permission if needed.
 * Foreground only: Android stops it when the app is closed.
 *
 * Returns a stop function. Leaving the screen still lets the first location through; pass `true` when
 * they are safe, to stop at once.
 */
export function startLiveLocation(incidentId: string, onState: (state: LiveLocationState, sentAt?: Date) => void): (now?: boolean) => void {
  let subscription: Location.LocationSubscription | null = null;
  let stopped = false; // the screen no longer wants updates
  let ended = false; // nothing more may be sent
  let sent = false;

  const end = () => {
    ended = true;
    subscription?.remove();
    subscription = null;
  };
  const stop = (now = false) => {
    stopped = true;
    if (now || sent) end();
    else setTimeout(end, FIRST_FIX_GRACE_MS);
  };

  (async () => {
    onState('starting');
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (ended) return;
    if (status !== 'granted') {
      if (!stopped) onState('unavailable');
      return;
    }
    const watching = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: INTERVAL_MS, distanceInterval: 0 },
      async (pos) => {
        if (ended) return;
        try {
          const { data } = await api.post<{ accepted: boolean; sharing: boolean }>(`/incidents/${incidentId}/location`, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? undefined,
          });
          sent = true;
          // They may have left, or marked themselves safe, while this was on its way.
          if (stopped) { end(); return; }
          if (!data.sharing) { stop(true); onState('stopped'); return; }
          if (data.accepted) onState('sharing', new Date());
        } catch {
          // Offline or a blip: keep watching, the next fix will try again.
        }
      },
    );
    if (ended) watching.remove();
    else subscription = watching;
  })().catch(() => { if (!stopped) onState('unavailable'); });

  return stop;
}
