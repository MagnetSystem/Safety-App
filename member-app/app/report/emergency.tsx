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
  Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle2, AlertCircle, ShieldAlert, XCircle, Phone } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { colors, radius, spacing, typography } from '../../src/constants/theme';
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
        {state === 'pending' && <ActivityIndicator color="#FFFFFF" size="small" />}
        {state === 'done' && <CheckCircle2 size={22} color="#FFFFFF" strokeWidth={2} />}
        {state === 'warn' && <AlertCircle size={22} color="#FFE8A3" strokeWidth={2} />}
        {state === 'fail' && <XCircle size={22} color="rgba(255,255,255,0.85)" strokeWidth={2} />}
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
  const [safeMarked, setSafeMarked] = useState(false);
  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const [noteBusy, setNoteBusy] = useState(false);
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
    if (!complaintId || safeMarked) return;
    setSafeMarked(true);
    successFeedback();
    stopLiveRef.current?.();
    setLive('stopped');
    try {
      await postMessage(complaintId, "I'm safe now.");
    } catch {
      setSafeMarked(false);
    }
  };

  const handleNote = async () => {
    const body = note.trim();
    if (!body || !complaintId || noteBusy || noteSaved) return;
    setNoteBusy(true);
    try {
      await postMessage(complaintId, body);
      setNoteSaved(true);
      successFeedback();
    } catch {
      setError('Could not add your note. Try again.');
    } finally {
      setNoteBusy(false);
    }
  };

  const title = !finished
    ? 'Sending SOS'
    : queuedOffline
      ? 'Alert saved'
      : error
        ? 'Could not send'
        : 'Help is on the way';

  const subtitle = !finished
    ? 'Stay on this screen. We are notifying people who can help.'
    : queuedOffline
      ? 'You are offline. Keep the app open. The alert will retry when you have a connection.'
      : error
        ? error
        : 'Stay where you are if it is safe, or move to a crowded public area.';

  return (
    <Screen padded isEmergency>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.hero}>
            <View style={styles.heroIcon}>
              {finished && !error ? (
                <CheckCircle2 size={56} strokeWidth={1.6} color="#FFFFFF" />
              ) : (
                <ShieldAlert size={56} strokeWidth={1.6} color="#FFFFFF" />
              )}
            </View>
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

          {finished && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Call 112 emergency services"
              style={styles.callBtn}
              onPress={() => Linking.openURL('tel:112')}
            >
              <Phone size={18} color="#B42318" />
              <Text style={styles.callText}>Call 112</Text>
            </Pressable>
          )}

          {finished && complaintId && !noteSaved && (
            <View style={styles.noteBlock}>
              <Text style={styles.noteLabel}>Add a note (optional)</Text>
              <TextInput
                style={styles.noteInput}
                placeholder="What is happening, where you are…"
                placeholderTextColor="rgba(255,255,255,0.55)"
                value={note}
                onChangeText={setNote}
                multiline
              />
              <Pressable
                style={[styles.noteBtn, (!note.trim() || noteBusy) && styles.btnDisabled]}
                onPress={handleNote}
                disabled={!note.trim() || noteBusy}
              >
                <Text style={styles.noteBtnText}>{noteBusy ? 'Saving…' : 'Send note'}</Text>
              </Pressable>
            </View>
          )}
          {noteSaved && <Text style={styles.noteSaved}>Note added to your alert.</Text>}

          {finished && complaintId && (
            <Pressable
              style={[styles.safeBtn, safeMarked && styles.safeBtnDone]}
              disabled={safeMarked}
              onPress={handleSafe}
            >
              <Text style={styles.safeText}>
                {safeMarked ? "Your safety team knows you're safe" : "I'm safe now"}
              </Text>
            </Pressable>
          )}

          {finished && error && (
            <Pressable style={styles.safeBtn} onPress={handleRetry} disabled={retrying}>
              <Text style={styles.safeText}>{retrying ? 'Trying again…' : 'Try again'}</Text>
            </Pressable>
          )}

          {finished && (
            <Pressable style={styles.doneBtn} onPress={() => router.replace('/(tabs)/home')}>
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
  callBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    backgroundColor: '#FFFFFF', borderRadius: radius.pill, minHeight: 52, marginTop: spacing.lg,
  },
  callText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: '#B42318' },
  scroll: {
    paddingBottom: spacing.xxl,
    flexGrow: 1,
    justifyContent: 'center',
  },
  hero: {
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  heroIcon: {
    marginBottom: spacing.lg,
  },
  title: {
    ...typography.h1,
    fontSize: 28,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  subtitle: {
    ...typography.body,
    fontSize: 15,
    color: 'rgba(255, 255, 255, 0.9)',
    textAlign: 'center',
    lineHeight: 22,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  card: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.28)',
    borderRadius: radius.card,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  stepIcon: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    flex: 1,
  },
  stepLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    color: '#FFFFFF',
  },
  stepDetail: {
    ...typography.caption,
    color: 'rgba(255, 255, 255, 0.75)',
    marginTop: 2,
    lineHeight: 18,
  },
  stepDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  noteBlock: {
    marginTop: spacing.xl,
  },
  noteLabel: {
    ...typography.caption,
    color: 'rgba(255, 255, 255, 0.8)',
    marginBottom: spacing.sm,
  },
  noteInput: {
    minHeight: 72,
    borderRadius: radius.input,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    color: '#FFFFFF',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
    textAlignVertical: 'top',
  },
  noteBtn: {
    marginTop: spacing.sm,
    alignSelf: 'flex-end',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  noteBtnText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    color: '#FFFFFF',
  },
  noteSaved: {
    ...typography.caption,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  safeBtn: {
    marginTop: 28,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 16,
    width: '100%',
    alignItems: 'center',
  },
  safeBtnDone: {
    opacity: 0.7,
  },
  safeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
    color: '#FFFFFF',
  },
  doneBtn: {
    marginTop: spacing.md,
    backgroundColor: '#FFFFFF',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 16,
    width: '100%',
    alignItems: 'center',
  },
  doneText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    color: colors.error,
  },
});
