import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, Pressable, ScrollView, TextInput, KeyboardAvoidingView, Platform, ActivityIndicator, Linking,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Flag, Phone, Send } from 'lucide-react-native';
import { Mascot } from '../../src/components/Mascot';
import { colors, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { confirmAsync } from '../../src/utils/confirm';
import { emailSupport } from '../../src/lib/support';
import { caseHref, isOperator } from '../../src/lib/roles';
import { getCase } from '../../src/services/adminService';
import { getMessages, getReportById, postMessage, isReporterMessage, type ComplaintMessage } from '../../src/services/incidentsService';

const POLL_MS = 8000;
const MAX_LENGTH = 2000;

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (same(d, today)) return 'Today';
  if (same(d, yesterday)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
}

/** Full-screen conversation for one case: the team talks with the reporter, the reporter with the safety team. */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const operator = isOperator(user?.role);
  const scroll = useRef<ScrollView>(null);

  const [messages, setMessages] = useState<ComplaintMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [peer, setPeer] = useState<{ name: string; phone: string | null; code: string | null }>({
    name: operator ? 'Reporter' : 'Your safety team', phone: null, code: null,
  });

  // Who is on the other side of this chat.
  useEffect(() => {
    if (!id) return;
    if (operator) {
      getCase(id).then((c) => setPeer({
        name: c.member?.name ?? c.reporterLabel ?? 'Reporter',
        phone: c.member?.mobile ?? null,
        code: c.code,
      })).catch(() => {});
    } else {
      getReportById(id).then((r) => setPeer((p) => ({ ...p, code: r.code }))).catch(() => {});
    }
  }, [id, operator]);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const list = await getMessages(id);
      setMessages(list);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  // Load on open and keep checking for replies while the chat is on screen.
  useFocusEffect(useCallback(() => {
    void load();
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]));

  const send = async () => {
    const body = draft.trim();
    if (!body || !id || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const msg = await postMessage(id, body);
      setMessages((prev) => [...prev, msg]);
      setDraft('');
    } catch (err: any) {
      setSendError(err?.response?.data?.message ?? 'Message not sent. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  /** Goes to Sayaa, not to the people in this chat, in case they are the problem. */
  const report = async () => {
    const ok = await confirmAsync({
      title: 'Report this conversation?',
      message: `Use this for abusive or harmful messages. It goes to Sayaa support, not to ${operator ? 'the reporter' : 'your safety team'}.`,
      confirmLabel: 'Report',
    });
    if (ok) await emailSupport(`Report a conversation${peer.code ? ` (case ${peer.code})` : ''}`, 'Tell us what is wrong with these messages:\n\n');
  };

  const isMine = (m: ComplaintMessage) => (operator ? !isReporterMessage(m.authorRole) : isReporterMessage(m.authorRole));
  const canSend = draft.trim().length > 0 && !sending;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Header: who you are talking to */}
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" hitSlop={10} style={styles.iconButton}
          onPress={() => (router.canGoBack() ? router.back() : router.replace(caseHref(user?.role, id ?? '') as any))}>
          <ArrowLeft size={22} color={colors.ink} />
        </Pressable>
        <View style={styles.peerAvatar}>
          {operator ? <Text style={styles.peerInitials}>{initials(peer.name)}</Text> : <Mascot size={38} still />}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Open case details" style={{ flex: 1, minWidth: 0 }}
          onPress={() => id && router.push(caseHref(user?.role, id) as any)}>
          <Text style={styles.peerName} numberOfLines={1}>{peer.name}</Text>
          <Text style={styles.peerSub} numberOfLines={1}>{peer.code ? `Case ${peer.code}` : operator ? 'Reporter' : 'Safety team'}</Text>
        </Pressable>
        {operator && peer.phone && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Call ${peer.name}`} style={styles.callButton}
            onPress={() => Linking.openURL(`tel:${peer.phone}`)}>
            <Phone size={20} color={colors.primaryInk} />
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Report this conversation" hitSlop={6} style={styles.iconButton} onPress={() => { void report(); }}>
          <Flag size={20} color={colors.mutedink} />
        </Pressable>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
        <ScrollView
          ref={scroll}
          style={styles.thread}
          contentContainerStyle={styles.threadContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        >
          {loading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
          ) : loadError && messages.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>Messages did not load</Text>
              <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable>
            </View>
          ) : messages.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Mascot size={130} />
              <Text style={styles.emptyTitle}>No messages yet</Text>
              <Text style={styles.emptyBody}>
                {operator
                  ? 'Ask a question or share an update. The reporter sees it in their app.'
                  : 'Add anything you remember, or ask your safety team a question.'}
              </Text>
            </View>
          ) : (
            messages.map((m, i) => {
              const mine = isMine(m);
              const newDay = i === 0 || dayLabel(messages[i - 1].createdAt) !== dayLabel(m.createdAt);
              return (
                <React.Fragment key={m.id}>
                  {newDay && <Text style={styles.day}>{dayLabel(m.createdAt)}</Text>}
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                    {!mine && <Text style={styles.author}>{operator ? peer.name : 'Safety team'}</Text>}
                    <Text style={[styles.body, mine && { color: '#FFFFFF' }]}>{m.body}</Text>
                    <Text style={[styles.time, mine && { color: 'rgba(255,255,255,0.8)' }]}>{timeLabel(m.createdAt)}</Text>
                  </View>
                </React.Fragment>
              );
            })
          )}
        </ScrollView>

        {/* Composer pinned to the bottom */}
        <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          {sendError && <Text style={styles.sendError}>{sendError}</Text>}
          <View style={styles.composerRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={operator ? 'Write to the reporter…' : 'Write to your safety team…'}
              placeholderTextColor={colors.mutedink}
              multiline
              maxLength={MAX_LENGTH}
              textAlignVertical="top"
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              accessibilityLabel={operator ? 'Message to reporter' : 'Message to your safety team'}
              style={[styles.input, focused && styles.inputFocused, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
            />
            <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: !canSend }}
              disabled={!canSend} onPress={send} style={[styles.send, !canSend && { opacity: 0.45 }]}>
              {sending ? <ActivityIndicator color="#FFFFFF" /> : <Send size={22} color="#FFFFFF" />}
            </Pressable>
          </View>
          <Text style={styles.hint}>{operator ? 'Visible to the reporter' : 'Only your safety team sees this'}</Text>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.sm,
    backgroundColor: colors.surface, borderBottomWidth: 1.5, borderBottomColor: colors.edge,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  peerAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  peerInitials: { ...typography.h3, color: colors.primaryInk },
  peerName: { ...typography.h3, color: colors.ink },
  peerSub: { ...typography.caption, color: colors.subink },
  callButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center', marginRight: spacing.xs },
  thread: { flex: 1 },
  threadContent: { padding: spacing.lg, gap: spacing.sm, flexGrow: 1 },
  day: { ...typography.caption, color: colors.subink, alignSelf: 'center', backgroundColor: colors.neutralTint, paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.pill, marginVertical: spacing.sm, overflow: 'hidden' },
  bubble: { maxWidth: '82%', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 22, gap: 4 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  bubbleTheirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, borderBottomLeftRadius: 6 },
  author: { ...typography.caption, fontFamily: fonts.medium, color: colors.primaryInk },
  body: { ...typography.body, fontSize: 16, lineHeight: 23, color: colors.ink },
  time: { ...typography.caption, fontSize: 11, color: colors.mutedink, alignSelf: 'flex-end' },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyTitle: { ...typography.h3, color: colors.ink },
  emptyBody: { ...typography.body, color: colors.subink, textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg },
  retryText: { ...typography.label, color: colors.primary },
  composerBar: { backgroundColor: colors.surface, borderTopWidth: 1.5, borderTopColor: colors.edge, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card, paddingHorizontal: spacing.md, paddingTop: spacing.md, gap: 6 },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1, ...typography.body, fontSize: 16, lineHeight: 23, color: colors.ink,
    minHeight: 56, maxHeight: 160, paddingHorizontal: spacing.lg, paddingTop: 15, paddingBottom: 15,
    backgroundColor: colors.background, borderWidth: 1.5, borderColor: colors.border, borderRadius: 24,
  },
  inputFocused: { borderColor: colors.primary, backgroundColor: colors.surface },
  send: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.action, alignItems: 'center', justifyContent: 'center' },
  hint: { ...typography.caption, fontSize: 12, color: colors.mutedink, paddingLeft: spacing.lg },
  sendError: { ...typography.caption, color: colors.error, paddingHorizontal: spacing.xs },
});
