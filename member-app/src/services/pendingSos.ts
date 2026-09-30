import AsyncStorage from '@react-native-async-storage/async-storage';
import { createComplaint, type CreateComplaintInput } from './incidentsService';
import { captureSession, isCurrentSession, sessionConfig } from './api';

// Ownerless entries in the legacy pendingSos key are retained, never attributed to a new user.
const KEY = 'pendingSos.v2';
interface PendingSos { userId: string; payload: CreateComplaintInput; queuedAt: string; }
let mutation: Promise<unknown> = Promise.resolve();
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const result = mutation.then(work);
  mutation = result.catch(() => undefined);
  return result;
}
async function readQueue(): Promise<PendingSos[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  const list: unknown = JSON.parse(raw);
  if (!Array.isArray(list) || list.some(item => !item?.userId || !item?.payload?.requestId)) {
    throw new Error('Saved SOS queue is invalid; retained for recovery');
  }
  return list as PendingSos[];
}
export async function queueSos(payload: CreateComplaintInput, userId: string): Promise<void> {
  if (!payload.requestId) throw new Error('SOS request identifier is required');
  await serialized(async () => {
    const list = await readQueue();
    if (!list.some(item => item.payload.requestId === payload.requestId)) {
      list.push({ userId, payload, queuedAt: new Date().toISOString() });
      await AsyncStorage.setItem(KEY, JSON.stringify(list));
    }
  });
}
export async function acknowledgeSos(requestId: string, userId: string): Promise<void> {
  await serialized(async () => {
    const current = await readQueue();
    await AsyncStorage.setItem(KEY, JSON.stringify(current.filter(entry => entry.userId !== userId || entry.payload.requestId !== requestId)));
  });
}
export async function pendingSosCount(): Promise<number> {
  const session = await captureSession();
  return serialized(async () => (await readQueue()).filter(item => item.userId === session.userId).length);
}
let flushing = false;
export async function flushSos(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  try {
    const session = await captureSession();
    const list = await serialized(readQueue);
    let sent = 0;
    for (const item of list.filter(entry => entry.userId === session.userId).slice(0, 10)) {
      if (!isCurrentSession(session)) break;
      try {
        await createComplaint(item.payload, sessionConfig(session));
        await acknowledgeSos(item.payload.requestId!, session.userId);
        sent += 1;
      } catch (error) {
        if (!isCurrentSession(session)) break;
        // Retain every failed alert, and let the foreground worker back off before retrying.
        throw error;
      }
    }
    return sent;
  } finally { flushing = false; }
}
