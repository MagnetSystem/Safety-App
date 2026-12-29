import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { colors, typography } from '../constants/theme';
import { useAuth } from '../store/AuthContext';
import { Mascot } from './Mascot';

/** The same colour, size and place as the picture shown while Android starts the app (see app.json), so one becomes the other. */
const SPLASH = { background: '#FEF2EA', cat: 158.5 };

const COMMENTS: [after: number, text: string][] = [
  [0, 'Getting things ready…'],
  [1800, 'Just a few more seconds…'],
  [4500, 'Almost there…'],
  [8500, 'Still trying. Your internet may be slow.'],
];

/** Covers the app while it checks who is signed in. It only ever fills that wait, and never adds to it. */
export function LoadingScreen() {
  const { isLoading } = useAuth();
  const first = useSegments()[0] as string | undefined;
  // Someone who opened the SOS shortcut must get straight to it.
  const urgent = first === 'sos' || first === 'report';
  const waiting = isLoading && !urgent;
  const [gone, setGone] = useState(false);
  const [cover] = useState(() => new Animated.Value(1));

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

/** The kitten watches a ball of wool roll from side to side. */
function Waiting() {
  const [appear] = useState(() => new Animated.Value(0));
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

  return (
    <>
      <Mascot size={SPLASH.cat} wool onReady={() => { void SplashScreen.hideAsync(); }} />
      <Animated.View style={[styles.below, { opacity: appear }]}>
        <Animated.Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={[styles.comment, { opacity: words }]}>{comment}</Animated.Text>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  cover: { zIndex: 20, backgroundColor: SPLASH.background, alignItems: 'center', justifyContent: 'center' },
  // Hangs from the middle of the screen, so the cat stays exactly where the start picture had it.
  below: { position: 'absolute', top: '50%', left: 24, right: 24, marginTop: SPLASH.cat / 2 + 22, alignItems: 'center' },
  comment: { ...typography.body, color: colors.subink, textAlign: 'center' },
});
