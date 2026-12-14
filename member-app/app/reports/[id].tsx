import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, RefreshControl, Linking, Pressable, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import { MapPin, FileCheck2, Paperclip, HandHeart } from 'lucide-react-native';
import { ChatPreview } from '../../src/components/ChatPreview';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass, ScreenHeader, StatusPill, EmptyState, LoadingCards } from '../../src/components/ui-kit';
import {
  getReportById, getMessages, type ComplaintMessage,
} from '../../src/services/incidentsService';
import { getEvidence } from '../../src/services/evidenceService';
import { categoryLabel, statusLabel, type EvidenceItem, type Report } from '../../src/types';
import { colors, radius, spacing, typography } from '../../src/constants/theme';

export default function ReportDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [report, setReport] = useState<Report | null>(null);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [messages, setMessages] = useState<ComplaintMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((isRefresh = false) => {
    if (!id) return;
    if (isRefresh) setRefreshing(true);
    Promise.all([
      getReportById(id),
      getEvidence(id).catch(() => [] as EvidenceItem[]),
      getMessages(id).catch(() => [] as ComplaintMessage[]),
    ])
      .then(([data, ev, msgs]) => {
        setReport(data);
        setEvidence(ev);
        setMessages(msgs);
        setError(null);
      })
      .catch(() => setError('Could not load this report.'))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, [id]);


  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (loading) {
    return (
      <Screen padded>
        <LoadingCards />
      </Screen>
    );
  }

  if (!report) {
    return (
      <Screen padded>
        <ScreenHeader title="Report" back="/(tabs)/reports" />
        <EmptyState title="Report unavailable" message={error ?? 'Report not found.'} onRetry={() => load()} />
      </Screen>
    );
  }

  const timeline = [...(report.timeline ?? [])].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  return (
    <Screen padded>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
      >
        <ScreenHeader
          title={report.type === 'EMERGENCY' ? 'Emergency SOS' : categoryLabel(report.category)}
          subtitle={`${report.code} · ${new Date(report.createdAt).toLocaleDateString()}`}
          back="/(tabs)/reports"
        />

        {error && <EmptyState title="Something needs another try" message={error} onRetry={() => load(true)} />}
        <View style={styles.badgesRow}>
          <StatusPill status={report.status} />
          <View style={[styles.typeBadge, { backgroundColor: report.type === 'ANONYMOUS' ? colors.primaryTint : colors.primaryTint }]}>
            <Text style={[styles.typeText, { color: report.type === 'ANONYMOUS' ? colors.primary : colors.primaryInk }]}>
              {report.type === 'ANONYMOUS' ? 'Anonymous' : report.type === 'EMERGENCY' ? 'Emergency' : 'Normal'}
            </Text>
          </View>
        </View>

        {report.type === 'EMERGENCY' && (
          <Glass style={styles.card}>
            <Text style={styles.label}>Response</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <HandHeart size={18} color={report.acknowledgedByName ? colors.success : colors.mutedink} />
              <Text style={[styles.bodyText, { flex: 1 }]}>
                {report.acknowledgedByName
                  ? `${report.acknowledgedByName} responded at ${new Date(report.acknowledgedAt!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                  : report.reporterSafeAt ? 'You marked yourself safe before anyone responded.'
                    : 'Nobody has marked that they are responding yet.'}
              </Text>
            </View>
          </Glass>
        )}

        <Glass style={styles.card}>
          <Text style={styles.label}>What happened</Text>
          <Text style={styles.bodyText}>{report.description}</Text>
        </Glass>

        {report.location && (
          <Glass style={styles.card}>
            <Text style={styles.label}>Location</Text>
            <View style={styles.locationRow}>
              <MapPin size={16} color={colors.primary} style={styles.locationIcon} />
              <Text style={styles.bodyText}>{report.location}</Text>
            </View>
          </Glass>
        )}

        {report.resolutionReport && (
          <Glass style={[styles.card, styles.resolutionCard]}>
            <View style={styles.resolutionHeader}>
              <FileCheck2 size={16} color={colors.success} />
              <Text style={styles.resolutionLabel}>How it was resolved</Text>
            </View>
            <Text style={styles.bodyText}>{report.resolutionReport}</Text>
          </Glass>
        )}

        {evidence.length > 0 && (
          <Glass style={styles.card}>
            <Text style={styles.label}>Evidence you attached</Text>
            <View style={styles.evidenceList}>
              {evidence.map((e) => (
                <Pressable
                  key={e.id}
                  style={styles.evidenceRow}
                  onPress={() => e.downloadUrl && Linking.openURL(e.downloadUrl)}
                >
                  <Paperclip size={15} color={colors.primary} />
                  <Text style={styles.evidenceName} numberOfLines={1}>{e.fileName}</Text>
                </Pressable>
              ))}
            </View>
          </Glass>
        )}

        {report.status === 'MORE_INFO_REQUESTED' && (
          <Text style={styles.needsInfo}>Your safety team needs more information. Open the chat to reply.</Text>
        )}
        <View style={{ marginBottom: spacing.lg }}>
          <ChatPreview
            incidentId={report.id}
            messages={messages}
            viewer="reporter"
            title="Chat with your safety team"
            emptyText="No messages yet. You can add anything you remember or want your safety team to know."
          />
        </View>

        <Glass style={styles.progressCard}>
          <Text style={styles.progressTitle}>Progress</Text>
          <View style={styles.timeline}>
            {timeline.length === 0 && <Text style={styles.bodyText}>No progress updates yet. Current status: {statusLabel(report.status)}.</Text>}
            {timeline.map((entry, i) => {
              const step = entry.status;
              const done = true;
              const isLast = i === timeline.length - 1;
              return (
                <View key={entry.id} style={styles.timelineRow}>
                  <View style={styles.timelineDotCol}>
                    <View style={[styles.dot, done ? styles.dotDone : styles.dotUpcoming]} />
                    {!isLast && <View style={[styles.line, done ? styles.lineDone : styles.lineUpcoming]} />}
                  </View>
                  <View style={styles.timelineContent}>
                    <Text style={[styles.stepText, done ? styles.stepTextDone : styles.stepTextUpcoming]}>
                      {statusLabel(step)}
                    </Text>
                    {entry && (
                      <Text style={styles.stepDate}>
                        {new Date(entry.createdAt).toLocaleString()}
                        {entry.note ? ` · ${entry.note}` : ''}
                      </Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </Glass>
      </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  needsInfo: {
    ...typography.body,
    fontSize: 15,
    color: colors.warning,
    backgroundColor: colors.warningTint,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  scrollContent: {
    paddingBottom: spacing.xxl,
  },
  loading: {
    marginTop: spacing.xxl,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  typeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  typeText: {
    ...typography.caption,
    fontSize: 13,
    fontFamily: 'Inter_500Medium',
  },
  card: {
    marginBottom: spacing.md,
    padding: spacing.lg,
  },
  resolutionCard: {
    borderColor: colors.success,
    backgroundColor: colors.successTint,
  },
  resolutionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  resolutionLabel: {
    ...typography.caption,
    fontFamily: 'Inter_500Medium',
    color: colors.success,
  },
  evidenceList: {
    gap: spacing.sm,
  },
  evidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  evidenceName: {
    ...typography.body,
    fontSize: 15,
    color: colors.primary,
    flex: 1,
  },
  label: {
    ...typography.caption,
    color: colors.mutedink,
    marginBottom: spacing.sm,
  },
  bodyText: {
    ...typography.body,
    fontSize: 16,
    color: colors.ink,
    lineHeight: 22,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  locationIcon: {
    marginTop: 2,
  },
  progressCard: {
    padding: spacing.lg,
  },
  progressTitle: {
    ...typography.h3,
    color: colors.ink,
    marginBottom: spacing.lg,
  },
  timeline: {
    paddingLeft: 4,
  },
  timelineRow: {
    flexDirection: 'row',
  },
  timelineDotCol: {
    alignItems: 'center',
    marginRight: spacing.md,
  },
  dot: {
    width: 11,
    height: 11,
    borderRadius: 6,
    marginTop: 4,
    zIndex: 10,
  },
  dotDone: {
    backgroundColor: colors.primary,
  },
  dotUpcoming: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(107, 107, 102, 0.25)',
  },
  line: {
    width: 1,
    flex: 1,
    minHeight: 24,
  },
  lineDone: {
    backgroundColor: colors.primary,
  },
  lineUpcoming: {
    backgroundColor: colors.neutralTint,
  },
  timelineContent: {
    flex: 1,
    paddingBottom: 20,
  },
  stepText: {
    ...typography.body,
    fontSize: 16,
  },
  stepTextDone: {
    fontFamily: 'Inter_500Medium',
    color: colors.ink,
  },
  stepTextUpcoming: {
    color: colors.mutedink,
  },
  stepDate: {
    ...typography.caption,
    color: colors.mutedink,
    marginTop: 2,
  },
});
