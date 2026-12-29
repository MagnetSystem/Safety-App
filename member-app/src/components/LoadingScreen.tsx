import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { colors, typography } from '../constants/theme';
import { useAuth } from '../store/AuthContext';
import { useReduceMotion } from './Mascot';

/** The same colour, size and place as the picture shown while Android starts the app (see app.json), so one becomes the other. */
const SPLASH = { background: '#FEF2EA', logo: 158.5 };
const LOGO = require('../../assets/images/splash-icon.png');

/** Never stays longer than this once it is known who is signed in, whatever happens underneath. */
const LATEST_MS = 1500;

const COMMENTS: [after: number, text: string][] = [
  [0, 'Getting things ready…'],
  [1800, 'Just a few more seconds…'],
  [4500, 'Almost there…'],
  [8500, 'Still trying. Your internet may be slow.'],
];

/** Covers the app while it checks who is signed in and draws the first page. */
export function LoadingScreen() {
  const { isLoading } = useAuth();
  const first = useSegments()[0] as string | undefined;
  // Someone who opened the SOS shortcut must get straight to it.
  const urgent = first === 'sos' || first === 'report';
  // The start page draws nothing itself. Until it has sent people on, there would be only an empty screen underneath.
  const [late, setLate] = useState(false);
  const waiting = !urgent && (isLoading || (!first && !late));
  const [gone, setGone] = useState(false);
  const [cover] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => setLate(true), LATEST_MS);
    return () => clearTimeout(timer);
  }, [isLoading]);

  useEffect(() => {
    if (waiting) return;
    void SplashScreen.hideAsync();
    const leave = Animated.timing(cover, { toValue: 0, duration: urgent ? 0 : 260, delay: urgent ? 0 : 60, easing: Easing.out(Easing.quad), useNativeDriver: true });
    leave.start(({ finished }) => { if (finished) setGone(true); });
    return () => leave.stop();
  }, [waiting, urgent, cover]);

  if (gone) return null;
  return (
    <Animated.View pointerEvents={waiting ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.cover, { opacity: cover }]}>
      <Waiting />
    </Animated.View>
  );
}

/** The logo breathes gently while the app gets ready. */
function Waiting() {
  const reduceMotion = useReduceMotion();
  const [appear] = useState(() => new Animated.Value(0));
  const [breath] = useState(() => new Animated.Value(0));
  const [words] = useState(() => new Animated.Value(1));
  const [comment, setComment] = useState(COMMENTS[0][1]);

  useEffect(() => {
    Animated.timing(appear, { toValue: 1, duration: 320, useNativeDriver: true }).start();
    const timers = COMMENTS.slice(1).map(([after, text]) => setTimeout(() => {
      Animated.timing(words, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => {
        setComment(text);
        Animated.timing(words, { toValue: 1, duration: 220, useNativeDriver: true }).start();
      });
    }, after));
    return () => timers.forEach(clearTimeout);
  }, [appear, words]);

  useEffect(() => {
    if (reduceMotion) return;
    const half = (toValue: number) => Animated.timing(breath, { toValue, duration: 900, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const breathe = Animated.loop(Animated.sequence([half(1), half(0)]));
    breathe.start();
    return () => breathe.stop();
  }, [reduceMotion, breath]);

  return (
    <>
      <Animated.View {...HIDDEN} style={{ transform: [{ scale: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] }) }] }}>
        <Image source={LOGO} cachePolicy="memory" onDisplay={() => { void SplashScreen.hideAsync(); }} style={styles.logo} contentFit="contain" />
      </Animated.View>
      <Animated.View style={[styles.below, { opacity: appear }]}>
        <Animated.Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={[styles.comment, { opacity: words }]}>{comment}</Animated.Text>
      </Animated.View>
    </>
  );
}

const HIDDEN = { accessible: false, importantForAccessibility: 'no-hide-descendants', accessibilityElementsHidden: true } as const;

const styles = StyleSheet.create({
  logo: { width: SPLASH.logo, height: SPLASH.logo },
  cover: { zIndex: 20, backgroundColor: SPLASH.background, alignItems: 'center', justifyContent: 'center' },
  // Hangs from the middle of the screen, so the logo stays exactly where the start picture had it.
  below: { position: 'absolute', top: '50%', left: 24, right: 24, marginTop: SPLASH.logo / 2 + 22, alignItems: 'center' },
  comment: { ...typography.body, color: colors.subink, textAlign: 'center' },
});
