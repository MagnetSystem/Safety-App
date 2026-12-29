import axios, { CanceledError, create, isAxiosError, type AxiosRequestConfig } from 'axios';
import { getItem, setItem, deleteItem } from './storage';

declare module 'axios' {
  interface AxiosRequestConfig { sessionEpoch?: number; _retry?: boolean; }
}
let sessionEpoch = 0;
let activeUserId: string | null = null;
export function setActiveSession(userId: string | null) {
  if (activeUserId !== userId) { sessionEpoch += 1; activeUserId = userId; }
}
let sessionRestored = () => {};
const restoring = new Promise<void>((resolve) => { sessionRestored = resolve; });
/** The app calls this at start, once it knows who was signed in. Pages that open before that wait for it. */
export function markSessionRestored() { sessionRestored(); }
let tokenMutation: Promise<unknown> = Promise.resolve();
function mutateTokens<T>(work: () => Promise<T>): Promise<T> {
  const result = tokenMutation.then(work);
  tokenMutation = result.catch(() => undefined);
  return result;
}
export async function replaceSessionTokens(userId: string, accessToken: string, refreshToken: string) {
  setActiveSession(null);
  await mutateTokens(async () => {
    await setItem('accessToken', accessToken);
    await setItem('refreshToken', refreshToken);
    setActiveSession(userId);
  });
}
export async function clearSessionTokens() {
  setActiveSession(null);
  await mutateTokens(async () => {
    await Promise.all([deleteItem('accessToken'), deleteItem('refreshToken'), deleteItem('cachedSession')]);
  });
}
export async function captureSession() {
  const epoch = sessionEpoch;
  const userId = activeUserId;
  const token = await getItem('accessToken');
  if (!userId || !token || epoch !== sessionEpoch) throw new Error('Session unavailable');
  return { userId, epoch, token };
}
export function sessionConfig(session: Awaited<ReturnType<typeof captureSession>>): AxiosRequestConfig {
  return { sessionEpoch: session.epoch, headers: { Authorization: `Bearer ${session.token}` } };
}
export function isCurrentSession(session: { epoch: number }) { return session.epoch === sessionEpoch; }
export function isTransientError(error: unknown): boolean {
  return isAxiosError(error) && (!error.response || error.response.status >= 500 || error.response.status === 429);
}
// Web/iOS simulator can reach the backend at localhost. Android emulator needs
// 10.0.2.2, and a physical device needs your machine's LAN IP — override via
// EXPO_PUBLIC_API_BASE_URL in a .env file for those cases.
const BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:3000/api';
const REQUEST_TIMEOUT_MS = 15_000;

const api = create({
  baseURL: BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: { 'Content-Type': 'application/json' },
});

// AuthContext registers a handler here so a dead session (refresh failed /
// revoked) immediately drops the user back to the login screen instead of
// leaving them on a screen that just keeps erroring.
let onAuthFailure: (() => void) | null = null;
export function setAuthFailureHandler(handler: (() => void) | null) {
  onAuthFailure = handler;
}

api.interceptors.request.use(async (config) => {
  // Sent any earlier, the answer would be thrown away as belonging to another session.
  if (config.sessionEpoch === undefined) await restoring;
  const epoch = config.sessionEpoch ?? sessionEpoch;
  config.sessionEpoch = epoch;
  if (epoch !== sessionEpoch) throw new CanceledError('Session changed');
  if (!config.headers.Authorization) {
    const token = await getItem('accessToken');
    if (epoch !== sessionEpoch) throw new CanceledError('Session changed');
    if (token) config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: { epoch: number; promise: Promise<string | null> } | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const epoch = sessionEpoch;
  const refreshToken = await getItem('refreshToken');
  if (!refreshToken) return null;
  try {
    const { data } = await axios.post(`${BASE_URL}/auth/refresh`, { refreshToken }, {
      timeout: REQUEST_TIMEOUT_MS,
    });
    return await mutateTokens(async () => {
      if (epoch !== sessionEpoch || refreshToken !== await getItem('refreshToken')) return null;
      await setItem('accessToken', data.accessToken);
      await setItem('refreshToken', data.refreshToken);
      return data.accessToken as string;
    });
  } catch (error) {
    if (isTransientError(error)) throw error;
    return null;
  }
}

api.interceptors.response.use(
  (response) => {
    if (response.config.sessionEpoch !== sessionEpoch) throw new CanceledError('Session changed');
    return response;
  },
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && originalRequest && originalRequest.sessionEpoch === sessionEpoch && !originalRequest._retry && !/\/auth\/(login|google|register|refresh|forgot-password|reset-password)/.test(originalRequest.url ?? '')) {
      originalRequest._retry = true;
      const currentToken = await getItem('accessToken');
      if (originalRequest.sessionEpoch !== sessionEpoch) return Promise.reject(error);
      if (currentToken && originalRequest.headers.Authorization !== `Bearer ${currentToken}`) {
        originalRequest.headers.Authorization = `Bearer ${currentToken}`;
        return api(originalRequest);
      }
      if (!refreshPromise || refreshPromise.epoch !== sessionEpoch) {
        const entry = { epoch: sessionEpoch, promise: refreshAccessToken() };
        refreshPromise = entry;
        void entry.promise.finally(() => { if (refreshPromise === entry) refreshPromise = null; }).catch(() => undefined);
      }
      const newToken = await refreshPromise.promise;
      if (originalRequest.sessionEpoch !== sessionEpoch) return Promise.reject(error);
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      }
      await clearSessionTokens();
      onAuthFailure?.();
    }
    return Promise.reject(error);
  },
);

export default api;
