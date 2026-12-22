import { Platform } from 'react-native';
import { uuid } from 'expo-modules-core';
import { captureSession, sessionConfig, isTransientError } from './api';
import * as Location from 'expo-location';
import * as Device from 'expo-device';
import { createComplaint, type CreateComplaintInput } from './incidentsService';
import { acknowledgeSos, addLocationToQueuedSos, queueSos } from './pendingSos';

// Reading a recent fix is near-instant; anything slower must not hold the alert up.
const RECENT_FIX_TIMEOUT_MS = 500;
const RECENT_FIX_MAX_AGE_MS = 2 * 60_000;
const OFFLINE_FIX_TIMEOUT_MS = 15_000;

type Gps = Pick<CreateComplaintInput, 'gpsLat' | 'gpsLng' | 'gpsAccuracy'>;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

const toGps = (position: Location.LocationObject): Gps => ({
  gpsLat: position.coords.latitude,
  gpsLng: position.coords.longitude,
  gpsAccuracy: position.coords.accuracy ?? undefined,
});

/** A location the phone already has. Never asks for permission and never waits for GPS. */
async function recentGps(): Promise<Gps | null> {
  const read = async () => {
    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== 'granted') return null;
    const position = await Location.getLastKnownPositionAsync({ maxAge: RECENT_FIX_MAX_AGE_MS });
    return position ? toGps(position) : null;
  };
  return withTimeout(read(), RECENT_FIX_TIMEOUT_MS).catch(() => null);
}

/**
 * For an alert saved while offline: finds a location (asking for permission if needed) and stores it
 * with the alert, so it is there when the alert sends. Returns whether a location was added.
 */
export async function locateQueuedSos(requestId: string): Promise<boolean> {
  try {
    const session = await captureSession();
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return false;
    const position = await withTimeout(Location.getCurrentPositionAsync({}), OFFLINE_FIX_TIMEOUT_MS);
    if (!position) return false;
    await addLocationToQueuedSos(requestId, session.userId, toGps(position));
    return true;
  } catch {
    return false;
  }
}

export interface SosSendResult {
  complaintId: string | null;
  /** Identifies the alert while it is saved on the phone waiting to send. */
  requestId: string | null;
  queuedOffline: boolean;
  /** The alert already carried a recent location. If not, live location adds one after it is sent. */
  located: boolean;
  error: string | null;
  /** Trusted contacts the server alerted (0 when unknown, e.g. queued offline). */
  guardiansNotified: number;
}

/** Sends the alert first. Asking for location comes afterwards, so nothing can hold up the call for help. */
export async function sendEmergencySos(): Promise<SosSendResult> {
  const session = await captureSession();
  const gps = await recentGps();
  const requestId: string = uuid.v4();
  const located = gps !== null;

  const deviceInfo = `${Device.modelName ?? Platform.OS} · ${Device.osName ?? Platform.OS} ${Device.osVersion ?? Platform.Version}`;
  const payload: CreateComplaintInput = {
    requestId,
    type: 'EMERGENCY',
    category: 'OTHER',
    description: 'Emergency SOS alert — no additional details provided.',
    ...gps,
    deviceInfo,
  };

  await queueSos(payload, session.userId);
  try {
    const created = await createComplaint(payload, sessionConfig(session));
    // A failed local acknowledgement is safe to replay using the same server request ID.
    await acknowledgeSos(requestId, session.userId).catch(() => undefined);
    const guardiansNotified = (created as { guardiansNotified?: number }).guardiansNotified ?? 0;
    return { complaintId: created.id, requestId, queuedOffline: false, located, error: null, guardiansNotified };
  } catch (err: any) {
    if (isTransientError(err)) {
      return { complaintId: null, requestId, queuedOffline: true, located, error: null, guardiansNotified: 0 };
    }
    await acknowledgeSos(requestId, session.userId).catch(() => undefined);
    return {
      complaintId: null,
      requestId: null,
      queuedOffline: false,
      located,
      error: err?.response?.data?.message ?? 'Could not send the alert. Please try again.',
      guardiansNotified: 0,
    };
  }
}
