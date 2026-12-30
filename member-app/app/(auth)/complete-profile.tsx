import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { ScreenHeader, EmptyState, Glass } from '../../src/components/ui-kit';
import { Button } from '../../src/components/admin-kit';
import { ProfileFieldInput } from '../../src/components/ProfileFieldInput';
import { LegalNote } from '../../src/components/LegalNote';
import { Screen } from '../../src/components/PhoneFrame';
import { colors, spacing, typography, fonts } from '../../src/constants/theme';
import { getMyProfile, updateMyProfile } from '../../src/services/membersService';
import { dayFirstDateToIso, valuesFromProfile, buildProfilePatch, resolveMemberFields, withoutMedical, FALLBACK_PROFILE_FIELDS } from '../../src/lib/profileFields';
import { isMinor } from '../../src/lib/age';
import { useAuth } from '../../src/store/AuthContext';
import { playWelcome } from '../../src/lib/welcome';
import { Building2 } from 'lucide-react-native';
import { confirmAsync } from '../../src/utils/confirm';
import type { ProfileFieldDef } from '../../src/types';

export default function CompleteProfileScreen() {
  const router = useRouter();
  const { refreshProfileStatus, logout } = useAuth();
  const [allFields, setFields] = useState<ProfileFieldDef[]>(FALLBACK_PROFILE_FIELDS);
  const [parentAgreed, setParentAgreed] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [orgName, setOrgName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchProfile = () =>
    getMyProfile()
      .then((p) => {
        const usable = resolveMemberFields(p);
        setFields(usable);
        setOrgName(p.organization?.name ?? null);
        setParentAgreed(p.parentPermission === 'GIVEN');
        setValues(valuesFromProfile(usable, p as unknown as Record<string, unknown>));
      })
      // Without the profile we don't know which fields this organization needs, so don't guess.
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  useEffect(() => { fetchProfile(); }, []);
  const load = () => { setLoading(true); setLoadFailed(false); fetchProfile(); };

  const signOut = async () => {
    if (await confirmAsync({ title: 'Sign out?', message: 'You can finish setting up next time you sign in.', confirmLabel: 'Sign out' })) {
      await logout();
      router.replace('/(auth)/welcome' as any);
    }
  };

  const setValue = (key: string, value: string) => setValues((prev) => ({ ...prev, [key]: value }));

  const birthDate = dayFirstDateToIso(values.dateOfBirth ?? '');
  const waiting = !!birthDate && isMinor(birthDate) && !parentAgreed;
  const fields = useMemo(() => withoutMedical(allFields, waiting), [allFields, waiting]);
  const missingRequired = fields.filter((f) => f.required && !(values[f.key] ?? '').toString().trim()).length;
  const canSubmit = useMemo(() => {
    return fields.every((f) => {
      const value = (values[f.key] ?? '').toString().trim();
      if (f.required && value.length === 0) return false;
      if (f.type === 'date' && value && !dayFirstDateToIso(value)) return false;
      return true;
    });
  }, [fields, values]);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      const { columnPatch, profile } = buildProfilePatch(fields, values);
      await updateMyProfile({ ...columnPatch, profile } as any);
      await refreshProfileStatus();
      await playWelcome("You're all set!");
      router.replace('/');
    } catch (err: any) {
      const raw = err.response?.data?.message;
      setError((Array.isArray(raw) ? raw.join('\n') : raw) || err.message || 'Could not save your profile details.');
    } finally {
      setSubmitting(false);
    }
  };

  const grouped = fields.reduce<Record<string, ProfileFieldDef[]>>((acc, f) => {
    (acc[f.group] ??= []).push(f);
    return acc;
  }, {});

  if (loading) {
    return (
      <Screen padded>
        <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
      </Screen>
    );
  }

  if (loadFailed) {
    return (
      <Screen padded>
        <ScreenHeader title="Complete profile" />
        <EmptyState title="Could not load your profile" message="Check your connection and try again." onRetry={load} />
        <Pressable accessibilityRole="button" onPress={signOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>
      </Screen>
    );
  }

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <ScreenHeader
          title="Complete profile"
          subtitle={
            orgName
              ? 'A few details your safety team needs. Medical details are only shared in an emergency.'
              : 'Only what responders need if you trigger SOS.'
          }
        />
        {orgName && (
          <Glass style={styles.orgBanner}>
            <Building2 size={20} color={colors.primaryInk} />
            <Text style={styles.orgText}>You joined <Text style={styles.orgName}>{orgName}</Text></Text>
          </Glass>
        )}

        <View style={styles.form}>
          {Object.entries(grouped).map(([group, groupFields]) => (
            <View key={group} style={{ gap: spacing.md }}>
              <Text style={styles.sectionTitle}>{group.replace(/_/g, ' ')}</Text>
              {groupFields.map((f) => (
                <ProfileFieldInput key={f.key} field={f} value={values[f.key] ?? ''} onChange={(v) => setValue(f.key, v)} />
              ))}
            </View>
          ))}

          {waiting && (
            <Text style={styles.remaining}>
              {orgName
                ? `Because you are under 18, ${orgName} will confirm your parent's permission. SOS works right away. Reports open after that.`
                : "SOS and trusted contacts work right away. To send reports too, join your school, college or organization from Profile."}
            </Text>
          )}
          {error && <Text style={styles.error}>{error}</Text>}
          {missingRequired > 0 && <Text style={styles.remaining}>{missingRequired} required {missingRequired === 1 ? 'field' : 'fields'} left (marked *)</Text>}

          <Button label="Complete setup" onPress={handleSubmit} loading={submitting} disabled={!canSubmit} style={styles.button} />
          <LegalNote action="Complete setup" />
          <Pressable accessibilityRole="button" onPress={signOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: spacing.xxl },
  form: { marginTop: spacing.lg, gap: spacing.lg },
  sectionTitle: { ...typography.h2, fontSize: 19, color: colors.ink, textTransform: 'capitalize' },
  error: { ...typography.caption, color: colors.error, textAlign: 'center' },
  button: { marginTop: spacing.md },
  remaining: { ...typography.caption, color: colors.subink, textAlign: 'center' },
  orgBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: -spacing.sm },
  orgText: { ...typography.body, fontSize: 15, color: colors.ink, flex: 1 },
  orgName: { fontFamily: fonts.semibold },
  signOut: { minHeight: 48, justifyContent: 'center', alignSelf: 'center', paddingHorizontal: spacing.lg },
  signOutText: { ...typography.label, color: colors.subink },
});
