import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { GlassInput } from '../../src/components/ui-kit';
import { Button } from '../../src/components/admin-kit';
import { GoogleSignIn } from '../../src/components/GoogleSignIn';
import { MascotHero } from '../../src/components/Scenery';
import { Screen } from '../../src/components/PhoneFrame';
import { colors, spacing, typography, fonts } from '../../src/constants/theme';
import { useAuth, type SignInResult } from '../../src/store/AuthContext';
import { playWelcome } from '../../src/lib/welcome';

export default function LoginScreen() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [field, setField] = useState<'email' | 'password' | null>(null);

  const canSubmit = email.trim().length > 0 && password.length > 0 && !submitting;

  const enter = async ({ incomplete, operator }: SignInResult) => {
    // Staff may be signing in to answer an alert, so they go straight in.
    if (!incomplete && !operator) await playWelcome('Welcome back!');
    router.replace('/');
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      await enter(await login(email.trim(), password));
    } catch (err: any) {
      setError(err.message ?? 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen padded scene="dawn">
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* It watches you type your email and politely closes its eyes for the password. */}
        <MascotHero width={260} mood={field === 'password' ? 'rest' : field === 'email' ? 'down' : 'calm'} soon={['down', 'rest']} />
        <Text accessibilityRole="header" style={styles.welcome}>Welcome back</Text>
        <Text style={styles.subtitle}>Members, staff and owners all sign in here.</Text>

        <View style={styles.form}>
          <GlassInput
            label="Email"
            placeholder="you@organization.com"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            onFocus={() => setField('email')}
            onBlur={() => setField(null)}
          />
          <GlassInput
            label="Password"
            placeholder="••••••••"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            returnKeyType="go"
            onSubmitEditing={handleSubmit}
            onFocus={() => setField('password')}
            onBlur={() => setField(null)}
          />
        </View>

        {error && <Text style={styles.error}>{error}</Text>}

        <Button label="Sign in" onPress={handleSubmit} loading={submitting} disabled={!canSubmit} style={styles.button} />

        <GoogleSignIn onDone={enter} disabled={submitting} />

        <Pressable accessibilityRole="button" style={styles.link} onPress={() => router.push('/(auth)/forgot-password' as any)}>
          <Text style={styles.linkText}>Forgot your password?</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.link} onPress={() => router.replace('/(auth)/welcome' as any)}>
          <Text style={styles.newText}>New here? <Text style={styles.linkText}>Create an account</Text></Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: spacing.xxl },
  welcome: { ...typography.h1, lineHeight: 38, color: colors.ink, textAlign: 'center', marginTop: spacing.sm },
  subtitle: { ...typography.body, fontSize: 15, color: colors.subink, textAlign: 'center', marginTop: 2 },
  form: { marginTop: spacing.xxl },
  error: { ...typography.caption, fontFamily: fonts.medium, color: colors.error, textAlign: 'center' },
  button: { marginTop: spacing.md, marginBottom: spacing.sm },
  link: { minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  linkText: { ...typography.label, fontSize: 15, color: colors.primaryInk },
  newText: { ...typography.body, fontSize: 15, color: colors.subink },
});
