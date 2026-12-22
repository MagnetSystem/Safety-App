import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Animated, Easing, AccessibilityInfo } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Siren } from 'lucide-react-native';
import { colors, fonts } from '../constants/theme';
import { heavyFeedback, lightFeedback, tapFeedback } from '../services/haptics';
import { confirmAsync } from '../utils/confirm';

const HOLD_MS = 2000;
const HEIGHT = 88;

/** Hold-to-send SOS. `onHoldingChange` lets the screen react (the character wakes up) while it is held. */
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
  const [width, setWidth] = useState(0);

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
    transform: [
      {
        scaleX: animValue.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }),
      },
      {
        scaleY: animValue.interpolate({ inputRange: [0, 1], outputRange: [1, 1.3] }),
      },
    ],
    opacity: !holding || reduceMotion ? 0 : animValue.interpolate({
      inputRange: [0, 0.6, 1],
      outputRange: [0.5, 0.2, 0],
    }),
  });

  return (
    <View style={styles.wrap} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wave, ringStyle(wave1)]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.wave, ringStyle(wave2)]} />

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
        style={styles.button}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.fill, { width, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) }] }]}
        />
        <View style={styles.icon}><Siren size={26} color={colors.error} strokeWidth={2.2} /></View>
        <View style={styles.text}>
          <Text style={styles.title}>{holding ? `Sending in ${secondsLeft}` : 'SOS'}</Text>
          <Text style={styles.subtitle}>
            {holding ? 'Keep holding' : hint ? 'Hold for the full 2 seconds' : 'Hold for 2 seconds'}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'stretch',
  },
  wave: {
    borderRadius: HEIGHT / 2,
    backgroundColor: colors.error,
  },
  button: {
    minHeight: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: HEIGHT / 2,
    backgroundColor: colors.error,
    overflow: 'hidden',
    paddingHorizontal: 14,
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: colors.errorDeep,
  },
  icon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    alignItems: 'center',
    // Balances the icon so the label sits in the middle of the button.
    paddingRight: 60,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.4,
    color: '#FFFFFF',
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 19,
    color: '#FFFFFF',
    textAlign: 'center',
  },
});
