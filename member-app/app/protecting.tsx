import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Siren, ChevronRight } from 'lucide-react-native';
import { Screen } from '../src/components/PhoneFrame';
import { Glass, ScreenHeader, GlassInput, LoadingCards, EmptyState } from '../src/components/ui-kit';
import { Button, adminStyles, timeAgo } from '../src/components/admin-kit';
import { colors, radius, spacing, typography, fonts } from '../src/constants/theme';
import { confirmAsync } from '../src/utils/confirm';
import { errorMessage } from '../src/services/adminService';
import {
  acceptInvite, getContactAlerts, getPeopleIProtect, stopProtecting, type ContactAlert, type ProtectedPerson,
} from '../src/services/trustedContactsService';

const OPEN = ['SUBMITTED', 'UNDER_REVIEW', 'INVESTIGATING', 'MORE_INFO_REQUESTED'];

export default function ProtectingScreen() {
  const router = useRouter();
  const [people, setPeople] = useState<ProtectedPerson[]>([]);
  const [alerts, setAlerts] = useState<ContactAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    const [p, a] = await Promise.allSettled([getPeopleIProtect(), getContactAlerts()]);
    if (p.status === 'fulfilled') setPeople(p.value);
    if (a.status === 'fulfilled') setAlerts(a.value);
    setLoadError(p.status === 'rejected' || a.status === 'rejected');
    setLoading(false); setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const join = async () => {
    setJoining(true); setMessage(null);
    try {
      const r = await acceptInvite(code);
      setCode('');
      setMessage({ ok: true, text: `You are now ${r.member.name}'s trusted contact. You will be alerted if they press SOS.` });
      await load();
    } catch (err) { setMessage({ ok: false, text: errorMessage(err, 'That code did not work.') }); }
    finally { setJoining(false); }
  };

  const stop = async (p: ProtectedPerson) => {
    const ok = await confirmAsync({
      title: `Stop protecting ${p.name}?`,
      message: 'You will no longer be alerted when they press SOS. They can invite you again later.',
      confirmLabel: 'Stop', destructive: true,
    });
    if (!ok) return;
    try { await stopProtecting(p.id); await load(); } catch { /* list stays as it was */ }
  };

  const active = alerts.filter((a) => OPEN.includes(a.status));

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={adminStyles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}>
        <ScreenHeader title="People I protect" subtitle="You are alerted when they press SOS" back="/(tabs)/profile" />

        {loadError && <EmptyState title="Could not check for alerts" message="Someone you protect may need help. Check your connection and try again." onRetry={() => void load(true)} />}

        {active.map((a) => (
          <Pressable key={a.id} accessibilityRole="button" onPress={() => router.push(`/guardian/alert/${a.id}` as any)} style={styles.alert}>
            <Siren size={22} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.alertTitle}>{a.member.name} pressed SOS</Text>
              <Text style={styles.alertSub}>{timeAgo(a.createdAt)} · {a.acknowledgedByName ? `${a.acknowledgedByName} is responding` : 'No one responding yet'}</Text>
            </View>
            <ChevronRight size={20} color="#FFFFFF" />
          </Pressable>
        ))}

        <Glass style={{ gap: spacing.xs }}>
          <Text style={adminStyles.cardTitle}>Got a code?</Text>
          <Text style={[adminStyles.caption, { marginBottom: spacing.sm }]}>To protect someone, ask them to open Profile → Trusted contacts and send you their code.</Text>
          <GlassInput label="Invite code" placeholder="8 letters and numbers" value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" autoCorrect={false} />
          {message && <Text style={[message.ok ? styles.ok : adminStyles.error, { marginBottom: spacing.sm }]}>{message.text}</Text>}
          <Button label="Become their trusted contact" onPress={join} loading={joining} disabled={code.replace(/\W/g, '').length < 6} />
        </Glass>

        {loading ? <LoadingCards /> : people.length === 0 ? !loadError && (
          <EmptyState title="Nobody yet" message="People you protect will show here after you enter their code." />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {people.map((p) => (
              <View key={p.id} style={styles.card}>
                <View style={styles.avatar}><Text style={styles.avatarText}>{p.name.slice(0, 1).toUpperCase()}</Text></View>
                <Text style={[styles.name, { flex: 1 }]} numberOfLines={1}>{p.name}</Text>
                <Pressable accessibilityRole="button" onPress={() => stop(p)} hitSlop={8} style={styles.remove}>
                  <Text style={styles.removeText}>Stop</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  alert: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.error, borderRadius: radius.card, padding: spacing.lg },
  alertTitle: { ...typography.label, fontSize: 16, color: '#FFFFFF' },
  alertSub: { ...typography.caption, color: 'rgba(255,255,255,0.9)', marginTop: 2 },
  ok: { ...typography.caption, color: colors.success },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.card, padding: spacing.md, minHeight: 64 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.primaryInk },
  name: { ...typography.label, fontSize: 16, color: colors.ink },
  remove: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.sm },
  removeText: { ...typography.label, fontSize: 13, color: colors.error },
});
