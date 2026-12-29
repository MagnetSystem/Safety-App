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
} from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle2, AlertCircle, XCircle } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { MascotHero } from '../../src/components/Scenery';
import { Button } from '../../src/components/admin-kit';
import { colors, glassSurface, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { getMyProfile } from '../../src/services/membersService';
import { getReportById, postMessage } from '../../src/services/incidentsService';
import { flushSos, onSosDelivered } from '../../src/services/pendingSos';
import { startLiveLocation, type LiveLocationState } from '../../src/services/liveLocation';
import { locateQueuedSos, sendEmergencySos } from '../../src/services/sosService';
import { successFeedback, warningFeedback } from '../../src/services/haptics';
import { useAuth } from '../../src/store/AuthContext';

const CONTEXT_TIMEOUT_MS = 2000;
const OFFLINE_RETRY_MS = 5000;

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
  const { user } = useAuth();
  const started = useRef(false);

  const [alertState, setAlertState] = useState<StepState>('pending');
  const [committeeState, setCommitteeState] = useState<StepState>('pending');
  const [committeeDetail, setCommitteeDetail] = useState<string | undefined>();

  // Set while the alert is saved on the phone, waiting for a connection.
  const [queuedId, setQueuedId] = useState<string | null>(null);
  const [savedLocation, setSavedLocation] = useState<StepState>('pending');
  const queuedOffline = queuedId !== null;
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
  const stopLiveRef = useRef<((now?: boolean) => void) | null>(null);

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

  const loadContext = useCallback(async () => {
    // The alert is already out; a slow profile lookup must not keep the screen on "Sending".
    const profile = await Promise.race([
      getMyProfile().catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), CONTEXT_TIMEOUT_MS)),
    ]);
    inOrgRef.current = profile ? !!(profile.organizationId || profile.college?.id) : !!user?.organizationId;
  }, [user?.organizationId]);

  const runSend = useCallback(async () => {
    setSavedLocation('pending');
    setAlertState('pending');
    setCommitteeState('pending');
    setError(null);
    setFinished(false);
    setQueuedId(null);
    setComplaintId(null);

    // Fetch organization context without delaying the alert.
    const context = loadContext();

    const result = await sendEmergencySos().catch((failure: unknown) => ({
      complaintId: null, requestId: null, queuedOffline: false, located: false, guardiansNotified: 0,
      error: failure instanceof Error ? failure.message : 'Could not save your alert. Please try again.',
    }));

    if (result.error) {
      finishAlertRows({ queued: false, failed: true, error: result.error });
      return;
    }

    if (result.queuedOffline) {
      if (result.located) setSavedLocation('done');
      else if (result.requestId) void locateQueuedSos(result.requestId).then((found) => setSavedLocation(found ? 'done' : 'warn'));
      setQueuedId(result.requestId);
      finishAlertRows({ queued: true, failed: false });
      return;
    }

    setAlertState('done');
    setComplaintId(result.complaintId); // starts live location
    guardiansRef.current = result.guardiansNotified;
    await context;
    finishAlertRows({ queued: false, failed: false });
  }, [loadContext, finishAlertRows]);

  // Saved while offline: keep trying, and pick up as a normal sent alert the moment it gets through.
  useEffect(() => {
    if (!queuedId) return;
    const unsubscribe = onSosDelivered(queuedId, (sos) => {
      setQueuedId(null);
      setComplaintId(sos.id);
      guardiansRef.current = sos.guardiansNotified ?? 0;
      void loadContext().then(() => finishAlertRows({ queued: false, failed: false }));
    });
    const timer = setInterval(() => { flushSos().catch(() => {}); }, OFFLINE_RETRY_MS);
    return () => { unsubscribe(); clearInterval(timer); };
  }, [queuedId, loadContext, finishAlertRows]);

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
      stopLiveRef.current?.(true);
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
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.hero}>
            <MascotHero width={272} mood={safeSent ? 'rest' : !finished || error ? 'alert' : 'calm'} soon={['alert', 'rest']} />
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          <View style={styles.card}>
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
            {queuedOffline && (
              <>
                <View style={styles.stepDivider} />
                <StatusRow
                  state={savedLocation}
                  label={savedLocation === 'done' ? 'Location saved with your alert'
                    : savedLocation === 'pending' ? 'Getting your location' : 'Location unavailable'}
                  detail={savedLocation === 'warn' ? 'Your alert will still send without it' : undefined}
                />
              </>
            )}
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
    </Screen>
  );
}

const styles = StyleSheet.create({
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
