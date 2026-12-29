import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../src/components/PhoneFrame';
import { GlassInput, ScreenHeader } from '../src/components/ui-kit';
import { Button, adminStyles } from '../src/components/admin-kit';
import { Mascot } from '../src/components/Mascot';
import { colors, spacing, typography } from '../src/constants/theme';
import { emailSupport } from '../src/lib/support';
import { homeFor } from '../src/lib/roles';
import { errorMessage } from '../src/services/adminService';
import { contactSupport } from '../src/services/supportService';
import { useAuth } from '../src/store/AuthContext';

const DEVICE = `Sayaa ${Constants.expoConfig?.version ?? ''}, ${Platform.OS} ${Platform.Version}`;

/** Writes to Sayaa support. With `caseCode` it reports the conversation of that case. */
export default function SupportScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { report, caseCode } = useLocalSearchParams<{ report?: string; caseCode?: string }>();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const subject = report ? `Report a conversation${caseCode ? ` (case ${caseCode})` : ''}` : 'Help with Sayaa';

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace(homeFor(user?.role ?? '') as any);
  };

  const send = async () => {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      await contactSupport({ message: message.trim(), caseCode: caseCode || undefined, device: DEVICE });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, 'Your message was not sent. Check your connection and try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <Screen padded>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          <ScreenHeader
            title={report ? 'Report conversation' : 'Contact support'}
            subtitle={report ? 'This goes to Sayaa, not to anyone in the chat.' : 'Tell us what you need help with.'}
            onBack={close}
          />
          {sent ? (
            <View style={styles.done}>
              <Mascot size={150} mood="happy" />
              <Text accessibilityRole="header" style={styles.doneTitle}>Message sent</Text>
              <Text style={styles.doneText}>We&apos;ll reply by email to {user?.email}.</Text>
              <Button label="Done" onPress={close} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={styles.hint}>In danger right now? Use SOS or a helpline. Support can&apos;t send help.</Text>
              <GlassInput
                label={report ? 'What is wrong with these messages?' : 'Your message'}
                placeholder="Write here"
                value={message}
                onChangeText={setMessage}
                multiline
                maxLength={4000}
                textAlignVertical="top"
                style={{ minHeight: 150 }}
              />
              <Text style={styles.hint}>
                Support will see your email address, role and organization{caseCode ? `, and case ${caseCode}` : ''}.
              </Text>
              {error && <Text accessibilityRole="alert" style={adminStyles.error}>{error}</Text>}
              <Button label="Send message" onPress={send} loading={sending} disabled={message.trim().length < 5} />
              {error && <Button tone="ghost" label="Use my email app instead" onPress={() => { void emailSupport(subject, message); }} />}
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  form: { gap: spacing.md, marginTop: spacing.sm },
  hint: { ...typography.caption, color: colors.subink },
  done: { alignItems: 'center', gap: spacing.md, marginTop: spacing.xxl },
  doneTitle: { ...typography.h2, color: colors.ink },
  doneText: { ...typography.body, color: colors.subink, textAlign: 'center' },
});
