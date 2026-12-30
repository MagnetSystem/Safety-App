import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { FileText, Bell, Users, ChevronRight } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass, StatusPill, LoadingCards, EmptyState } from '../../src/components/ui-kit';
import { SOSButton } from '../../src/components/SOSButton';
import { MascotPicture, MascotHero } from '../../src/components/Scenery';
import { StatTile } from '../../src/components/admin-kit';
import { colors, typography, glassSurface, radius, fonts } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { waitsForParent } from '../../src/lib/age';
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
  const [contacts, setContacts] = useState<number | null>(null);
  const [reportTotal, setReportTotal] = useState(0);
  const [sliding, setSliding] = useState(false);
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
    if (r.status === 'fulfilled') { setReports(r.value.items); setReportTotal(r.value.total); }
    if (n.status === 'fulfilled') setUnreadCount(n.value.total);
    if (c.status === 'fulfilled') setContacts(c.value.filter((x) => x.status === 'ACTIVE').length);
    setReportError(r.status === 'rejected');
    setContextError(p.status === 'rejected' || c.status === 'rejected');
    setLoading(false);
    setRefreshing(false);
  }, []);
  useFocusEffect(useCallback(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]));
  const firstName = profile?.name?.split(' ')[0] || 'there';
  const inOrganization = !!(profile?.organizationId ?? profile?.college?.id ?? user?.organizationId);
  return <Screen padded scene="dawn">
    <View style={styles.bleed}>
    {/* Scrolling is locked while SOS is being slid, so a finger that drifts does not move the page. */}
    <ScrollView scrollEnabled={!sliding} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent} refreshControl={<RefreshControl enabled={!sliding} refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text accessibilityRole="header" style={styles.name}>Hey, {firstName}</Text>
          <Text style={styles.place}>{profile?.college?.name ?? profile?.organization?.name ?? 'Help, whenever you need it.'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} style={({ pressed }) => [styles.bell, pressed && styles.pressed]} onPress={() => router.push('/notifications')}>
          <Bell size={22} color={colors.ink} />
          {unreadCount > 0 && <View pointerEvents="none" style={styles.badge}><Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text></View>}
        </Pressable>
      </View>

      <View style={styles.hero}>
        <MascotHero width={312} mood={sliding ? 'alert' : 'calm'} playful soon={['alert']} />
        <SOSButton onArmed={() => router.push('/report/emergency')} onSlidingChange={setSliding} />
        <Text style={styles.recipient}>{loading ? 'Checking who gets your alert...' : contextError ? 'Recipient details unavailable.' : recipientsText(inOrganization, contacts ?? 0)}</Text>
        {contextError && <Pressable accessibilityRole="button" onPress={() => void load(true)} style={styles.retry}><Text style={styles.link}>Refresh safety setup</Text></Pressable>}
      </View>

      <View style={styles.stats}>
        <StatTile label={contacts === 1 ? 'Trusted contact' : 'Trusted contacts'} value={contacts ?? '–'} icon={Users} onPress={() => router.push('/trusted-contacts' as any)} />
        <StatTile label={reportTotal === 1 ? 'Report filed' : 'Reports filed'} value={loading ? '–' : reportTotal} tone="warn" icon={FileText} onPress={() => router.push('/(tabs)/reports')} />
      </View>

      <Text style={styles.sectionTitle}>How can we help?</Text>
      <View style={{ gap: 12 }}>
        {inOrganization ? (
          <PictureCard tone="lavender" mood="calm" title="Report an issue" body={waitsForParent(profile) ? "Waiting for your parent's permission" : 'Share with your organization'} onPress={() => router.push('/report/new')} />
        ) : (
          <PictureCard tone="lavender" mood="calm" title="Join your organization" body="So you can send and track reports" onPress={() => router.push({ pathname: '/(tabs)/profile', params: { section: 'org' } })} />
        )}
        <PictureCard tone="sun" mood="rest" title="Talk to someone" body="Helplines and emergency numbers" onPress={() => router.push('/help')} />
      </View>
      <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Recent reports</Text><Pressable accessibilityRole="button" onPress={() => router.push('/(tabs)/reports')} style={styles.retry}><Text style={styles.link}>See all</Text></Pressable></View>
      {loading ? <LoadingCards /> : reportError ? <EmptyState title="Reports could not load" message="Please try again to see your latest updates." onRetry={() => void load(true)} /> : reports.length === 0 ? <EmptyState title="A space for your updates" message="Reports you submit will appear here. You can follow their progress at any time." /> : <View style={{ gap: 12 }}>{reports.map(r => <Pressable accessibilityRole="button" key={r.id} onPress={() => router.push(`/reports/${r.id}`)}><Glass style={{ gap: 10 }}><Text style={styles.cardTitle}>{r.type === 'EMERGENCY' ? 'Emergency SOS' : categoryLabel(r.category)}</Text><Text style={styles.secondary}>{new Date(r.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</Text><StatusPill status={r.status} /></Glass></Pressable>)}</View>}
    </ScrollView>
    </View>
  </Screen>;
}

function PictureCard({ tone, mood, title, body, onPress }: { tone: 'lavender' | 'sun'; mood: 'calm' | 'rest'; title: string; body: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${body}`} onPress={onPress} style={({ pressed }) => [styles.picture, pressed && styles.pressed]}>
      <MascotPicture tone={tone} mood={mood} />
      <View style={{ flex: 1 }}><Text style={styles.cardTitle}>{title}</Text><Text style={styles.secondary}>{body}</Text></View>
      <View style={styles.go}><ChevronRight size={20} color={colors.ink} /></View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Full-bleed so the SOS pulse is not cut off at the page margins.
  bleed: { flex: 1, marginHorizontal: -20 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 24, gap: 20 },
  header: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerText: { flex: 1, minWidth: 0 },
  name: { ...typography.h1, lineHeight: 38, color: colors.ink },
  place: { ...typography.body, fontSize: 15, color: colors.subink },
  secondary: { ...typography.caption, color: colors.subink, marginTop: 2 },
  bell: { width: 52, height: 52, flexShrink: 0, borderRadius: 26, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: 2, right: 2, minWidth: 20, minHeight: 20, backgroundColor: colors.error, borderRadius: 10, borderWidth: 2, borderColor: colors.surface, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, lineHeight: 15, includeFontPadding: false, textAlign: 'center', fontFamily: fonts.bold },
  hero: { gap: 6, marginTop: -4 },
  recipient: { ...typography.caption, fontSize: 15, color: colors.subink, textAlign: 'center' },
  stats: { flexDirection: 'row', gap: 12 },
  sectionTitle: { ...typography.h2, color: colors.ink },
  cardTitle: { ...typography.h3, color: colors.ink },
  picture: { ...glassSurface, flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.card, padding: 6, paddingRight: 14 },
  go: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -8 },
  retry: { minHeight: 48, justifyContent: 'center', alignSelf: 'center' },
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
