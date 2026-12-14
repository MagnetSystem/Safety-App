import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { FileText, Bell, LifeBuoy, ChevronRight } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass, StatusPill, LoadingCards, EmptyState } from '../../src/components/ui-kit';
import { SOSButton } from '../../src/components/SOSButton';
import { Frost } from '../../src/components/GlassSurface';
import { colors, typography, glassSurface } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { getReports } from '../../src/services/incidentsService';
import { getMyProfile } from '../../src/services/membersService';
import { getMyContacts } from '../../src/services/trustedContactsService';
import { getNotifications } from '../../src/services/notificationsService';
import { flushSos } from '../../src/services/pendingSos';
import { categoryLabel, type Report, type StudentProfile } from '../../src/types';

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reportError, setReportError] = useState(false);
  const [contextError, setContextError] = useState(false);
  const [contacts, setContacts] = useState(0);
  const request = useRef(0);
  const load = useCallback(async (refresh = false) => {
    const current = ++request.current;
    if (refresh) setRefreshing(true);
    flushSos().catch(() => {});
    const [p, r, n, c] = await Promise.allSettled([
      getMyProfile(), getReports({ pageSize: 3 }),
      getNotifications({ unreadOnly: true, pageSize: 1 }),
      getMyContacts(),
    ]);
    if (current !== request.current) return;
    if (p.status === 'fulfilled') setProfile(p.value);
    if (r.status === 'fulfilled') setReports(r.value.items);
    if (n.status === 'fulfilled') setUnreadCount(n.value.total);
    if (c.status === 'fulfilled') setContacts(c.value.filter((x) => x.status === 'ACTIVE').length);
    setReportError(r.status === 'rejected');
    setContextError(p.status === 'rejected');
    setLoading(false);
    setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]));
  const firstName = profile?.name?.split(' ')[0] || 'there';
  const inOrganization = !!(profile?.organizationId ?? profile?.college?.id ?? user?.organizationId);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return <Screen padded>
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.name} accessibilityRole="header">{greeting}, {firstName}.</Text>
          {(profile?.college?.name ?? profile?.organization?.name) ? <Text style={styles.secondary}>{profile?.college?.name ?? profile?.organization?.name}</Text> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} style={({ pressed }) => [styles.bell, pressed && styles.pressed]} onPress={() => router.push('/notifications')}>
          <View pointerEvents="none" style={styles.bellSurface}><Frost /><Bell size={22} color={colors.ink} /></View>
          {unreadCount > 0 && <View pointerEvents="none" style={styles.badge}><Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text></View>}
        </Pressable>
      </View>
      {/* The one loud thing in the app: nothing frames it, nothing competes with it. */}
      <View style={styles.hero}>
        <SOSButton onArmed={() => router.push('/report/emergency')} />
        <Text style={styles.recipient}>{loading ? 'Checking who will be alerted…' : contextError ? 'Could not check who will be alerted.' : recipientsText(inOrganization, contacts)}</Text>
      </View>
      {contextError && <Pressable accessibilityRole="button" onPress={() => void load(true)} style={styles.retry}><Text style={styles.link}>Refresh safety setup</Text></Pressable>}
      <Text style={styles.sectionTitle}>How can we help?</Text>
      {inOrganization ? <View style={styles.actions}>
        <Pressable accessibilityRole="button" onPress={() => router.push('/report/new')} style={({ pressed }) => [styles.action, { backgroundColor: colors.primaryTint }, pressed && styles.pressed]}>
          <Frost /><View style={[styles.icon, { backgroundColor: colors.surface }]}><FileText size={22} color={colors.primaryInk} /></View><View style={{ flex: 1 }}><Text style={styles.cardTitle}>Report an issue</Text><Text style={styles.secondary}>Share with your organization</Text></View><ChevronRight size={18} color={colors.primaryInk} />
        </Pressable>
      </View> : <Glass><Text style={styles.secondary}>Join an organization to submit and track incident reports.</Text><Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/(tabs)/profile', params: { section: 'org' } })} style={styles.retry}><Text style={styles.link}>Join your organization</Text></Pressable></Glass>}
      <Pressable accessibilityRole="button" onPress={() => router.push('/help')} style={({ pressed }) => [styles.support, pressed && styles.pressed]}><Frost /><LifeBuoy size={24} color={colors.primaryInk} /><View style={{ flex: 1 }}><Text style={styles.cardTitle}>Talk to someone</Text><Text style={styles.secondary}>Helplines and people who will listen</Text></View><ChevronRight size={18} color={colors.primaryInk} /></Pressable>
      <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Recent reports</Text><Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/reports')} style={styles.retry}><Text style={styles.link}>See all</Text></Pressable></View>
      {loading ? <LoadingCards /> : reportError ? <EmptyState title="Reports could not load" message="Please try again to see your latest updates." onRetry={() => void load(true)} /> : reports.length === 0 ? <EmptyState title="A space for your updates" message="Reports you submit will appear here. You can follow their progress at any time." /> : <View style={{ gap: 12 }}>{reports.map(r => <Pressable accessibilityRole="button" key={r.id} onPress={() => router.push(`/reports/${r.id}`)}><Glass style={{ gap: 10 }}><Text style={styles.cardTitle}>{r.type === 'EMERGENCY' ? 'Emergency SOS' : categoryLabel(r.category)}</Text><Text style={styles.secondary}>{new Date(r.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</Text><StatusPill status={r.status} /></Glass></Pressable>)}</View>}
    </ScrollView>
  </Screen>;
}
const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 24, gap: 18 },
  header: { width: '100%', flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  headerText: { flex: 1, minWidth: 0 },
  name: { ...typography.h1, fontSize: 30, lineHeight: 36, color: colors.ink },
  secondary: { ...typography.caption, color: colors.subink, marginTop: 4 },
  bell: { width: 48, height: 48, flexShrink: 0, borderRadius: 18 },
  bellSurface: { ...glassSurface, width: '100%', height: '100%', borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 4, right: 4, minWidth: 18, minHeight: 18, backgroundColor: colors.error, borderRadius: 9, borderWidth: 2, borderColor: colors.surface, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 10, lineHeight: 14, includeFontPadding: false, textAlign: 'center', fontFamily: 'Inter_600SemiBold' },
  hero: { alignItems: 'center', gap: 10, paddingVertical: 28 },
  recipient: { ...typography.label, color: colors.subink, textAlign: 'center', maxWidth: 280 },
  sectionTitle: { ...typography.h2, fontSize: 19, color: colors.ink },
  icon: { width: 44, height: 44, borderRadius: 15, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { ...typography.h3, fontSize: 16, color: colors.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  action: { ...glassSurface, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, borderRadius: 24 },
  support: { ...glassSurface, flexDirection: 'row', gap: 12, alignItems: 'center', padding: 18, borderRadius: 24, backgroundColor: colors.surface },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  retry: { minHeight: 48, justifyContent: 'center' },
  link: { ...typography.label, color: colors.primaryInk },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
});

function recipientsText(inOrganization: boolean, contacts: number) {
  const people = `${contacts} trusted contact${contacts === 1 ? '' : 's'}`;
  if (inOrganization && contacts > 0) return `Alerts your safety team and ${people}.`;
  if (inOrganization) return 'Alerts your organization safety team.';
  if (contacts > 0) return `Alerts your ${people}.`;
  return 'Add a trusted contact in Profile so someone is alerted.';
}
