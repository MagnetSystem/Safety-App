import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl, Pressable, Linking, KeyboardAvoidingView, Platform, TextInput } from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Phone, MapPin, Paperclip, Send, Siren, UserCheck } from 'lucide-react-native';
import { Screen } from '../../../src/components/PhoneFrame';
import { Glass, ScreenHeader, StatusPill, LoadingCards, EmptyState, GlassInput } from '../../../src/components/ui-kit';
import { Button, Chips, InfoRow, PriorityPill, SectionTitle, adminStyles, reporterName, timeAgo } from '../../../src/components/admin-kit';
import { colors, radius, spacing, typography } from '../../../src/constants/theme';
import { useAuth } from '../../../src/store/AuthContext';
import { canManage } from '../../../src/lib/roles';
import { assignCase, errorMessage, getCase, getTeam, updateCaseStatus, type Case, type TeamMember } from '../../../src/services/adminService';
import { getMessages, postMessage, isReporterMessage, type ComplaintMessage } from '../../../src/services/incidentsService';
import { getEvidence } from '../../../src/services/evidenceService';
import { categoryLabel, statusLabel, WORKFLOW_STATUSES, type ComplaintStatus, type EvidenceItem } from '../../../src/types';

const STATUS_OPTIONS = WORKFLOW_STATUSES.map(s => ({ label: statusLabel(s), value: s }));

export default function CaseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const manager = canManage(user?.role);
  const [item, setItem] = useState<Case | null>(null);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [messages, setMessages] = useState<ComplaintMessage[]>([]);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const [nextStatus, setNextStatus] = useState<ComplaintStatus | null>(null);
  const [note, setNote] = useState('');
  const [resolution, setResolution] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [showAssign, setShowAssign] = useState(false);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (!id) return;
    if (refresh) setRefreshing(true);
    const [c, e, m] = await Promise.allSettled([getCase(id), getEvidence(id), getMessages(id)]);
    if (c.status === 'fulfilled') { setItem(c.value); setLoadError(false); } else setLoadError(true);
    if (e.status === 'fulfilled') setEvidence(e.value);
    if (m.status === 'fulfilled') setMessages(m.value);
    setLoading(false);
    setRefreshing(false);
  }, [id]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  useEffect(() => {
    if (!manager) return;
    getTeam({ pageSize: 100 }).then(d => setTeam(d.items.filter(t => t.user.isActive))).catch(() => {});
  }, [manager]);

  const saveStatus = async () => {
    if (!item || !nextStatus) return;
    if (nextStatus === 'RESOLVED' && !resolution.trim() && !item.resolutionReport) {
      setStatusError('Add a short resolution summary so the reporter knows what was done.');
      return;
    }
    setSavingStatus(true); setStatusError(null);
    try {
      await updateCaseStatus(item.id, nextStatus, note.trim() || undefined, resolution.trim() || undefined);
      setNextStatus(null); setNote(''); setResolution('');
      await load();
    } catch (err) {
      setStatusError(errorMessage(err, 'Could not update the status.'));
    } finally { setSavingStatus(false); }
  };

  const assign = async (member: TeamMember) => {
    if (!item) return;
    setAssigning(member.user.id); setAssignError(null);
    try {
      await assignCase(item.id, member.user.id);
      setShowAssign(false);
      await load();
    } catch (err) {
      setAssignError(errorMessage(err, 'Could not assign this case.'));
    } finally { setAssigning(null); }
  };

  const send = async () => {
    if (!item || !draft.trim()) return;
    setSending(true); setSendError(null);
    try {
      const msg = await postMessage(item.id, draft.trim());
      setMessages(prev => [...prev, msg]);
      setDraft('');
    } catch (err) {
      setSendError(errorMessage(err, 'Message not sent. Try again.'));
    } finally { setSending(false); }
  };

  if (loading) return <Screen padded><ScreenHeader title="Case" back="/(admin)/cases" /><LoadingCards /></Screen>;
  if (loadError || !item) return (
    <Screen padded>
      <ScreenHeader title="Case" back="/(admin)/cases" />
      <EmptyState title="This case could not load" message="It may have been reassigned, or you may be offline." onRetry={() => void load(true)} />
    </Screen>
  );

  const emergency = item.type === 'EMERGENCY';
  const mapsUrl = item.gpsLat != null && item.gpsLng != null ? `https://www.google.com/maps/search/?api=1&query=${item.gpsLat},${item.gpsLng}` : null;
  const assignee = item.assignedTo ? (team.find(t => t.user.id === item.assignedTo?.id)?.name ?? item.assignedTo.email) : null;
  const phone = !item.isAnonymous ? item.member?.mobile : null;

  return (
    <Screen padded>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={adminStyles.scroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}>
          <ScreenHeader title={emergency ? 'Emergency SOS' : categoryLabel(item.category)} subtitle={`${item.code} · ${timeAgo(item.createdAt)}`} back="/(admin)/cases" />

          <View style={styles.pills}>
            {emergency && <View style={styles.sosTag}><Siren size={14} color="#FFFFFF" /><Text style={styles.sosTagText}>SOS</Text></View>}
            <StatusPill status={item.status} />
            <PriorityPill priority={item.priority} />
          </View>

          <Glass style={{ gap: spacing.sm }}>
            <Text style={adminStyles.cardTitle}>Reporter</Text>
            <Text style={styles.reporter}>{reporterName(item)}</Text>
            {item.member?.memberNumber && !item.isAnonymous && <Text style={adminStyles.caption}>ID {item.member.memberNumber}</Text>}
            <View style={styles.actionsRow}>
              {phone && <Button tone="secondary" label="Call" icon={<Phone size={18} color={colors.primaryInk} />} onPress={() => Linking.openURL(`tel:${phone}`)} style={{ flex: 1 }} />}
              {mapsUrl && <Button tone="secondary" label="Open map" icon={<MapPin size={18} color={colors.primaryInk} />} onPress={() => Linking.openURL(mapsUrl)} style={{ flex: 1 }} />}
            </View>
          </Glass>

          <Glass style={{ gap: 2 }}>
            <Text style={[adminStyles.cardTitle, { marginBottom: spacing.sm }]}>What happened</Text>
            <Text style={styles.description}>{item.description || 'No description given.'}</Text>
            <InfoRow label="Where" value={item.location} />
            <InfoRow label="When" value={item.incidentDate ? new Date(item.incidentDate).toLocaleString() : null} />
            <InfoRow label="People involved" value={item.suspectedStudents} />
            <InfoRow label="Witnesses" value={item.witnesses} />
            <InfoRow label="Department" value={item.department?.name} />
            <InfoRow label="Reported" value={new Date(item.createdAt).toLocaleString()} />
          </Glass>

          {evidence.length > 0 && (
            <Glass style={{ gap: spacing.sm }}>
              <Text style={adminStyles.cardTitle}>Evidence ({evidence.length})</Text>
              {evidence.map(e => (
                <Pressable key={e.id} accessibilityRole="link" disabled={!e.downloadUrl} onPress={() => e.downloadUrl && Linking.openURL(e.downloadUrl)} style={styles.evidence}>
                  <Paperclip size={16} color={colors.primaryInk} />
                  <Text style={styles.evidenceName} numberOfLines={1}>{e.fileName}</Text>
                </Pressable>
              ))}
            </Glass>
          )}

          <Glass style={{ gap: spacing.md }}>
            <Text style={adminStyles.cardTitle}>Assigned to</Text>
            <View style={styles.assigneeRow}>
              <UserCheck size={18} color={assignee ? colors.primaryInk : colors.mutedink} />
              <Text style={[styles.assignee, !assignee && { color: colors.subink }]}>{assignee ?? 'Not assigned yet'}</Text>
            </View>
            {manager && <Button tone="ghost" label={showAssign ? 'Cancel' : assignee ? 'Reassign' : 'Assign to someone'} onPress={() => setShowAssign(v => !v)} />}
            {showAssign && (
              <View style={{ gap: spacing.sm }}>
                {team.length === 0 && <Text style={adminStyles.caption}>No active team members yet. Add staff from People.</Text>}
                {team.map(t => (
                  <Pressable key={t.id} accessibilityRole="button" disabled={!!assigning} onPress={() => assign(t)} style={({ pressed }) => [styles.teamRow, item.assignedTo?.id === t.user.id && styles.teamRowActive, pressed && { opacity: 0.75 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.teamName}>{t.name}</Text>
                      <Text style={adminStyles.caption}>{t.orgRole === 'OWNER' ? 'Owner' : t.orgRole === 'ADMIN' ? 'Admin' : 'Staff'} · {t.user.email}</Text>
                    </View>
                    {assigning === t.user.id && <Text style={adminStyles.caption}>Assigning…</Text>}
                  </Pressable>
                ))}
                {assignError && <Text style={adminStyles.error}>{assignError}</Text>}
              </View>
            )}
          </Glass>

          <Glass style={{ gap: spacing.md }}>
            <Text style={adminStyles.cardTitle}>Update status</Text>
            <Chips wrap options={STATUS_OPTIONS.filter(o => o.value !== item.status)} value={(nextStatus ?? '') as ComplaintStatus} onChange={v => { setNextStatus(v); setStatusError(null); }} />
            {nextStatus && (
              <>
                <GlassInput label="Note for the timeline (optional)" placeholder="What changed?" value={note} onChangeText={setNote} multiline />
                {nextStatus === 'RESOLVED' && (
                  <GlassInput label="Resolution summary" placeholder="What was done to resolve this" value={resolution} onChangeText={setResolution} multiline />
                )}
                {statusError && <Text style={adminStyles.error}>{statusError}</Text>}
                <Button label={`Mark as ${statusLabel(nextStatus)}`} onPress={saveStatus} loading={savingStatus} />
              </>
            )}
            {item.resolutionReport && <InfoRow label="Resolution" value={item.resolutionReport} />}
          </Glass>

          <SectionTitle title="Messages with reporter" />
          <Glass style={{ gap: spacing.md }}>
            {messages.length === 0 && <Text style={adminStyles.caption}>No messages yet. Ask a question or share an update. The reporter sees it in their app.</Text>}
            {messages.map(m => {
              const mine = !isReporterMessage(m.authorRole);
              return (
                <View key={m.id} style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  <Text style={[styles.bubbleText, mine && { color: '#FFFFFF' }]}>{m.body}</Text>
                  <Text style={[styles.bubbleMeta, mine && { color: 'rgba(255,255,255,0.8)' }]}>{mine ? 'Team' : 'Reporter'} · {timeAgo(m.createdAt)}</Text>
                </View>
              );
            })}
            <View style={styles.composer}>
              <TextInput value={draft} onChangeText={setDraft} placeholder="Write a message" placeholderTextColor={colors.mutedink} multiline style={styles.composerInput} accessibilityLabel="Message to reporter" />
              <Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!draft.trim() || sending} onPress={send} style={[styles.send, (!draft.trim() || sending) && { opacity: 0.5 }]}>
                <Send size={18} color="#FFFFFF" />
              </Pressable>
            </View>
            {sendError && <Text style={adminStyles.error}>{sendError}</Text>}
          </Glass>

          {!!item.timeline?.length && (
            <>
              <SectionTitle title="Timeline" />
              <Glass style={{ gap: spacing.md }}>
                {[...item.timeline].reverse().map(t => (
                  <View key={t.id} style={styles.timelineRow}>
                    <View style={styles.dot} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.teamName}>{statusLabel(t.status)}</Text>
                      {t.note && <Text style={adminStyles.caption}>{t.note}</Text>}
                      <Text style={adminStyles.caption}>{new Date(t.createdAt).toLocaleString()}</Text>
                    </View>
                  </View>
                ))}
              </Glass>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pills: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: -spacing.md },
  sosTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.error, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  sosTagText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: '#FFFFFF', letterSpacing: 0.6 },
  reporter: { ...typography.h2, fontSize: 19, color: colors.ink },
  actionsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  description: { ...typography.body, color: colors.ink, marginBottom: spacing.sm },
  evidence: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.primaryTint },
  evidenceName: { ...typography.label, color: colors.primaryInk, flex: 1 },
  assigneeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  assignee: { ...typography.body, color: colors.ink },
  teamRow: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, minHeight: 56 },
  teamRowActive: { borderColor: colors.primary, backgroundColor: colors.primaryTint },
  teamName: { ...typography.label, color: colors.ink },
  bubble: { maxWidth: '85%', borderRadius: radius.lg, padding: spacing.md, gap: 4 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  bubbleTheirs: { alignSelf: 'flex-start', backgroundColor: colors.neutralTint },
  bubbleText: { ...typography.body, fontSize: 15, color: colors.ink },
  bubbleMeta: { ...typography.caption, fontSize: 11, color: colors.subink },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  composerInput: { flex: 1, minHeight: 48, maxHeight: 120, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.md, ...typography.body, fontSize: 15, color: colors.ink, backgroundColor: colors.surface },
  send: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  timelineRow: { flexDirection: 'row', gap: spacing.md },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary, marginTop: 6 },
});
