import * as Location from 'expo-location';
import api from './api';

export type LiveLocationState = 'starting' | 'sharing' | 'stopped' | 'unavailable';

/** How often the phone sends a fix while an SOS is open. The server ignores anything faster than 10 s. */
const INTERVAL_MS = 15_000;

/**
 * Shares the reporter's location with their SOS while this screen is open.
 * Foreground only: Android stops it when the app is closed. Returns a stop function.
 */
export function startLiveLocation(incidentId: string, onState: (state: LiveLocationState, sentAt?: Date) => void): () => void {
  let subscription: Location.LocationSubscription | null = null;
  let stopped = false;

  const stop = () => {
    stopped = true;
    subscription?.remove();
    subscription = null;
  };

  (async () => {
    onState('starting');
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted' || stopped) {
      if (!stopped) onState('unavailable');
      return;
    }
    subscription = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.High, timeInterval: INTERVAL_MS, distanceInterval: 0 },
      async (pos) => {
        if (stopped) return;
        try {
          const { data } = await api.post<{ accepted: boolean; sharing: boolean }>(`/incidents/${incidentId}/location`, {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? undefined,
          });
          if (!data.sharing) { stop(); onState('stopped'); return; }
          if (data.accepted) onState('sharing', new Date());
        } catch {
          // Offline or a blip: keep watching, the next fix will try again.
        }
      },
    );
    if (stopped) subscription.remove();
  })().catch(() => { if (!stopped) onState('unavailable'); });

  return stop;
}
