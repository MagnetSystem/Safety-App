import axios from 'axios';
import { authGeneration, clearAuth, inferRemember, readAuth, writeRefreshedAuth } from '../lib/authStorage';

declare module 'axios' {
  interface InternalAxiosRequestConfig {
    authGeneration?: number;
  }
}

const baseURL = import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || (import.meta.env.DEV ? 'http://localhost:3000/api' : '/api');

const api = axios.create({
  baseURL,
  timeout: 15_000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  config.authGeneration = authGeneration();
  const token = readAuth('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshJob: { generation: number; promise: Promise<string | null> } | null = null;

function requestPath(url?: string) {
  if (!url) return '';
  try {
    return url.startsWith('http') ? new URL(url).pathname : url;
  } catch {
    return url;
  }
}

function skipRefresh(url?: string) {
  const path = requestPath(url);
  return /\/auth\/(login|google|refresh|register|forgot-password|reset-password)/.test(path);
}

async function refreshAccessToken(generation: number): Promise<string | null> {
  const refreshToken = readAuth('refreshToken');
  if (!refreshToken) return null;
  try {
    const { data } = await axios.post(
      `${baseURL}/auth/refresh`,
      { refreshToken },
      { timeout: 15_000 },
    );
    if (authGeneration() !== generation || readAuth('refreshToken') !== refreshToken) return null;
    if (typeof data.accessToken !== 'string' || typeof data.refreshToken !== 'string') throw new Error('Invalid refresh response');
    writeRefreshedAuth(
      { accessToken: data.accessToken, refreshToken: data.refreshToken },
      inferRemember(),
    );
    return data.accessToken;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response && [400, 401, 403].includes(error.response.status)) return null;
    throw error;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (originalRequest && error.response?.status === 401 && !originalRequest._retry && !skipRefresh(originalRequest.url)) {
      originalRequest._retry = true;
      const generation = originalRequest.authGeneration;
      if (generation !== authGeneration()) return Promise.reject(error);
      if (!refreshJob || refreshJob.generation !== generation) {
        const job = { generation, promise: refreshAccessToken(generation) };
        refreshJob = job;
        void job.promise.finally(() => {
          if (refreshJob === job) refreshJob = null;
        }).catch(() => undefined);
      }
      const newToken = await refreshJob.promise;
      if (generation !== authGeneration()) return Promise.reject(error);
      if (newToken) {
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      }
      clearAuth();
      window.dispatchEvent(new Event('safety:session-expired'));
    }
    return Promise.reject(error);
  },
);

export default api;
