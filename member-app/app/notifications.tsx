import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, Pressable, SectionList, RefreshControl, ActivityIndicator, Linking } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Phone, MessageSquareText, Navigation, ShieldCheck, Siren, FileText, HandHeart } from 'lucide-react-native';
import { useAuth } from '../src/store/AuthContext';
import { caseHref, homeFor, isOperator } from '../src/lib/roles';
import { getCase, type Case } from '../src/services/adminService';
import { colors, typography } from '../src/constants/theme';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type AppNotification,
} from '../src/services/notificationsService';

// Palette for this screen, taken from the reference design.
// The app palette: teal for normal, red only for SOS.
const GREEN = colors.primary;
const GREEN_INK = colors.primaryInk;
const GREEN_TINT = colors.primaryTint;
const INK = colors.ink;
const SUB = colors.subink;
const MUTED = '#8A90A6';
const LINE = '#E8ECF0';
const RED = colors.error;
const RED_TINT = colors.errorTint;

const EMERGENCY_TYPES = new Set(['NEW_EMERGENCY_REPORT', 'GUARDIAN_EMERGENCY', 'SOS_ESCALATED']);
const SAFE_TYPES = new Set(['SOS_REPORTER_SAFE', 'SOS_ACKNOWLEDGED']);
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

/** Today: the time (it matters for alerts). Yesterday: "Yesterday". Older: the date. */
function dateLabel(iso: string) {
  const d = new Date(iso);
  if (isToday(iso)) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

export default function NotificationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const operator = isOperator(user?.role);
  const [items, setItems] = useState<AppNotification[]>([]);
  const [cases, setCases] = useState<Record<string, Case>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback((isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    getNotifications({ pageSize: 50 })
      .then(async (data) => {
        setItems(data.items);
        // Team members see who is behind each alert: look up the reporter of each case once.
        if (!operator) return;
        const ids = [...new Set(data.items.map(incidentIdOf).filter((id): id is string => !!id))];
        const results = await Promise.allSettled(ids.map((id) => getCase(id)));
        const byId: Record<string, Case> = {};
        results.forEach((r) => { if (r.status === 'fulfilled') byId[r.value.id] = r.value; });
        setCases(byId);
      })
      .catch(() => {})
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
    // Unread SOS alerts stay pinned above everything else until they are opened.
    const urgent = items.filter((n) => !n.isRead && EMERGENCY_TYPES.has(n.type));
    const rest = items.filter((n) => !urgent.includes(n));
    const today = rest.filter((n) => isToday(n.createdAt));
    const earlier = rest.filter((n) => !isToday(n.createdAt));
    return [
      ...(urgent.length ? [{ title: 'SOS alerts', data: urgent }] : []),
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
    // Head each item by who it is about: the person who pressed SOS, the responder, the safety team.
    const personal = contactAlert || n.type === 'SOS_ACKNOWLEDGED';
    const name = personal ? n.title : operator ? (reporter ?? n.title) : 'Your safety team';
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
    } else if (personal) {
      message = <>{n.body}</>;
    } else if (!operator && n.type === 'NEW_MESSAGE') {
      message = <>Sent you a message: <Text style={styles.strong}>“{detail}”</Text></>;
    } else {
      message = <><Text style={styles.strong}>{n.title}</Text>{n.body ? `. ${n.body}` : ''}</>;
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
        style={({ pressed }) => [styles.item, pressed && { backgroundColor: '#F7F8F9' }]}
      >
        {!n.isRead && <View style={[styles.unreadBar, { backgroundColor: emergency ? RED : GREEN }]} />}
        <View style={styles.topRow}>
          <View style={[styles.avatar, emergency && { backgroundColor: RED_TINT }]}>
            {operator && reporter
              ? <Text style={[styles.avatarText, emergency && { color: RED }]}>{initials(reporter)}</Text>
              : emergency ? <Siren size={22} color={RED} />
                : SAFE_TYPES.has(n.type) ? <HandHeart size={22} color={colors.responding} /> : <ShieldCheck size={22} color={GREEN_INK} />}
          </View>
          <View style={styles.who}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            {phone ? (
              <View style={styles.phoneRow}><Phone size={13} color={SUB} /><Text style={styles.phone}>{phone}</Text></View>
            ) : incident?.code ? <Text style={styles.phone}>{incident.code}</Text> : null}
          </View>
          <Text style={styles.date}>{dateLabel(n.createdAt)}</Text>
        </View>
        <Text style={styles.message}>{message}</Text>
        {actions.length > 0 && <View style={styles.actions}>{actions}</View>}
      </Pressable>
    );
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={goBack} hitSlop={10} style={styles.back}>
          <ChevronLeft size={24} color={INK} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">Notifications</Text>
        {hasUnread && (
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
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={GREEN} />}
        renderSectionHeader={({ section }) => <Text style={styles.sectionTitle}>{section.title}</Text>}
        ListEmptyComponent={
          loading ? <ActivityIndicator color={GREEN} style={{ marginTop: 40 }} /> : (
            <Text style={styles.empty}>
              {operator ? 'No notifications yet. SOS alerts and new cases will show up here.' : 'Nothing yet. Updates on your reports will show up here.'}
            </Text>
          )
        }
        renderItem={renderItem}
      />
    </View>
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
      <Icon size={16} color={primary ? '#FFFFFF' : GREEN_INK} />
      <Text style={[styles.actionText, { color: primary ? '#FFFFFF' : GREEN_INK }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 4 },
  back: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, ...typography.h2, fontSize: 22, color: INK },
  markAllButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  markAll: { fontFamily: 'Inter_500Medium', fontSize: 14, color: GREEN_INK },
  sectionTitle: { fontFamily: 'Inter_500Medium', fontSize: 13, color: SUB, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6, backgroundColor: '#FFFFFF' },
  empty: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: SUB, paddingHorizontal: 20, paddingTop: 24 },
  item: { paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: LINE, gap: 10, backgroundColor: '#FFFFFF' },
  unreadBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: GREEN_TINT, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: GREEN_INK },
  who: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: INK },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  phone: { fontFamily: 'Inter_400Regular', fontSize: 13, color: SUB },
  date: { fontFamily: 'Inter_400Regular', fontSize: 12, color: MUTED, alignSelf: 'flex-start' },
  message: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, color: SUB },
  strong: { fontFamily: 'Inter_600SemiBold', color: INK },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  action: { minHeight: 42, borderRadius: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14 },
  actionOutline: { flex: 1, borderWidth: 1, borderColor: '#DCE5DF', backgroundColor: '#FFFFFF' },
  actionPrimary: { flex: 1.6, backgroundColor: GREEN },
  actionText: { fontFamily: 'Inter_500Medium', fontSize: 14 },
});
