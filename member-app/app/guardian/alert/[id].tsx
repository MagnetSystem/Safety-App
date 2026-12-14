import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Linking, RefreshControl } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { MapPin, Phone, HandHeart, Navigation, Siren, CheckCircle2 } from 'lucide-react-native';
import { Screen } from '../../../src/components/PhoneFrame';
import { Glass, ScreenHeader, LoadingCards, EmptyState, StatusPill } from '../../../src/components/ui-kit';
import { Button, adminStyles, timeAgo } from '../../../src/components/admin-kit';
import { colors, radius, spacing, typography } from '../../../src/constants/theme';
import { acknowledgeSos, errorMessage } from '../../../src/services/adminService';
import { getContactAlert, type ContactAlert } from '../../../src/services/trustedContactsService';
import type { ComplaintStatus } from '../../../src/types';

const OPEN = ['SUBMITTED', 'UNDER_REVIEW', 'INVESTIGATING', 'MORE_INFO_REQUESTED'];

function isRecent(iso: string | null | undefined, ms: number) {
  return iso != null && Date.now() - new Date(iso).getTime() < ms;
}

/** What a trusted contact sees when someone they protect presses SOS. */
export default function ContactAlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [alert, setAlert] = useState<ContactAlert | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [acking, setAcking] = useState(false);
  const [ackError, setAckError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!id) return;
    if (refresh) setRefreshing(true);
    try { setAlert(await getContactAlert(id)); setFailed(false); }
    catch { setFailed(true); }
    finally { setLoading(false); setRefreshing(false); }
  }, [id]);

  // Refresh every 15 s while the alert is open so the location stays current.
  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [load]));

  const respond = async () => {
    if (!alert) return;
    setAcking(true); setAckError(null);
    try {
      const r = await acknowledgeSos(alert.id);
      setAlert({ ...alert, acknowledgedAt: r.acknowledgedAt, acknowledgedByName: r.acknowledgedByName });
    } catch (err) { setAckError(errorMessage(err, 'Could not let them know. Try again.')); }
    finally { setAcking(false); }
  };

  if (loading) return <Screen padded><ScreenHeader title="SOS alert" back="/protecting" /><LoadingCards /></Screen>;
  if (failed || !alert) return (
    <Screen padded>
      <ScreenHeader title="SOS alert" back="/protecting" />
      <EmptyState title="This alert could not load" message="You may have been removed as their trusted contact, or you are offline." onRetry={() => void load(true)} />
    </Screen>
  );

  const first = alert.member.name.split(' ')[0];
  const safe = !!alert.reporterSafeAt;
  const open = OPEN.includes(alert.status) && !safe;
  const hasLocation = alert.gpsLat != null && alert.gpsLng != null;
  const mapsUrl = hasLocation ? `https://www.google.com/maps/search/?api=1&query=${alert.gpsLat},${alert.gpsLng}` : null;
  const fresh = isRecent(alert.lastLocationAt, 2 * 60_000);

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={adminStyles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}>
        <ScreenHeader title={`${alert.member.name} pressed SOS`} subtitle={`${timeAgo(alert.createdAt)} · ${new Date(alert.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`} back="/protecting" />

        <View style={styles.pills}>
          <View style={styles.sosTag}><Siren size={14} color="#FFFFFF" /><Text style={styles.sosTagText}>SOS</Text></View>
          <StatusPill status={alert.status as ComplaintStatus} />
        </View>

        <Glass style={{ gap: spacing.sm }}>
          <Text style={adminStyles.cardTitle}>Where {first} is</Text>
          {hasLocation ? (
            <View style={styles.row}>
              <Navigation size={16} color={fresh ? colors.success : colors.mutedink} />
              <Text style={adminStyles.caption}>
                {fresh ? 'Live location' : 'Last known location'}
                {alert.lastLocationAt ? ` · updated ${timeAgo(alert.lastLocationAt)}` : ' · from when the SOS was sent'}
              </Text>
            </View>
          ) : <Text style={adminStyles.caption}>{first}&apos;s phone did not share a location.</Text>}
          <View style={styles.actions}>
            {mapsUrl && <Button label="Open map" icon={<MapPin size={18} color="#FFFFFF" />} onPress={() => Linking.openURL(mapsUrl)} style={{ flex: 1 }} />}
            {alert.member.mobile && <Button tone="secondary" label={`Call ${first}`} icon={<Phone size={18} color={colors.primaryInk} />} onPress={() => Linking.openURL(`tel:${alert.member.mobile}`)} style={{ flex: 1 }} />}
          </View>
        </Glass>

        {safe && (
          <View style={styles.safeBanner} accessibilityLiveRegion="polite">
            <CheckCircle2 size={22} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.safeTitle}>{first} is safe</Text>
              <Text style={styles.safeSub}>Marked safe at {new Date(alert.reporterSafeAt!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. You no longer need to respond.</Text>
            </View>
          </View>
        )}

        <Glass style={!alert.acknowledgedAt && open ? [{ gap: spacing.sm }, styles.urgent] : { gap: spacing.sm }}>
          <Text style={adminStyles.cardTitle}>Response</Text>
          {alert.acknowledgedAt ? (
            <View style={styles.row}>
              <HandHeart size={18} color={colors.success} />
              <Text style={styles.body}>{alert.acknowledgedByName ?? 'Someone'} is responding · {timeAgo(alert.acknowledgedAt)}</Text>
            </View>
          ) : open ? (
            <>
              <Text style={adminStyles.caption}>Nobody has said they are on the way. If you are going to help, tell {first} and everyone else.</Text>
              {ackError && <Text style={adminStyles.error}>{ackError}</Text>}
              <Button size="large" label="I'm on it" icon={<HandHeart size={20} color="#FFFFFF" />} onPress={respond} loading={acking} />
            </>
          ) : <Text style={adminStyles.caption}>{safe ? 'Nobody needs to respond now.' : 'This alert is closed.'}</Text>}
          {alert.organization && <Text style={adminStyles.caption}>{alert.organization.name}&apos;s safety team was also alerted.</Text>}
        </Glass>

        {!safe && <Button size="large" tone="danger" label="Call 112" icon={<Phone size={18} color={colors.error} />} onPress={() => Linking.openURL('tel:112')} />}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: -spacing.md },
  sosTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.error, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  sosTagText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFFFFF', letterSpacing: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  body: { ...typography.body, color: colors.ink, flex: 1 },
  urgent: { borderColor: colors.error, borderWidth: 2 },
  safeBanner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.responding, borderRadius: radius.lg, padding: spacing.lg },
  safeTitle: { ...typography.label, fontSize: 16, color: '#FFFFFF' },
  safeSub: { ...typography.caption, color: 'rgba(255,255,255,0.9)', marginTop: 2 },
});
