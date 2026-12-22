import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, Share } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Bell, Siren, Share2, Copy, Check, ShieldCheck, Inbox, Clock, Search, CircleCheck } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass, LoadingCards, EmptyState } from '../../src/components/ui-kit';
import { Mascot } from '../../src/components/Mascot';
import { Button, CaseCard, SectionTitle, StatTile, adminStyles, reporterName, timeAgo } from '../../src/components/admin-kit';
import { colors, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { canManage, roleLabel } from '../../src/lib/roles';
import { getCases, getDashboard, getJoinCode, getMeDetails, inviteMessage, type Case, type OrgDashboard } from '../../src/services/adminService';
import { getNotifications } from '../../src/services/notificationsService';

const OPEN = (c: Case) => c.status !== 'RESOLVED' && c.status !== 'CLOSED';
const POLL_MS = 20_000;

export default function AdminHome() {
  const router = useRouter();
  const { user } = useAuth();
  const manager = canManage(user?.role);
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [stats, setStats] = useState<OrgDashboard | null>(null);
  const [cases, setCases] = useState<Case[]>([]);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const request = useRef(0);

  const load = useCallback(async (refresh = false) => {
    const current = ++request.current;
    if (refresh) setRefreshing(true);
    const [me, d, c, n, j] = await Promise.allSettled([
      getMeDetails(), getDashboard(), getCases({ pageSize: 30 }),
      getNotifications({ unreadOnly: true, pageSize: 1 }),
      manager ? getJoinCode() : Promise.reject(new Error('not allowed')),
    ]);
    if (current !== request.current) return;
    if (me.status === 'fulfilled') { setName(me.value.orgStaff?.name ?? ''); setOrgName(me.value.orgStaff?.organization.name ?? ''); }
    if (d.status === 'fulfilled') setStats(d.value);
    if (c.status === 'fulfilled') setCases(c.value.items);
    if (n.status === 'fulfilled') setUnread(n.value.total);
    if (j.status === 'fulfilled') setJoinCode(j.value.joinCode);
    setFailed(c.status === 'rejected' && d.status === 'rejected');
    setLoading(false);
    setRefreshing(false);
  }, [manager]);

  // Refresh on focus and keep polling while the screen is open so a new SOS shows up quickly.
  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => { clearInterval(timer); request.current += 1; };
  }, [load]));

  const sos = cases.filter(c => c.type === 'EMERGENCY' && OPEN(c));
  const recent = cases.filter(c => !(c.type === 'EMERGENCY' && OPEN(c))).slice(0, 4);
  const firstName = name.split(' ')[0] || 'there';

  const shareInvite = async () => {
    if (!joinCode) return;
    await Share.share({ message: inviteMessage(orgName || 'our organization', joinCode) }).catch(() => {});
  };
  const copyCode = async () => {
    if (!joinCode) return;
    await Clipboard.setStringAsync(joinCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={adminStyles.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}>
        <View style={styles.header}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={adminStyles.eyebrow} numberOfLines={1}>{orgName || 'Your organization'}</Text>
            <Text style={styles.title}>Hi, {firstName}</Text>
            <View style={styles.roleTag}><ShieldCheck size={14} color={colors.primaryInk} /><Text style={styles.roleText}>{roleLabel(user?.role)}</Text></View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Notifications${unread ? `, ${unread} unread` : ''}`} onPress={() => router.push('/notifications')} style={({ pressed }) => [styles.bell, pressed && { opacity: 0.75 }]}>
            <Bell size={22} color={colors.ink} />
            {unread > 0 && <View pointerEvents="none" style={styles.badge}><Text style={styles.badgeText}>{unread > 9 ? '9+' : unread}</Text></View>}
          </Pressable>
        </View>

        {sos.length > 0 && (
          <View style={styles.sosBox} accessibilityRole="alert">
            <View style={styles.sosHead}><Siren size={20} color="#FFFFFF" /><Text style={styles.sosTitle}>{sos.length === 1 ? 'Active SOS alert' : `${sos.length} active SOS alerts`}</Text></View>
            {sos.slice(0, 3).map(c => (
              <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push(`/admin/case/${c.id}` as any)} style={({ pressed }) => [styles.sosItem, pressed && { opacity: 0.85 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sosName}>{reporterName(c)}</Text>
                  <Text style={styles.sosMeta}>{timeAgo(c.createdAt)}{c.location ? ` · ${c.location}` : c.gpsLat ? ' · Location shared' : ''}</Text>
                </View>
                <Text style={styles.sosOpen}>Respond</Text>
              </Pressable>
            ))}
          </View>
        )}

        {loading ? <LoadingCards /> : failed ? (
          <EmptyState title="Could not load your dashboard" message="Check your connection and try again." onRetry={() => void load(true)} />
        ) : (
          <>
            <View style={styles.stats}>
              <StatTile label="New today" icon={Inbox} value={stats?.todayReports ?? 0} onPress={() => router.push({ pathname: '/(admin)/cases', params: { status: 'ALL' } } as any)} />
              <StatTile label="Waiting for review" icon={Clock} value={stats?.pending ?? 0} tone={(stats?.pending ?? 0) > 0 ? 'warn' : 'neutral'} onPress={() => router.push({ pathname: '/(admin)/cases', params: { status: 'SUBMITTED' } } as any)} />
              <StatTile label="Investigating" icon={Search} value={stats?.investigating ?? 0} onPress={() => router.push({ pathname: '/(admin)/cases', params: { status: 'INVESTIGATING' } } as any)} />
              <StatTile label="Resolved" icon={CircleCheck} value={stats?.resolved ?? 0} tone="good" onPress={() => router.push({ pathname: '/(admin)/cases', params: { status: 'RESOLVED' } } as any)} />
            </View>

            {manager && joinCode && (
              <Glass style={styles.invite}>
                <View style={styles.inviteHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={adminStyles.cardTitle}>Invite people to join</Text>
                    <Text style={adminStyles.caption}>Members enter this code when they sign up, or tap the invite link you share.</Text>
                  </View>
                  <Mascot size={76} mood="calm" />
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Join code ${joinCode}. Tap to copy`} onPress={copyCode} style={styles.codeBox}>
                  <Text style={styles.code} selectable>{joinCode}</Text>
                  {copied ? <Check size={20} color={colors.success} /> : <Copy size={20} color={colors.primaryInk} />}
                </Pressable>
                <Button label="Share invite" icon={<Share2 size={18} color="#FFFFFF" />} onPress={shareInvite} />
              </Glass>
            )}

            <SectionTitle title="Latest cases" action="See all" onAction={() => router.push({ pathname: '/(admin)/cases', params: { status: 'ALL' } } as any)} />
            {recent.length === 0 ? (
              <EmptyState title="No cases yet" message={manager ? 'When members report something, it will show up here. Share your join code to get people on board.' : 'Cases assigned to you will show up here.'} />
            ) : (
              <View style={{ gap: spacing.md }}>{recent.map(c => <CaseCard key={c.id} item={c} onPress={() => router.push(`/admin/case/${c.id}` as any)} />)}</View>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  title: { ...typography.h1, lineHeight: 38, color: colors.ink, marginTop: 2 },
  roleTag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 8, backgroundColor: colors.primaryTint, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  roleText: { ...typography.caption, fontFamily: fonts.medium, color: colors.primaryInk },
  bell: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },
  inviteHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  badge: { position: 'absolute', top: 2, right: 2, minWidth: 18, minHeight: 18, backgroundColor: colors.error, borderRadius: 9, borderWidth: 2, borderColor: colors.surface, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 10, lineHeight: 14, includeFontPadding: false, fontFamily: fonts.semibold },
  sosBox: { backgroundColor: colors.error, borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  sosHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sosTitle: { ...typography.h3, color: '#FFFFFF' },
  sosItem: { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: radius.lg, padding: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  sosName: { ...typography.label, color: '#FFFFFF' },
  sosMeta: { ...typography.caption, color: 'rgba(255,255,255,0.85)' },
  sosOpen: { ...typography.label, color: colors.error, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, overflow: 'hidden' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  invite: { gap: spacing.md },
  codeBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.primaryTint, borderRadius: radius.lg, paddingHorizontal: spacing.lg, minHeight: 56 },
  code: { fontFamily: fonts.semibold, fontSize: 24, letterSpacing: 3, color: colors.primaryInk },
});
