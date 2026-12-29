import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useRouter, useSegments } from 'expo-router';
import { getItem, setItem } from '../services/storage';
import { clearSessionTokens, replaceSessionTokens, captureSession, isCurrentSession, isTransientError, markSessionRestored, setActiveSession, setAuthFailureHandler } from '../services/api';
import { AppState } from 'react-native';
import { flushSos } from '../services/pendingSos';
import { registerForPush, unregisterPush } from '../services/push';
import { login as loginRequest, loginWithGoogle as googleRequest, registerStudent as registerRequest, getMe, type GoogleLoginInput, type RegisterStudentInput } from '../services/authService';
import { getMyProfile } from '../services/membersService';
import { isProfileComplete } from '../lib/profileFields';
import { isOperator } from '../lib/roles';
import { whenWelcomeOver } from '../lib/welcome';

interface SessionUser {
  id: string;
  email: string;
  role: string;
  organizationId: string | null;
  collegeId: string | null;
}

export interface SignInResult { incomplete: boolean; operator: boolean }

interface AuthContextValue {
  user: SessionUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  profileIncomplete: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<SignInResult>;
  /** Signs in, or signs up with `createAccount`. Errors keep the server's `code` and `status`. */
  loginWithGoogle: (input: GoogleLoginInput) => Promise<SignInResult>;
  register: (input: RegisterStudentInput) => Promise<boolean>;
  /** Start a session from tokens another endpoint issued (e.g. creating an organization). */
  startSession: (data: { accessToken: string; refreshToken: string; user: SessionUser }) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfileStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** Someone sending or answering an SOS is never moved to the profile form; it waits until they leave these pages. */
function inEmergency([first, second]: string[]) {
  return first === 'sos' || first === 'protecting' || first === 'guardian' || (first === 'report' && second === 'emergency');
}

function extractErrorMessage(err: any, fallback: string) {
  return err?.response?.data?.message ?? fallback;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [profileIncomplete, setProfileIncomplete] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const segments = useSegments();

  // Cached completion only controls offline navigation; the server still authorizes requests.
  const checkProfileStatus = useCallback(async (role?: string | null): Promise<{ incomplete: boolean }> => {
    // Owners, admins and staff have no member profile to fill in.
    if (isOperator(role)) return { incomplete: false };
    const session = await captureSession();
    try {
      const profile = await getMyProfile();
      if (!isCurrentSession(session)) throw new Error('Session changed');
      const incomplete = !isProfileComplete(profile);
      const cached = await getItem('cachedSession');
      if (cached && isCurrentSession(session)) {
        const data = JSON.parse(cached);
        if (data.user?.id === session.userId) await setItem('cachedSession', JSON.stringify({ ...data, profileIncomplete: incomplete }));
      }
      return { incomplete };
    } catch (failure) {
      if (isTransientError(failure) && isCurrentSession(session)) {
        const cached = await getItem('cachedSession');
        if (cached) {
          const data = JSON.parse(cached);
          if (data.user?.id === session.userId) return { incomplete: data.profileIncomplete !== false };
        }
      }
      return { incomplete: true };
    }
  }, []);

  const refreshProfileStatus = useCallback(async () => {
    const { incomplete } = await checkProfileStatus(user?.role);
    setProfileIncomplete(incomplete);
  }, [checkProfileStatus, user?.role]);

  // When the axios layer detects a dead session (refresh failed / account
  // revoked) it calls this — drop the user so the guard below bounces to login.
  useEffect(() => {
    setAuthFailureHandler(() => setUser(null));
    return () => setAuthFailureHandler(null);
  }, []);

  // Route guard: if the session dies while the user is deep in the app (refresh
  // failed / account revoked), bounce them to login. Also catches a member
  // landing in the app (e.g. a restored session on cold start) with required
  // profile fields still missing — the login/register screens additionally
  // navigate there directly on their own success path.
  useEffect(() => {
    if (isLoading) return;
    const first = segments[0] as string | undefined;
    const inAuthGroup = first === '(auth)';
    // The invite-link screen works signed in or out.
    if (first === 'join') return;
    if (!user) {
      if (!inAuthGroup) router.replace('/(auth)/welcome' as any);
      return;
    }
    const operator = isOperator(user.role);
    const inAdminArea = first === '(admin)' || first === 'admin';
    const inMemberArea = first === '(tabs)' || first === 'report' || first === 'reports';
    if (operator && inMemberArea) {
      router.replace('/(admin)/home' as any);
    } else if (!operator && inAdminArea) {
      router.replace('/(tabs)/home');
    } else if (!operator && profileIncomplete && !inAuthGroup && !inEmergency(segments)) {
      router.replace('/(auth)/complete-profile');
    }
  }, [user, profileIncomplete, segments, isLoading, router]);

  // Foreground polling works in Expo Go as well as native builds; paused in the background.
  useEffect(() => {
    if (!user) return;
    let stopped = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 10_000;
    const tick = async () => {
      if (stopped || busy || AppState.currentState === 'background') return;
      busy = true;
      try {
        await flushSos();
        delay = 10_000;
      } catch { delay = Math.min(delay * 2, 60_000); }
      finally {
        busy = false;
        if (!stopped) { clearTimeout(timer); timer = setTimeout(() => void tick(), delay); }
      }
    };
    void tick();
    const sub = AppState.addEventListener('change', state => { if (state === 'active') void tick(); });
    const online = () => void tick();
    // React Native defines `window` but not its DOM event API; this listener is web-only.
    const canListenOnline = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (canListenOnline) window.addEventListener('online', online);
    return () => {
      stopped = true; clearTimeout(timer); sub.remove();
      if (canListenOnline) window.removeEventListener('online', online);
    };
  }, [user]);

  // Asks for notification permission, so wait until they have arrived and the welcome is over.
  const inAuthGroup = (segments[0] as string | undefined) === '(auth)';
  useEffect(() => {
    if (!user || inAuthGroup) return;
    let cancelled = false;
    void whenWelcomeOver().then(() => { if (!cancelled) void registerForPush(); });
    return () => { cancelled = true; };
  }, [user, inAuthGroup]);

  useEffect(() => {
    (async () => {
      // Set once the app has opened from what the phone remembers. The person can then sign out or switch account
      // while the server is still answering, and that late answer must not touch their new session.
      let opened: Awaited<ReturnType<typeof captureSession>> | null = null;
      const replaced = () => !!opened && !isCurrentSession(opened);
      try {
        const token = await getItem('accessToken');
        if (!token) return;
        const cached = await getItem('cachedSession');
        if (cached) {
          const session = JSON.parse(cached);
          if (session.user?.id) {
            setActiveSession(session.user.id);
            setUser(session.user);
            const incomplete = !isOperator(session.user.role) && session.profileIncomplete !== false;
            setProfileIncomplete(incomplete);
            if (!incomplete) {
              // Never keep someone who needs help waiting for the internet: open now, check the account behind it.
              opened = await captureSession();
              setIsLoading(false);
            }
          }
        }
        markSessionRestored();
        const me = await getMe();
        if (replaced()) return;
        const organizationId = me.member?.organizationId ?? me.student?.collegeId ?? me.orgStaff?.organizationId ?? me.collegeAdmin?.collegeId ?? null;
        const restored = { id: me.id, email: me.email, role: me.role, organizationId, collegeId: organizationId };
        setActiveSession(me.id);
        // The same person as remembered: keep the object, so open pages do not start over.
        setUser((was) => was && (Object.keys(restored) as (keyof SessionUser)[]).every((key) => was[key] === restored[key]) ? was : restored);
        const previous = cached ? JSON.parse(cached) : null;
        await setItem('cachedSession', JSON.stringify({ user: restored, profileIncomplete: previous?.user?.id === me.id ? previous.profileIncomplete : true }));
        const { incomplete } = await checkProfileStatus(me.role);
        if (!replaced()) setProfileIncomplete(incomplete);
      } catch (failure) {
        if (replaced()) return;
        // Offline state grants no server authorization: all submissions still need a valid JWT.
        if (!isTransientError(failure)) {
          setUser(null);
          await clearSessionTokens();
        }
      } finally { markSessionRestored(); setIsLoading(false); }
    })();
  }, [checkProfileStatus]);

  const persistSession = useCallback(async (data: { accessToken: string; refreshToken: string; user: SessionUser }) => {
    await replaceSessionTokens(data.user.id, data.accessToken, data.refreshToken);
    await setItem('cachedSession', JSON.stringify({ user: data.user, profileIncomplete: !isOperator(data.user.role) }));
    setUser(data.user);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setError(null);
    try {
      const data = await loginRequest(email, password);
      if (data.user.role === 'SUPPORT') {
        throw Object.assign(new Error('support'), { response: { data: { message: 'Support accounts sign in on the web dashboard.' } } });
      }
      await persistSession(data);
      const { incomplete } = await checkProfileStatus(data.user.role);
      setProfileIncomplete(incomplete);
      return { incomplete, operator: isOperator(data.user.role) };
    } catch (err) {
      const message = extractErrorMessage(err, 'Could not sign in. Check your email and password.');
      setError(message);
      throw new Error(message);
    }
  }, [persistSession, checkProfileStatus]);

  const loginWithGoogle = useCallback(async (input: GoogleLoginInput) => {
    try {
      const data = await googleRequest(input);
      await persistSession(data);
      const { incomplete } = await checkProfileStatus(data.user.role);
      setProfileIncomplete(incomplete);
      return { incomplete, operator: isOperator(data.user.role) };
    } catch (err: any) {
      const message = extractErrorMessage(err, 'Could not sign in with Google. Please try again.');
      throw Object.assign(new Error(message), { code: err?.response?.data?.code, status: err?.response?.status });
    }
  }, [persistSession, checkProfileStatus]);

  const register = useCallback(async (input: RegisterStudentInput) => {
    setError(null);
    try {
      const data = await registerRequest(input);
      await persistSession(data);
      const { incomplete } = await checkProfileStatus(data.user.role);
      setProfileIncomplete(incomplete);
      return incomplete;
    } catch (err) {
      const message = extractErrorMessage(err, 'Could not create your account.');
      setError(message);
      throw new Error(message);
    }
  }, [persistSession, checkProfileStatus]);

  const startSession = useCallback(async (data: { accessToken: string; refreshToken: string; user: SessionUser }) => {
    await persistSession(data);
    const { incomplete } = await checkProfileStatus(data.user.role);
    setProfileIncomplete(incomplete);
  }, [persistSession, checkProfileStatus]);

  const logout = useCallback(async () => {
    await unregisterPush(); // needs the still-valid token to make the authed call
    await clearSessionTokens();
    setUser(null);
    setProfileIncomplete(true);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, isLoading, isAuthenticated: !!user, profileIncomplete, error, login, loginWithGoogle, register, startSession, logout, refreshProfileStatus }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
