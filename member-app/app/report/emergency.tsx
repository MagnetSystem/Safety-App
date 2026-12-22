import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  TextInput,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle2, AlertCircle, XCircle } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { MascotRing } from '../../src/components/Scenery';
import { Button } from '../../src/components/admin-kit';
import { colors, glassSurface, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { getMyProfile } from '../../src/services/membersService';
import { getReportById, postMessage } from '../../src/services/incidentsService';
import { startLiveLocation, type LiveLocationState } from '../../src/services/liveLocation';
import { sendEmergencySos, type SosLocationStatus } from '../../src/services/sosService';
import { successFeedback, warningFeedback } from '../../src/services/haptics';
import type { StudentProfile } from '../../src/types';

type StepState = 'pending' | 'done' | 'warn' | 'fail';

function StatusRow({ state, label, detail }: { state: StepState; label: string; detail?: string }) {
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepIcon}>
        {state === 'pending' && <ActivityIndicator color={colors.primary} size="small" />}
        {state === 'done' && <CheckCircle2 size={22} color={colors.success} strokeWidth={2.2} />}
        {state === 'warn' && <AlertCircle size={22} color={colors.warning} strokeWidth={2.2} />}
        {state === 'fail' && <XCircle size={22} color={colors.error} strokeWidth={2.2} />}
      </View>
      <View style={styles.stepText}>
        <Text style={styles.stepLabel}>{label}</Text>
        {detail ? <Text style={styles.stepDetail}>{detail}</Text> : null}
      </View>
    </View>
  );
}

export default function EmergencyScreen() {
  const router = useRouter();
  const started = useRef(false);

  const [locationState, setLocationState] = useState<StepState>('pending');
  const [locationStatus, setLocationStatus] = useState<SosLocationStatus | null>(null);
  const [alertState, setAlertState] = useState<StepState>('pending');
  const [committeeState, setCommitteeState] = useState<StepState>('pending');
  const [committeeDetail, setCommitteeDetail] = useState<string | undefined>();

  const [queuedOffline, setQueuedOffline] = useState(false);
  const [complaintId, setComplaintId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  // Set only once the server has the message, so the screen never claims it early.
  const [safeSent, setSafeSent] = useState(false);
  const [safeBusy, setSafeBusy] = useState(false);
  const [safeError, setSafeError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
  // Kept apart from `error`, which means the SOS itself failed and offers to send it again.
  const [noteError, setNoteError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const inOrgRef = useRef(false);
  const guardiansRef = useRef(0);
  const [live, setLive] = useState<LiveLocationState | null>(null);
  const [liveAt, setLiveAt] = useState<Date | null>(null);
  const [responder, setResponder] = useState<string | null>(null);
  const stopLiveRef = useRef<(() => void) | null>(null);

  const applyContext = useCallback((profile: StudentProfile | null) => {
    inOrgRef.current = !!(profile?.organizationId || profile?.college?.id);
  }, []);

  const finishAlertRows = useCallback((opts: { queued: boolean; failed: boolean; error?: string | null }) => {
    if (opts.failed) {
      setAlertState('fail');
      setCommitteeState('fail');
      setCommitteeDetail(undefined);
      setError(opts.error ?? 'Could not send the alert.');
      warningFeedback();
      setFinished(true);
      return;
    }

    if (opts.queued) {
      setAlertState('warn');
      setCommitteeState('warn');
      setCommitteeDetail('Will notify when you are back online');
      warningFeedback();
    } else {
      setAlertState('done');
      const contacts = guardiansRef.current;
      const contactText = `${contacts} trusted contact${contacts === 1 ? '' : 's'}`;
      if (inOrgRef.current || contacts > 0) {
        setCommitteeState('done');
        setCommitteeDetail(inOrgRef.current && contacts > 0 ? `Your safety team and ${contactText}`
          : inOrgRef.current ? 'Your safety team has your alert' : `${contactText} alerted`);
      } else {
        setCommitteeState('warn');
        setCommitteeDetail('Nobody is linked to your account yet. Call 112 if you are in danger.');
      }
      successFeedback();
    }
    setFinished(true);
  }, []);

  const runSend = useCallback(async () => {
    setLocationState('pending');
    setAlertState('pending');
    setCommitteeState('pending');
    setError(null);
    setFinished(false);
    setQueuedOffline(false);
    setComplaintId(null);

    // Fetch organization context without delaying the alert.
    const contextPromise = getMyProfile().catch(() => null);

    const result = await sendEmergencySos((loc) => {
      setLocationStatus(loc);
      setLocationState(loc === 'active' ? 'done' : 'warn');
    }).catch((failure: unknown) => ({
      complaintId: null, queuedOffline: false, location: 'denied' as const, guardiansNotified: 0,
      error: failure instanceof Error ? failure.message : 'Could not save your alert. Please try again.',
    }));
    setLocationStatus(result.location);
    setLocationState(result.location === 'active' ? 'done' : 'warn');

    if (result.error) {
      finishAlertRows({ queued: false, failed: true, error: result.error });
      return;
    }

    const profile = await contextPromise;
    applyContext(profile);
    guardiansRef.current = result.guardiansNotified;

    setQueuedOffline(result.queuedOffline);
    setComplaintId(result.complaintId);
    finishAlertRows({ queued: result.queuedOffline, failed: false });
  }, [applyContext, finishAlertRows]);

  // Live location and "who is responding" for as long as this screen is open.
  useEffect(() => {
    if (!complaintId) return;
    stopLiveRef.current = startLiveLocation(complaintId, (state, at) => {
      setLive(state);
      if (at) setLiveAt(at);
    });
    let cancelled = false;
    const check = async () => {
      try {
        const report = await getReportById(complaintId);
        if (cancelled) return;
        if (report.acknowledgedByName) { setResponder(report.acknowledgedByName); successFeedback(); return true; }
      } catch { /* try again next tick */ }
      return false;
    };
    const timer = setInterval(async () => { if (await check()) clearInterval(timer); }, 10_000);
    void check().then((done) => { if (done) clearInterval(timer); });
    return () => {
      cancelled = true;
      clearInterval(timer);
      stopLiveRef.current?.();
      stopLiveRef.current = null;
    };
  }, [complaintId]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    runSend();
  }, [runSend]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!finished) return true;
      return false;
    });
    return () => sub.remove();
  }, [finished]);

  const handleRetry = async () => {
    setRetrying(true);
    started.current = true;
    await runSend();
    setRetrying(false);
  };

  const handleSafe = async () => {
    if (!complaintId || safeSent || safeBusy) return;
    setSafeBusy(true);
    setSafeError(null);
    try {
      await postMessage(complaintId, "I'm safe now.");
      // Only now: until the message is through, responders still need to find them.
      stopLiveRef.current?.();
      setLive('stopped');
      setSafeSent(true);
      successFeedback();
    } catch {
      setSafeError('This did not send, so your alert is still active. Check your connection and tap again.');
      warningFeedback();
    } finally {
      setSafeBusy(false);
    }
  };

  const handleNote = async () => {
    const body = note.trim();
    if (!body || !complaintId || noteBusy || noteSaved) return;
    setNoteBusy(true);
    setNoteError(null);
    try {
      await postMessage(complaintId, body);
      setNoteSaved(true);
      successFeedback();
    } catch {
      setNoteError('Your note did not send. Your SOS is not affected. Tap Send note to try again.');
      warningFeedback();
    } finally {
      setNoteBusy(false);
    }
  };

  const title = !finished
    ? 'Sending SOS'
    : queuedOffline
      ? 'Alert saved'
      : safeSent
        ? "You're marked safe"
        : error
          ? 'Could not send'
          : responder
            ? 'Help is on the way'
            : 'Alert sent';

  const subtitle = !finished
    ? 'Stay on this screen. We are notifying people who can help.'
    : queuedOffline
      ? 'You are offline. Keep the app open. The alert will retry when you have a connection.'
      : safeSent
        ? 'Your message was sent. Your live location is no longer being shared.'
        : error
          ? error
          : 'Stay where you are if it is safe, or move to a crowded public area.';

  return (
    <Screen padded scene="alert">
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.hero}>
            <MascotRing width={272} tone="alert" mood={safeSent ? 'rest' : !finished || error ? 'alert' : 'calm'} />
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          <View style={styles.card}>
            {live === 'sharing' && locationStatus !== 'active' ? (
              // The first fix was missed, but live location has since reached responders.
              <StatusRow state="done" label="Location found" detail="Sent with your live location below" />
            ) : (
              <StatusRow
                state={locationState}
                label={locationState === 'pending' ? 'Getting your location' : locationStatus === 'active' ? 'Location attached' : 'Location unavailable'}
                detail={locationStatus === 'denied' ? 'The alert still sends without GPS' : undefined}
              />
            )}
            <View style={styles.stepDivider} />
            <StatusRow
              state={alertState}
              label={
                alertState === 'pending'
                  ? 'Sending alert'
                  : queuedOffline
                    ? 'Alert saved on this device'
                    : alertState === 'fail'
                      ? 'Alert did not send'
                      : 'Alert sent'
              }
            />
            <View style={styles.stepDivider} />
            <StatusRow
              state={committeeState}
              label={committeeState === 'pending' ? 'Alerting people who can help' : 'Who was alerted'}
              detail={committeeDetail}
            />
            {complaintId && (
              <>
                <View style={styles.stepDivider} />
                <StatusRow
                  state={live === 'sharing' ? 'done' : live === 'starting' || live === null ? 'pending' : 'warn'}
                  label={live === 'sharing' ? 'Sharing live location'
                    : live === 'stopped' ? 'Live location stopped'
                      : live === 'unavailable' ? 'Live location off' : 'Starting live location'}
                  detail={live === 'sharing' && liveAt ? `Updated ${liveAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · keep this screen open`
                    : live === 'unavailable' ? 'Allow location so responders can find you' : undefined}
                />
                <View style={styles.stepDivider} />
                <StatusRow
                  state={responder ? 'done' : 'pending'}
                  label={responder ? `${responder} is responding` : 'Waiting for someone to respond'}
                  detail={responder ? undefined : 'You will see their name here'}
                />
              </>
            )}
          </View>

          {finished && complaintId && !noteSaved && (
            <View style={styles.noteBlock}>
              <Text style={styles.noteLabel}>Add a note (optional)</Text>
              <TextInput
                style={styles.noteInput}
                placeholder="What is happening, where you are…"
                placeholderTextColor={colors.mutedink}
                accessibilityLabel="Note for the people responding"
                value={note}
                onChangeText={setNote}
                multiline
              />
              <Button tone="secondary" label="Send note" onPress={handleNote} loading={noteBusy} disabled={!note.trim()} />
              {noteError && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.actionError}>{noteError}</Text>}
            </View>
          )}
          {noteSaved && <Text style={styles.noteSaved}>Note added to your alert.</Text>}

          {finished && complaintId && (
            <Button
              tone="ghost"
              label={safeSent ? "Your safety team knows you're safe" : "I'm safe now"}
              onPress={handleSafe}
              loading={safeBusy}
              disabled={safeSent}
              style={styles.action}
            />
          )}
          {safeError && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.actionError}>{safeError}</Text>}

          {finished && error && (
            <Button label="Try again" onPress={handleRetry} loading={retrying} style={styles.action} />
          )}

          {finished && (
            <Pressable accessibilityRole="button" style={styles.doneBtn} onPress={() => router.replace('/(tabs)/home')}>
              <Text style={styles.doneText}>Return to home</Text>
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingBottom: spacing.xxl, flexGrow: 1, justifyContent: 'center' },
  hero: { alignItems: 'center', marginBottom: spacing.xl },
  title: { ...typography.h1, color: colors.ink, textAlign: 'center', marginTop: spacing.sm },
  subtitle: { ...typography.body, color: colors.subink, textAlign: 'center', marginTop: spacing.xs, paddingHorizontal: spacing.md },
  card: { ...glassSurface, borderRadius: radius.card, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, paddingVertical: spacing.md },
  stepIcon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1 },
  stepLabel: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 23, color: colors.ink },
  stepDetail: { ...typography.caption, color: colors.subink, marginTop: 1 },
  stepDivider: { height: 1, backgroundColor: colors.border, marginLeft: 36 },
  noteBlock: { marginTop: spacing.xl, gap: spacing.sm },
  noteLabel: { ...typography.label, color: colors.ink },
  noteInput: {
    ...typography.body, minHeight: 84, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border,
    backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, textAlignVertical: 'top',
  },
  noteSaved: { ...typography.caption, color: colors.success, marginTop: spacing.lg, textAlign: 'center' },
  action: { marginTop: spacing.md },
  actionError: { ...typography.caption, color: colors.error, marginTop: spacing.sm, textAlign: 'center' },
  doneBtn: { minHeight: 52, justifyContent: 'center', alignItems: 'center', marginTop: spacing.xs },
  doneText: { ...typography.label, fontSize: 16, color: colors.ink },
});
