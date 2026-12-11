import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { Check } from 'lucide-react-native';
import { GlassInput, ScreenHeader } from '../../src/components/ui-kit';
import { Button } from '../../src/components/admin-kit';
import { Screen } from '../../src/components/PhoneFrame';
import { colors, radius, spacing, typography } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { errorMessage, getIndustryCatalog, registerOrganization, type IndustryOption } from '../../src/services/adminService';

const STEPS = ['type', 'organization', 'you'] as const;

/** Lets someone set up an organization from their phone. They become its Owner and land in the admin panel. */
export default function CreateOrganizationScreen() {
  const router = useRouter();
  const { startSession } = useAuth();
  const [stepIndex, setStepIndex] = useState(0);
  const [catalog, setCatalog] = useState<IndustryOption[] | null>(null);
  const [catalogError, setCatalogError] = useState(false);
  const [industry, setIndustry] = useState<string | null>(null);
  const [orgName, setOrgName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchCatalog = () => getIndustryCatalog().then(setCatalog).catch(() => setCatalogError(true));
  useEffect(() => { fetchCatalog(); }, []);
  const loadCatalog = () => { setCatalogError(false); fetchCatalog(); };

  const step = STEPS[stepIndex];
  const ownerValid = ownerName.trim().length > 1 && /\S+@\S+\.\S+/.test(email.trim()) && password.length >= 8;

  const back = () => {
    if (stepIndex > 0) { setStepIndex(stepIndex - 1); setError(null); return; }
    if (router.canGoBack()) router.back(); else router.replace('/(auth)/welcome' as any);
  };

  const submit = async () => {
    if (!ownerValid || submitting) return;
    setSubmitting(true); setError(null);
    try {
      const data = await registerOrganization({
        organizationName: orgName.trim(),
        industry: industry ?? undefined,
        ownerName: ownerName.trim(),
        ownerEmail: email.trim().toLowerCase(),
        ownerPassword: password,
        ownerPhone: ownerPhone.trim() || undefined,
      });
      await startSession(data);
      router.replace('/(admin)/home' as any);
    } catch (err) {
      setError(errorMessage(err, 'Could not set up your organization. Try again.'));
    } finally { setSubmitting(false); }
  };

  const subtitle = {
    type: 'What kind of organization is it? This sets up the right report types and member fields.',
    organization: 'What should members see when they join?',
    you: 'You will be the owner. You can add admins and staff later.',
  }[step];

  return (
    <Screen padded>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <ScreenHeader title="Set up your organization" subtitle={subtitle} onBack={back} />
          <View style={styles.progress} accessibilityLabel={`Step ${stepIndex + 1} of ${STEPS.length}`}>
            {STEPS.map((s, i) => <View key={s} style={[styles.progressBar, i <= stepIndex && styles.progressActive]} />)}
          </View>

          {step === 'type' && (
            <View style={{ gap: spacing.md }}>
              {!catalog && !catalogError && <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.xl }} />}
              {catalogError && (
                <View style={{ gap: spacing.md }}>
                  <Text style={styles.error}>Could not load organization types. Check your connection.</Text>
                  <Button tone="secondary" label="Try again" onPress={loadCatalog} />
                </View>
              )}
              {catalog?.map(c => {
                const selected = industry === c.id;
                return (
                  <Pressable key={c.id} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => setIndustry(c.id)} style={[styles.type, selected && styles.typeSelected]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.typeTitle}>{c.label}</Text>
                      {!!c.blurb && <Text style={styles.typeBody}>{c.blurb}</Text>}
                    </View>
                    <View style={[styles.radio, selected && styles.radioOn]}>{selected && <Check size={14} color="#FFFFFF" />}</View>
                  </Pressable>
                );
              })}
              {catalog && <Button label="Continue" onPress={() => setStepIndex(1)} disabled={!industry} style={{ marginTop: spacing.sm }} />}
            </View>
          )}

          {step === 'organization' && (
            <View style={{ gap: spacing.xs }}>
              <GlassInput label="Organization name" placeholder="e.g. Greenfield Public School" value={orgName} onChangeText={setOrgName} autoFocus />
              <Button label="Continue" onPress={() => setStepIndex(2)} disabled={orgName.trim().length < 3} />
            </View>
          )}

          {step === 'you' && (
            <View style={{ gap: spacing.xs }}>
              <GlassInput label="Your full name" placeholder="Priya Sharma" value={ownerName} onChangeText={setOwnerName} autoComplete="name" />
              <GlassInput label="Your phone (optional)" placeholder="9876543210" value={ownerPhone} onChangeText={setOwnerPhone} keyboardType="phone-pad" />
              <GlassInput label="Email" placeholder="you@organization.com" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
              <GlassInput label="Password" placeholder="At least 8 characters" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
              {error && <Text style={styles.error}>{error}</Text>}
              <Button label="Create organization" onPress={submit} loading={submitting} disabled={!ownerValid} />
              <Text style={styles.note}>Next, you get a join code to share with members. You can manage everything here or on the web dashboard.</Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxl },
  progress: { flexDirection: 'row', gap: 8, marginTop: -spacing.md, marginBottom: spacing.xl },
  progressBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  progressActive: { backgroundColor: colors.primary },
  type: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, minHeight: 72 },
  typeSelected: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  typeTitle: { ...typography.h3, fontSize: 16, color: colors.ink },
  typeBody: { ...typography.caption, color: colors.subink, marginTop: 2 },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  error: { ...typography.caption, color: colors.error, marginBottom: spacing.md },
  note: { ...typography.caption, color: colors.subink, textAlign: 'center', marginTop: spacing.lg },
});
