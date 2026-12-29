import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '../../src/components/PhoneFrame';
import { GlassInput, ScreenHeader } from '../../src/components/ui-kit';
import { Button } from '../../src/components/admin-kit';
import { Mascot } from '../../src/components/Mascot';
import { emailSupport } from '../../src/lib/support';
import { forgotPassword } from '../../src/services/authService';
import { colors, spacing, typography } from '../../src/constants/theme';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (email.trim().length < 3 || submitting) return;
    setSubmitting(true);
    try {
      const res = await forgotPassword(email.trim());
      setMessage(res.message);
    } catch {
      setMessage('If that email has an account, a reset link is on its way.');
    } finally {
      setSent(true);
      setSubmitting(false);
    }
  };

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <ScreenHeader
          title="Forgot password"
          subtitle="We'll email you a link to set a new one."
          back="/(auth)/login"
        />

        {sent ? (
          <View style={styles.doneBox}>
            <Mascot size={150} mood="happy" />
            <Text style={styles.doneText}>{message}</Text>
            <Text style={styles.doneHint}>
              The link works for 1 hour. If you don&apos;t see the email, look in your spam folder.
            </Text>
            <Button label="Back to sign in" onPress={() => router.replace('/(auth)/login')} style={styles.button} />
            <Button tone="ghost" label="I need help" onPress={() => { void emailSupport('I cannot sign in to Sayaa'); }} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : (
          <View style={styles.form}>
            <GlassInput
              label="Email"
              placeholder="you@organization.com"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Button label="Send reset link" onPress={handleSubmit} loading={submitting} disabled={email.trim().length < 3} />
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  form: { marginTop: spacing.sm },
  button: { alignSelf: 'stretch', marginTop: spacing.md },
  doneBox: { marginTop: spacing.xxl, alignItems: 'center', gap: spacing.md },
  doneText: {
    ...typography.body,
    color: colors.ink,
    textAlign: 'center',
  },
  doneHint: {
    ...typography.caption,
    color: colors.mutedink,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
});
