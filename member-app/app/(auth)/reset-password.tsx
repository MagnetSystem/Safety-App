import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../../src/components/PhoneFrame';
import { GlassInput, ScreenHeader } from '../../src/components/ui-kit';
import { Button } from '../../src/components/admin-kit';
import { Mascot } from '../../src/components/Mascot';
import { resetPassword } from '../../src/services/authService';
import { colors, spacing, typography } from '../../src/constants/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = !!token && password.length >= 8 && password === confirm && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit || !token) return;
    setError(null);
    setSubmitting(true);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'This reset link is invalid or has expired.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <ScreenHeader title="Set a new password" back="/(auth)/login" />

        {!token ? (
          <Text style={styles.error}>
            This screen opens from the reset link in your email. Request one from the sign-in screen.
          </Text>
        ) : done ? (
          <View style={styles.doneBox}>
            <Mascot size={150} mood="happy" />
            <Text style={styles.doneText}>Your password has been updated.</Text>
            <Button label="Sign in" onPress={() => router.replace('/(auth)/login')} style={styles.button} />
          </View>
        ) : (
          <View style={styles.form}>
            <GlassInput
              label="New password"
              placeholder="At least 8 characters"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />
            <GlassInput
              label="Confirm password"
              placeholder="Re-enter password"
              value={confirm}
              onChangeText={setConfirm}
              secureTextEntry
            />
            {error && <Text style={styles.error}>{error}</Text>}
            <Button label="Update password" onPress={handleSubmit} loading={submitting} disabled={!canSubmit} />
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
  error: {
    ...typography.caption,
    color: colors.error,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  doneBox: { marginTop: spacing.xxl, alignItems: 'center', gap: spacing.md },
  doneText: { ...typography.body, color: colors.ink },
});
