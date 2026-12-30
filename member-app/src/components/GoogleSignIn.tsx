import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Button } from './admin-kit';
import { GlassInput } from './ui-kit';
import { colors, fonts, spacing, typography } from '../constants/theme';
import { useAuth, type SignInResult } from '../store/AuthContext';
import { getGoogleIdToken, googleSignInAvailable } from '../services/googleSignIn';

function GoogleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

/**
 * "Continue with Google", for signing in and (with `createAccount`) signing up.
 * An account that already has a password must confirm it once: a matching email is not proof enough.
 */
export function GoogleSignIn({ createAccount, joinCode, dateOfBirth, onDone, onError, disabled }: {
  createAccount?: boolean;
  joinCode?: string;
  dateOfBirth?: string;
  onDone: (result: SignInResult) => void | Promise<void>;
  onError?: (message: string) => void;
  disabled?: boolean;
}) {
  const { loginWithGoogle } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingToken, setPendingToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');

  if (!googleSignInAvailable) return null;

  const send = async (idToken: string, withPassword?: string) => {
    try {
      await onDone(await loginWithGoogle({ idToken, password: withPassword, createAccount, joinCode, dateOfBirth }));
    } catch (failure: any) {
      if (failure.code === 'GOOGLE_PASSWORD_NEEDED') {
        setPassword('');
        setPendingToken(idToken);
        return;
      }
      const wrongPassword = !!withPassword && failure.status === 401;
      const message = wrongPassword ? 'That password is not right. Please try again.'
        : failure.code === 'GOOGLE_NO_ACCOUNT' ? `${failure.message} Tap "Create an account" below.`
        : failure.message;
      setError(message);
      onError?.(message);
    }
  };

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try { await job(); }
    catch (failure: any) { setError(failure.message); }
    finally { setBusy(false); }
  };

  const start = () => run(async () => {
    const idToken = await getGoogleIdToken();
    if (idToken) await send(idToken);
  });

  if (pendingToken) {
    return (
      <View style={styles.box}>
        <Text accessibilityRole="header" style={styles.title}>Connect Google</Text>
        <Text style={styles.body}>You already have a Sayaa account with this email. Enter its password once. After that, Google signs you in.</Text>
        <GlassInput label="Sayaa password" value={password} onChangeText={setPassword} secureTextEntry autoFocus autoComplete="current-password" />
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Button label="Connect and sign in" loading={busy} disabled={password.length === 0} onPress={() => { void run(() => send(pendingToken, password)); }} />
        <Button label="Cancel" tone="ghost" disabled={busy} onPress={() => { setPendingToken(null); setError(null); }} style={styles.cancel} />
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <View style={styles.divider}>
        <View style={styles.line} /><Text style={styles.or}>or</Text><View style={styles.line} />
      </View>
      <Button label="Continue with Google" tone="ghost" icon={<GoogleLogo />} loading={busy} disabled={disabled} onPress={() => { void start(); }} style={styles.google} />
      {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: spacing.md, marginBottom: spacing.sm },
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { ...typography.caption, color: colors.subink },
  google: { backgroundColor: '#FFFFFF' },
  title: { ...typography.h3, fontFamily: fonts.semibold, color: colors.ink },
  body: { ...typography.caption, color: colors.subink, marginTop: 4, marginBottom: spacing.lg },
  error: { ...typography.caption, fontFamily: fonts.medium, color: colors.error, textAlign: 'center', marginVertical: spacing.sm },
  cancel: { marginTop: spacing.sm },
});
