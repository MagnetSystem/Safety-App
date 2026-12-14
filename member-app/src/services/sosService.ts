import { Platform } from 'react-native';
import { uuid } from 'expo-modules-core';
import { captureSession, sessionConfig, isTransientError } from './api';
import * as Location from 'expo-location';
import * as Device from 'expo-device';
import { createComplaint, type CreateComplaintInput } from './incidentsService';
import { acknowledgeSos, queueSos } from './pendingSos';

// Never let a slow/poor GPS fix delay sending the alert itself.
const LOCATION_TIMEOUT_MS = 3000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

export type SosLocationStatus = 'active' | 'denied';

export interface SosSendResult {
  complaintId: string | null;
  queuedOffline: boolean;
  location: SosLocationStatus;
  error: string | null;
  /** Trusted contacts the server alerted (0 when unknown, e.g. queued offline). */
  guardiansNotified: number;
}

export async function sendEmergencySos(
  onLocation?: (status: SosLocationStatus) => void,
): Promise<SosSendResult> {
  const session = await captureSession();
  let gps: { gpsLat?: number; gpsLng?: number; gpsAccuracy?: number } = {};
  let location: SosLocationStatus = 'denied';

  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      const position = await withTimeout(Location.getCurrentPositionAsync({}), LOCATION_TIMEOUT_MS);
      if (position) {
        gps = {
          gpsLat: position.coords.latitude,
          gpsLng: position.coords.longitude,
          gpsAccuracy: position.coords.accuracy ?? undefined,
        };
        location = 'active';
      }
    }
  } catch {
    location = 'denied';
  }
  onLocation?.(location);

  const deviceInfo = `${Device.modelName ?? Platform.OS} · ${Device.osName ?? Platform.OS} ${Device.osVersion ?? Platform.Version}`;
  const payload: CreateComplaintInput = {
    requestId: uuid.v4(),
    type: 'EMERGENCY',
    category: 'OTHER',
    description: 'Emergency SOS alert — no additional details provided.',
    gpsLat: gps.gpsLat,
    gpsLng: gps.gpsLng,
    gpsAccuracy: gps.gpsAccuracy,
    deviceInfo,
  };

  await queueSos(payload, session.userId);
  try {
    const created = await createComplaint(payload, sessionConfig(session));
    // A failed local acknowledgement is safe to replay using the same server request ID.
    await acknowledgeSos(payload.requestId!, session.userId).catch(() => undefined);
    const guardiansNotified = (created as { guardiansNotified?: number }).guardiansNotified ?? 0;
    return { complaintId: created.id, queuedOffline: false, location, error: null, guardiansNotified };
  } catch (err: any) {
    if (isTransientError(err)) {
      return { complaintId: null, queuedOffline: true, location, error: null, guardiansNotified: 0 };
    }
    await acknowledgeSos(payload.requestId!, session.userId).catch(() => undefined);
    return {
      complaintId: null,
      queuedOffline: false,
      location,
      error: err?.response?.data?.message ?? 'Could not send the alert. Please try again.',
      guardiansNotified: 0,
    };
  }
}
