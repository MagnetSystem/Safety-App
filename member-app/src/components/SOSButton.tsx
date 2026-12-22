import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, Easing, AccessibilityInfo } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Siren } from 'lucide-react-native';
import { colors, fonts, typography } from '../constants/theme';
import { SosDome } from './SosDome';
import { heavyFeedback, lightFeedback, tapFeedback } from '../services/haptics';
import { confirmAsync } from '../utils/confirm';

const HOLD_MS = 2000;
const SIZE = 156;

/** Round hold-to-send SOS. `onHoldingChange` lets the screen react (the character wakes up) while it is held. */
export function SOSButton({ onArmed, onHoldingChange }: { onArmed: () => void; onHoldingChange?: (holding: boolean) => void }) {
  const [wave1] = useState(() => new Animated.Value(0));
  const [wave2] = useState(() => new Animated.Value(0));
  const [progress] = useState(() => new Animated.Value(0));
  const [armed, setArmed] = useState(false);
  const holdAnim = useRef<Animated.CompositeAnimation | null>(null);
  const fired = useRef(false);
  const tickTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(2);

  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => subscription.remove();
  }, []);
  useFocusEffect(React.useCallback(() => {
    fired.current = false;
    setArmed(false);
    progress.setValue(0);
    setHolding(false);
    setHint(false);
    return () => {
      holdAnim.current?.stop();
      if (tickTimer.current) clearInterval(tickTimer.current);
    };
  }, [progress]));
  useEffect(() => { onHoldingChange?.(holding); }, [holding, onHoldingChange]);
  useEffect(() => {
    if (reduceMotion || !holding) return;
    const createWave = (animValue: Animated.Value) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(animValue, {
            toValue: 1,
            duration: 2000,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(animValue, { toValue: 0, duration: 0, useNativeDriver: true }),
        ]),
      );

    const anim1 = createWave(wave1);
    const anim2 = createWave(wave2);
    anim1.start();
    const timer = setTimeout(() => anim2.start(), 1000);
    return () => {
      anim1.stop();
      anim2.stop();
      clearTimeout(timer);
      if (tickTimer.current) clearInterval(tickTimer.current);
    };
  }, [holding, reduceMotion, wave1, wave2]);

  useEffect(() => {
    const id = progress.addListener(({ value }) => {
      setSecondsLeft(Math.max(1, Math.ceil((1 - value) * (HOLD_MS / 1000))));
    });
    return () => progress.removeListener(id);
  }, [progress]);

  const stopHold = (reset: boolean) => {
    holdAnim.current?.stop();
    holdAnim.current = null;
    if (tickTimer.current) {
      clearInterval(tickTimer.current);
      tickTimer.current = null;
    }
    setHolding(false);
    if (reset && !fired.current) {
      Animated.timing(progress, { toValue: 0, duration: 180, useNativeDriver: false }).start();
    }
  };

  const arm = () => {
    if (fired.current) return;
    fired.current = true;
    setArmed(true);
    stopHold(false);
    heavyFeedback();
    onArmed();
  };

  const onPressIn = () => {
    if (fired.current) return;
    setHint(false);
    setHolding(true);
    tapFeedback();
    progress.setValue(0);
    tickTimer.current = setInterval(() => lightFeedback(), 400);
    holdAnim.current = Animated.timing(progress, {
      toValue: 1,
      duration: HOLD_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    holdAnim.current.start(({ finished }) => {
      if (finished) arm();
    });
  };

  const onPressOut = () => {
    if (fired.current) return;
    const started = holding;
    stopHold(true);
    if (started) setHint(true);
  };

  const ringStyle = (animValue: Animated.Value) => ({
    transform: [{ scale: animValue.interpolate({ inputRange: [0, 1], outputRange: [1, 1.4] }) }],
    opacity: animValue.interpolate({
      inputRange: [0, 0.6, 1],
      outputRange: [0.5, 0.2, 0],
    }),
  });

  return (
    <View style={styles.wrap}>
      <View style={styles.circle}>
        {/* Only there while held: Android can leave a native-driven glow on screen after it stops. */}
        {holding && !reduceMotion && (
          <>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wave, ringStyle(wave1)]} />
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wave, ringStyle(wave2)]} />
          </>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Emergency SOS"
          accessibilityHint="Hold for two seconds to send an alert. Screen reader users can activate to confirm."
          onAccessibilityTap={async () => {
            const confirmed = await confirmAsync({
              title: 'Send emergency SOS?',
              message: 'This alerts your configured recipients.',
              confirmLabel: 'Send SOS',
              destructive: true,
            });
            if (confirmed) arm();
          }}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          onPress={onPressOut}
          disabled={armed}
          hitSlop={8}
          // A shaky finger that slides a little must not cancel the alert.
          pressRetentionOffset={40}
          style={styles.button}
        >
          <SosDome size={SIZE} progress={progress} pressed={holding}>
            {holding ? (
              <Text allowFontScaling={false} style={styles.count}>{secondsLeft}</Text>
            ) : (
              <>
                <Siren size={34} color="#FFFFFF" strokeWidth={2.2} />
                <Text allowFontScaling={false} style={styles.title}>SOS</Text>
              </>
            )}
          </SosDome>
        </Pressable>
      </View>
      <Text style={styles.hint}>{holding ? 'Keep holding' : hint ? 'Hold for the full 2 seconds' : 'Hold for 2 seconds'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', alignItems: 'center', gap: 10 },
  circle: { width: SIZE, height: SIZE },
  wave: { borderRadius: SIZE / 2, backgroundColor: colors.error },
  button: { width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
  title: { fontFamily: fonts.bold, fontSize: 30, lineHeight: 35, color: '#FFFFFF' },
  count: { fontFamily: fonts.bold, fontSize: 60, lineHeight: 70, color: '#FFFFFF' },
  hint: { ...typography.label, fontSize: 17, lineHeight: 23, color: colors.ink, textAlign: 'center' },
});
