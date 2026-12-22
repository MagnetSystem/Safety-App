import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { MessageSquareText, ChevronRight } from 'lucide-react-native';
import { colors, radius, spacing, typography, fonts } from '../constants/theme';
import { isReporterMessage, type ComplaintMessage } from '../services/incidentsService';

/**
 * The conversation lives on its own full-screen page; case and report pages show this
 * summary (latest message and count) with one big button into the chat.
 */
export function ChatPreview({ incidentId, messages, viewer, title, emptyText }: {
  incidentId: string;
  messages: ComplaintMessage[];
  viewer: 'team' | 'reporter';
  title?: string;
  emptyText: string;
}) {
  const router = useRouter();
  const last = messages[messages.length - 1];
  const lastFromMe = last ? (viewer === 'team' ? !isReporterMessage(last.authorRole) : isReporterMessage(last.authorRole)) : false;
  const lastAuthor = !last ? '' : lastFromMe ? 'You' : viewer === 'team' ? 'Reporter' : 'Safety team';

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}><MessageSquareText size={22} color={colors.primaryInk} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title ?? 'Conversation'}</Text>
          <Text style={styles.count}>{messages.length === 0 ? 'No messages yet' : `${messages.length} message${messages.length === 1 ? '' : 's'}`}</Text>
        </View>
      </View>

      {last ? (
        <View style={styles.last}>
          <Text style={styles.lastAuthor}>{lastAuthor}</Text>
          <Text style={styles.lastBody} numberOfLines={3}>{last.body}</Text>
          <Text style={styles.lastTime}>{new Date(last.createdAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
        </View>
      ) : (
        <Text style={styles.empty}>{emptyText}</Text>
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/chat/${incidentId}` as any)}
        style={({ pressed }) => [styles.open, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.openText}>{messages.length ? 'Open chat' : 'Start a conversation'}</Text>
        <ChevronRight size={20} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  title: { ...typography.h3, color: colors.ink },
  count: { ...typography.caption, color: colors.subink },
  last: { backgroundColor: colors.background, borderRadius: radius.md, padding: spacing.md, gap: 4 },
  lastAuthor: { ...typography.caption, fontFamily: fonts.medium, color: colors.primaryInk },
  lastBody: { ...typography.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  lastTime: { ...typography.caption, fontSize: 12, color: colors.mutedink },
  empty: { ...typography.body, fontSize: 15, color: colors.subink },
  open: { minHeight: 56, borderRadius: radius.pill, backgroundColor: colors.action, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  openText: { ...typography.label, fontSize: 16, color: '#FFFFFF' },
});
