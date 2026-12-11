import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { ScreenHeader, EmptyState, Glass } from '../../src/components/ui-kit';
import { ProfileFieldInput } from '../../src/components/ProfileFieldInput';
import { Screen } from '../../src/components/PhoneFrame';
import { colors, spacing, typography, shadows } from '../../src/constants/theme';
import { getMyProfile, updateMyProfile } from '../../src/services/membersService';
import { dayFirstDateToIso, formatDayFirstDate, isValidIsoDate, buildProfilePatch, resolveMemberFields, FALLBACK_PROFILE_FIELDS } from '../../src/lib/profileFields';
import { useAuth } from '../../src/store/AuthContext';
import { Check, Building2 } from 'lucide-react-native';
import { confirmAsync } from '../../src/utils/confirm';
import type { ProfileFieldDef } from '../../src/types';

const DAY_FIRST_DATE_FIELDS = new Set(['dateOfBirth', 'startDate']);

export default function CompleteProfileScreen() {
  const router = useRouter();
  const { refreshProfileStatus, logout } = useAuth();
  const [fields, setFields] = useState<ProfileFieldDef[]>(FALLBACK_PROFILE_FIELDS);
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
        const next: Record<string, string> = {};
        for (const f of usable) {
          const fromColumn = (p as Record<string, unknown>)[f.key];
          const fromProfile = p.profile?.[f.key];
          const raw = fromColumn ?? fromProfile ?? '';
          const value = raw === true ? 'true' : raw === false ? 'false' : String(raw ?? '');
          next[f.key] = DAY_FIRST_DATE_FIELDS.has(f.key) ? formatDayFirstDate(value) : value;
        }
        setValues(next);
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

  const missingRequired = fields.filter((f) => f.required && !(values[f.key] ?? '').toString().trim()).length;
  const canSubmit = useMemo(() => {
    return fields.every((f) => {
      const value = (values[f.key] ?? '').toString().trim();
      if (f.required && value.length === 0) return false;
      if (f.type === 'date' && value && !(DAY_FIRST_DATE_FIELDS.has(f.key) ? dayFirstDateToIso(value) : isValidIsoDate(value))) return false;
      return true;
    });
  }, [fields, values]);

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      const apiValues = { ...values };
      for (const field of fields) {
        if (!DAY_FIRST_DATE_FIELDS.has(field.key) || !apiValues[field.key]?.trim()) continue;
        const isoDate = dayFirstDateToIso(apiValues[field.key]);
        if (!isoDate) throw new Error(`Enter ${field.label} as DD/MM/YYYY.`);
        apiValues[field.key] = isoDate;
      }
      const { columnPatch, profile } = buildProfilePatch(fields, apiValues);
      await updateMyProfile({ ...columnPatch, profile } as any);
      await refreshProfileStatus();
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
                <ProfileFieldInput key={f.key} field={f} value={values[f.key] ?? ''} onChange={(v) => setValue(f.key, v)} dateFormat={DAY_FIRST_DATE_FIELDS.has(f.key) ? 'day-first' : 'iso'} />
              ))}
            </View>
          ))}

          {error && <Text style={styles.error}>{error}</Text>}
          {missingRequired > 0 && <Text style={styles.remaining}>{missingRequired} required {missingRequired === 1 ? 'field' : 'fields'} left (marked *)</Text>}

          <Pressable
            accessibilityRole="button"
            style={[styles.button, (!canSubmit || submitting) && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={!canSubmit || submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.buttonText}>Complete setup</Text>
                <Check size={20} color="#FFF" />
              </>
            )}
          </Pressable>
          <Pressable accessibilityRole="button" onPress={signOut} style={styles.signOut}><Text style={styles.signOutText}>Sign out</Text></Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: spacing.xxl },
  form: { marginTop: spacing.xl, gap: spacing.lg },
  sectionTitle: { ...typography.h3, fontSize: 16, color: colors.primary, textTransform: 'capitalize' },
  error: { ...typography.caption, color: colors.error, textAlign: 'center' },
  button: {
    flexDirection: 'row',
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
    ...shadows.soft,
    gap: 8,
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { fontFamily: 'Inter_500Medium', fontSize: 15, color: '#FFFFFF' },
  remaining: { ...typography.caption, color: colors.subink, textAlign: 'center', marginBottom: -spacing.md },
  orgBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: -spacing.sm },
  orgText: { ...typography.body, fontSize: 15, color: colors.ink, flex: 1 },
  orgName: { fontFamily: 'Inter_600SemiBold' },
  signOut: { minHeight: 48, justifyContent: 'center', alignSelf: 'center', paddingHorizontal: spacing.lg },
  signOutText: { ...typography.label, color: colors.subink },
});
