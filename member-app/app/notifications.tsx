import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, SectionList, RefreshControl, Linking } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Phone, MessageSquareText, Navigation, Siren, FileText, UserRound } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { EmptyState, LoadingCards } from '../src/components/ui-kit';
import { Mascot } from '../src/components/Mascot';
import { colors, fonts, glassSurface, gradients, radius, spacing, typography } from '../src/constants/theme';
import { useAuth } from '../src/store/AuthContext';
import { caseHref, homeFor, isOperator } from '../src/lib/roles';
import { getCase, type Case } from '../src/services/adminService';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type AppNotification,
} from '../src/services/notificationsService';

const EMERGENCY_TYPES = new Set(['NEW_EMERGENCY_REPORT', 'GUARDIAN_EMERGENCY', 'SOS_ESCALATED']);
const REPLY_TYPES = new Set(['NEW_MESSAGE', 'MORE_INFO_REQUESTED']);

const incidentIdOf = (n: AppNotification) => (n.data?.incidentId ?? n.data?.complaintId) as string | undefined;

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
}

function isToday(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const operator = isOperator(user?.role);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [cases, setCases] = useState<Record<string, Case>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback((isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    getNotifications({ pageSize: 50 })
      .then(async (data) => {
        setItems(data.items);
        setLoadError(false);
        // Team members see who is behind each alert: look up the reporter of each case once.
        if (!operator) return;
        const ids = [...new Set(data.items.map(incidentIdOf).filter((id): id is string => !!id))];
        const results = await Promise.allSettled(ids.map((id) => getCase(id)));
        const byId: Record<string, Case> = {};
        results.forEach((r) => { if (r.status === 'fulfilled') byId[r.value.id] = r.value; });
        setCases(byId);
      })
      .catch(() => setLoadError(true))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, [operator]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const markRead = (n: AppNotification) => {
    if (n.isRead) return;
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
    markNotificationRead(n.id).catch(() => {}); // best effort; a refresh resyncs
  };

  const openCase = (n: AppNotification) => {
    markRead(n);
    const contactAlertId = n.data?.guardianAlertId as string | undefined;
    if (contactAlertId) { router.push(`/guardian/alert/${contactAlertId}` as any); return; }
    const memberId = operator ? n.data?.memberId as string | undefined : undefined;
    if (memberId) { router.push(`/admin/member/${memberId}` as any); return; }
    const id = incidentIdOf(n);
    if (id) router.push(caseHref(user?.role, id) as any);
  };

  const openChat = (n: AppNotification) => {
    markRead(n);
    const id = incidentIdOf(n);
    if (id) router.push(`/chat/${id}` as any);
  };

  const handleMarkAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try { await markAllNotificationsRead(); } catch { load(); }
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace(homeFor(user?.role) as any));

  const sections = useMemo(() => {
    const today = items.filter((n) => isToday(n.createdAt));
    const earlier = items.filter((n) => !isToday(n.createdAt));
    return [
      ...(today.length ? [{ title: 'Today', data: today }] : []),
      ...(earlier.length ? [{ title: 'Earlier', data: earlier }] : []),
    ];
  }, [items]);

  const hasUnread = items.some((n) => !n.isRead);

  const renderItem = ({ item: n }: { item: AppNotification }) => {
    const emergency = EMERGENCY_TYPES.has(n.type);
    const incident = cases[incidentIdOf(n) ?? ''];
    const reporter = operator ? (incident?.member?.name ?? incident?.reporterLabel ?? null) : null;
    const phone = operator ? incident?.member?.mobile ?? null : null;
    // Trusted-contact alerts come from the person who pressed SOS, not from a safety team.
    const contactAlert = !!n.data?.guardianAlertId;
    const name = contactAlert ? 'SOS from someone you protect' : operator ? (reporter ?? n.title) : 'Your safety team';
    const nameIsTitle = operator && !reporter && !contactAlert;
    const hasGps = operator && incident?.gpsLat != null && incident?.gpsLng != null;

    // Bodies look like "SP-2026-XXXX: text"; the case code is already shown under the name.
    const detail = n.body.includes(': ') ? n.body.slice(n.body.indexOf(': ') + 2) : n.body;
    let message: React.ReactNode;
    if (operator && emergency && reporter) {
      message = <>Your member <Text style={styles.strong}>“{reporter}”</Text> sent an <Text style={styles.strong}>SOS</Text>. Contact them as soon as possible.</>;
    } else if (operator && n.type === 'NEW_MESSAGE' && reporter) {
      message = <>Sent you a message: <Text style={styles.strong}>“{detail}”</Text></>;
    } else if (operator && n.type === 'NEW_COMPLAINT' && reporter) {
      message = <>{n.title === 'Case assigned to you' ? 'Their case was assigned to you.' : 'Filed a new report.'}{incident?.code ? ` Case ${incident.code}.` : ''}</>;
    } else if (!operator && n.type === 'NEW_MESSAGE') {
      message = <>Sent you a message: <Text style={styles.strong}>“{detail}”</Text></>;
    } else {
      message = nameIsTitle && n.body ? n.body : <><Text style={styles.strong}>{n.title}</Text>{n.body ? `. ${n.body}` : ''}</>;
    }

    const actions: React.ReactNode[] = [];
    if (operator && incident) {
      if (phone) actions.push(<ActionButton key="call" icon={Phone} label="Call" onPress={() => { markRead(n); Linking.openURL(`tel:${phone}`); }} />);
      actions.push(<ActionButton key="msg" icon={MessageSquareText} label="Message" onPress={() => openChat(n)} />);
      actions.push(hasGps
        ? <ActionButton key="dir" primary icon={Navigation} label="Direction" onPress={() => { markRead(n); Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${incident.gpsLat},${incident.gpsLng}`); }} />
        : <ActionButton key="open" primary icon={FileText} label="Open case" onPress={() => openCase(n)} />);
    } else if (!operator && incidentIdOf(n)) {
      const reply = REPLY_TYPES.has(n.type);
      actions.push(<ActionButton key="open" primary icon={reply ? MessageSquareText : FileText} label={reply ? 'Reply' : 'View report'} onPress={() => (reply ? openChat(n) : openCase(n))} />);
    }

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${n.title}. ${n.body}`}
        onPress={() => openCase(n)}
        style={({ pressed }) => [styles.item, emergency && !n.isRead && styles.itemUrgent, pressed && { opacity: 0.8 }]}
      >
        <View style={styles.topRow}>
          <View style={[styles.avatar, emergency && { backgroundColor: colors.errorTint }]}>
            {operator && reporter
              ? <Text style={[styles.avatarText, emergency && { color: colors.error }]}>{initials(reporter)}</Text>
              : emergency ? <Siren size={22} color={colors.error} />
                : !operator || REPLY_TYPES.has(n.type) ? <UserRound size={24} color={colors.primaryInk} /> : <Mascot size={38} still />}
          </View>
          <View style={styles.who}>
            <Text style={styles.name} numberOfLines={2}>{name}</Text>
            {phone ? (
              <View style={styles.phoneRow}><Phone size={13} color={colors.subink} /><Text style={styles.phone}>{phone}</Text></View>
            ) : incident?.code ? <Text style={styles.phone}>{incident.code}</Text> : null}
          </View>
          <View style={styles.when}>
            <Text style={styles.date}>{dateLabel(n.createdAt)}</Text>
            {!n.isRead && <View accessibilityLabel="Unread" style={[styles.unreadDot, emergency && { backgroundColor: colors.error }]} />}
          </View>
        </View>
        <Text style={styles.message}>{message}</Text>
        {actions.length > 0 && <View style={styles.actions}>{actions}</View>}
      </Pressable>
    );
  };

  return (
    <LinearGradient colors={gradients.appBackground} style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={goBack} hitSlop={10} style={styles.back}>
          <ArrowLeft size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">Notifications</Text>
        {!hasUnread ? <View style={styles.balance} /> : (
          <Pressable accessibilityRole="button" onPress={handleMarkAllRead} hitSlop={10} style={styles.markAllButton}>
            <Text style={styles.markAll}>Mark all read</Text>
          </Pressable>
        )}
      </View>
      <SectionList
        sections={loading ? [] : sections}
        keyExtractor={(n) => n.id}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        ListEmptyComponent={
          <View style={{ marginTop: spacing.lg }}>
            {loading ? <LoadingCards /> : loadError
              ? <EmptyState title="Notifications could not load" message="Check your connection and try again." onRetry={() => load(true)} />
              : <EmptyState title="All quiet" message={operator ? 'SOS alerts and new cases will show up here.' : 'Updates on your reports will show up here.'} />}
          </View>
        }
        renderItem={renderItem}
      />
    </LinearGradient>
  );
}

function ActionButton({ icon: Icon, label, onPress, primary = false }: { icon: React.ComponentType<{ size?: number; color?: string }>; label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.action, primary ? styles.actionPrimary : styles.actionOutline, pressed && { opacity: 0.8 }]}
    >
      <Icon size={16} color={primary ? '#FFFFFF' : colors.ink} />
      <Text style={[styles.actionText, { color: primary ? '#FFFFFF' : colors.ink }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.sm, gap: spacing.sm },
  back: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, alignItems: 'center', justifyContent: 'center' },
  title: { ...typography.h2, flex: 1, textAlign: 'center', color: colors.ink },
  markAllButton: { minHeight: 48, justifyContent: 'center', alignItems: 'flex-end' },
  balance: { width: 48 },
  markAll: { ...typography.label, color: colors.primaryInk },
  list: { paddingHorizontal: spacing.xl, flexGrow: 1 },
  sectionTitle: { ...typography.h2, fontSize: 19, color: colors.ink, paddingTop: spacing.lg, paddingBottom: spacing.md },
  item: { ...glassSurface, borderRadius: radius.card, padding: spacing.lg, gap: spacing.md, marginBottom: spacing.md },
  itemUrgent: { borderColor: colors.error },
  unreadDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.bold, fontSize: 16, color: colors.primaryInk },
  who: { flex: 1, minWidth: 0, gap: 1 },
  name: { ...typography.h3, fontSize: 16, color: colors.ink },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  phone: { ...typography.caption, color: colors.subink },
  when: { alignSelf: 'flex-start', alignItems: 'flex-end', gap: 6 },
  date: { ...typography.caption, fontSize: 13, color: colors.mutedink },
  message: { ...typography.body, fontSize: 15, lineHeight: 22, color: colors.subink },
  strong: { fontFamily: fonts.semibold, color: colors.ink },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { minHeight: 46, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, flexGrow: 1, flexShrink: 1 },
  actionOutline: { borderWidth: 1.5, borderColor: colors.mutedink },
  actionPrimary: { backgroundColor: colors.action },
  actionText: { fontFamily: fonts.semibold, fontSize: 14 },
});
