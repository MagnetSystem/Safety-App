import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Linking } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Phone, Ticket } from 'lucide-react-native';
import { Glass, GlassInput, ScreenHeader } from '../../src/components/ui-kit';
import { Button } from '../../src/components/admin-kit';
import { ProfileFieldInput } from '../../src/components/ProfileFieldInput';
import { GoogleSignIn } from '../../src/components/GoogleSignIn';
import { LegalNote } from '../../src/components/LegalNote';
import { Screen } from '../../src/components/PhoneFrame';
import { colors, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { dayFirstDateToIso } from '../../src/lib/profileFields';
import { isMinor, isSignUpPaused, isTooYoung, pauseSignUp } from '../../src/lib/age';
import { googleSignInAvailable } from '../../src/services/googleSignIn';

type Mode = 'join' | 'personal';

const BIRTH_DATE = { key: 'dateOfBirth', label: 'Date of birth', type: 'date', group: 'identity' };

/**
 * Member sign-up. `mode=join` asks for the organization's code first (prefilled from an invite link);
 * `mode=personal` skips it entirely, so nobody is blocked by a code they don't have.
 * The birthday comes before any other detail. The page never says which ages are let in, so nobody is nudged to lie.
 */
export default function RegisterScreen() {
  const router = useRouter();
  const { register } = useAuth();
  const params = useLocalSearchParams<{ mode?: string; code?: string }>();
  const mode: Mode = params.mode === 'personal' ? 'personal' : 'join';
  const steps = mode === 'join' ? ['code', 'birthday', 'details'] as const : ['birthday', 'details'] as const;

  const [stepIndex, setStepIndex] = useState(0);
  const [joinCode, setJoinCode] = useState((params.code ?? '').toUpperCase());
  const [birthday, setBirthday] = useState('');
  const [paused, setPaused] = useState(false);
  const [codeNeeded, setCodeNeeded] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => { void isSignUpPaused().then(setPaused); }, []);

  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const dateOfBirth = dayFirstDateToIso(birthday);
  const codeValid = joinCode.trim().length >= 4;
  const detailsValid = name.trim().length > 1 && /\S+@\S+\.\S+/.test(email.trim()) && password.length >= 8;

  const back = () => {
    if (stepIndex > 0 && !paused) { setStepIndex(stepIndex - 1); setError(null); return; }
    if (router.canGoBack()) router.back(); else router.replace('/(auth)/welcome' as any);
  };

  const checkBirthday = () => {
    if (!dateOfBirth) return;
    setError(null);
    if (isTooYoung(dateOfBirth)) { setPaused(true); void pauseSignUp(); return; }
    if (mode === 'personal' && isMinor(dateOfBirth)) { setCodeNeeded(true); return; }
    setStepIndex(stepIndex + 1);
  };

  const enterCode = () => {
    setCodeNeeded(false);
    setStepIndex(0);
    router.setParams({ mode: 'join' });
  };

  const submit = async () => {
    if (!detailsValid || !dateOfBirth || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await register({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        dateOfBirth,
        joinCode: mode === 'join' ? joinCode.trim() : undefined,
      });
      router.replace('/(auth)/complete-profile' as any); // complete-profile routes onward via '/' once done
    } catch (err: any) {
      const message: string = err.message ?? 'Could not create your account.';
      setError(message);
      // A bad code is fixed on the code step, not here.
      if (mode === 'join' && /join code/i.test(message)) setStepIndex(0);
    } finally {
      setSubmitting(false);
    }
  };

  const title = mode === 'join' ? 'Join your organization' : 'Create your account';
  const subtitle = step === 'code'
    ? 'Enter the code your organization gave you.'
    : step === 'birthday' ? 'When were you born? We use this to set up your account.'
    : mode === 'join' ? 'Now a few details to set up your account.' : 'Get Emergency SOS and helplines. No code needed.';

  if (paused) {
    return (
      <Screen padded>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <ScreenHeader title="Sorry, not right now" subtitle="We can't create an account for you." onBack={back} />
          <Glass style={styles.helpCard}>
            <Text style={styles.hintText}>If you need help, talk to a parent, a teacher or another adult you trust. You can also call these numbers for free.</Text>
            <Button tone="danger" label="Emergency: call 112" icon={<Phone size={18} color={colors.error} />} onPress={() => { Linking.openURL('tel:112').catch(() => {}); }} />
            <Button tone="secondary" label="Childline: call 1098" icon={<Phone size={18} color={colors.primaryInk} />} onPress={() => { Linking.openURL('tel:1098').catch(() => {}); }} />
          </Glass>
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen padded>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <ScreenHeader title={title} subtitle={subtitle} onBack={back} />

          {steps.length > 1 && (
            <View style={styles.progress} accessibilityLabel={`Step ${stepIndex + 1} of ${steps.length}`}>
              {steps.map((s, i) => <View key={s} style={[styles.progressBar, i <= stepIndex && styles.progressActive]} />)}
            </View>
          )}

          {step === 'code' && (
            <View style={styles.form}>
              <GlassInput
                label="Join code"
                placeholder="e.g. AB12CD34"
                value={joinCode}
                onChangeText={(t) => { setJoinCode(t.toUpperCase().replace(/\s/g, '')); setError(null); }}
                autoCapitalize="characters"
                autoCorrect={false}
                autoFocus={!joinCode}
                style={styles.codeInput}
              />
              <Glass style={styles.hint}>
                <Ticket size={18} color={colors.primaryInk} />
                <Text style={styles.hintText}>Your school, college or workplace admin can find the code in their Sayaa dashboard. No code? Go back and choose &quot;Just for me&quot;. You can join later from Profile.</Text>
              </Glass>
              {error && <Text style={styles.error}>{error}</Text>}
              <Button label="Continue" onPress={() => { setError(null); setStepIndex(1); }} disabled={!codeValid} />
            </View>
          )}

          {step === 'birthday' && (
            <View style={styles.form}>
              <ProfileFieldInput field={BIRTH_DATE} value={birthday} onChange={(value) => { setBirthday(value); setCodeNeeded(false); setError(null); }} />
              {codeNeeded ? (
                <Glass style={styles.helpCard}>
                  <Text style={styles.hintText}>To create your account, you need a join code from your school, college or organization. Ask a teacher or your safety team for it.</Text>
                  <Button label="Enter a join code" onPress={enterCode} />
                </Glass>
              ) : <Button label="Continue" onPress={checkBirthday} disabled={!dateOfBirth} style={styles.next} />}
            </View>
          )}

          {step === 'details' && (
            <View style={styles.form}>
              {mode === 'join' && (
                <Pressable accessibilityRole="button" accessibilityLabel={`Joining with code ${joinCode}. Tap to change`} onPress={() => setStepIndex(0)} style={styles.codeChip}>
                  <Text style={styles.codeChipText}>Code {joinCode}</Text>
                  <Text style={styles.codeChipEdit}>Change</Text>
                </Pressable>
              )}
              <GlassInput label="Full name" placeholder="Aarav Mehta" value={name} onChangeText={setName} autoComplete="name" />
              <GlassInput label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
              <GlassInput label="Password" placeholder="At least 8 characters" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
              {password.length > 0 && password.length < 8 && <Text style={styles.helper}>{8 - password.length} more characters</Text>}
              {error && <Text style={styles.error}>{error}</Text>}
              <Button label="Create account" onPress={submit} loading={submitting} disabled={!detailsValid} />
              <GoogleSignIn
                createAccount
                joinCode={mode === 'join' ? joinCode.trim() : undefined}
                dateOfBirth={dateOfBirth ?? undefined}
                disabled={submitting}
                // They may turn out to have a finished account already, so let "/" decide where to go.
                onDone={({ incomplete }) => router.replace((incomplete ? '/(auth)/complete-profile' : '/') as any)}
                onError={(message) => { if (mode === 'join' && /join code/i.test(message)) { setError(message); setStepIndex(0); } }}
              />
              <LegalNote action={googleSignInAvailable ? 'Create account or Continue with Google' : 'Create account'} />
            </View>
          )}

          <Pressable accessibilityRole="button" onPress={() => router.replace('/(auth)/login')} style={styles.login}>
            <Text style={styles.loginText}>Already have an account? <Text style={styles.loginLink}>Sign in</Text></Text>
          </Pressable>
        </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: spacing.xxl },
  progress: { flexDirection: 'row', gap: 8, marginTop: -spacing.md, marginBottom: spacing.xl },
  progressBar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border },
  progressActive: { backgroundColor: colors.primary },
  form: { gap: spacing.xs },
  codeInput: { fontFamily: fonts.semibold, fontSize: 22, letterSpacing: 3 },
  hint: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start', marginBottom: spacing.lg },
  hintText: { ...typography.caption, color: colors.subink, flex: 1 },
  codeChip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.primaryTint, borderRadius: radius.input, paddingHorizontal: spacing.lg, minHeight: 48, marginBottom: spacing.lg },
  codeChipText: { ...typography.label, color: colors.primaryInk, letterSpacing: 1 },
  codeChipEdit: { ...typography.caption, color: colors.primary },
  helpCard: { gap: spacing.md, marginTop: spacing.lg },
  next: { marginTop: spacing.lg },
  helper: { ...typography.caption, color: colors.subink, marginTop: -spacing.sm, marginBottom: spacing.sm },
  error: { ...typography.caption, color: colors.error, marginBottom: spacing.md },
  login: { minHeight: 56, justifyContent: 'center', marginTop: spacing.lg },
  loginText: { ...typography.body, fontSize: 15, color: colors.subink, textAlign: 'center' },
  loginLink: { color: colors.primary, fontFamily: fonts.medium },
});
