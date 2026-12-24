import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, typography } from '../constants/theme';
import { ROLL } from '../lib/motion';
import { useAuth } from '../store/AuthContext';
import { Mascot, useReduceMotion } from './Mascot';

/** The same colour, size and place as the picture shown while Android starts the app (see app.json), so one becomes the other. */
const SPLASH = { background: '#FEF2EA', cat: 158.5 };
const BALL = 28;
const TRACK = 148;
const REACH = (TRACK - BALL) / 2;
const TURN = `${Math.round((REACH / (BALL / 2)) * (180 / Math.PI))}deg`;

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

/** The cat watches a ball of wool roll from side to side. */
function Waiting() {
  const reduceMotion = useReduceMotion();
  const [appear] = useState(() => new Animated.Value(0));
  const [words] = useState(() => new Animated.Value(1));
  const [comment, setComment] = useState(COMMENTS[0][1]);
  // One value moves the ball and the eyes, so they can never drift apart. It runs outside
  // JavaScript, so it stays smooth while the app is busy starting.
  const [roll] = useState(() => new Animated.Value(0));
  const [across] = useState(() => roll.interpolate(ROLL.across));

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
    const loop = Animated.loop(Animated.timing(roll, { toValue: 1, duration: ROLL.ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, roll]);

  return (
    <>
      <Mascot size={SPLASH.cat} mood="down" watch={across} onReady={() => { void SplashScreen.hideAsync(); }} />
      <Animated.View style={[styles.below, { opacity: appear }]}>
        <View style={styles.track}>
          <Animated.View style={{ transform: [
            { translateX: across.interpolate({ inputRange: [-1, 1], outputRange: [-REACH, REACH] }) },
            { rotate: across.interpolate({ inputRange: [-1, 1], outputRange: [`-${TURN}`, TURN] }) },
          ] }}>
            <Wool />
          </Animated.View>
        </View>
        <Animated.Text accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.4} style={[styles.comment, { opacity: words }]}>{comment}</Animated.Text>
      </Animated.View>
    </>
  );
}

function Wool() {
  return (
    <Svg width={BALL} height={BALL} viewBox="0 0 28 28">
      <Circle cx={14} cy={14} r={13.5} fill="#8A6BE8" />
      <Path d="M3 9 Q14 3 25 10 M1.5 14 Q14 7 26.5 15 M2.5 19 Q13 12 25 20" stroke="#C9B6FA" strokeWidth={1.7} strokeLinecap="round" fill="none" />
      <Path d="M9 25.5 Q8 17 17 1.5 M14.5 26.8 Q14 18 22 4" stroke="#6347C9" strokeWidth={1.7} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  cover: { zIndex: 20, backgroundColor: SPLASH.background, alignItems: 'center', justifyContent: 'center' },
  // Hangs from the middle of the screen, so the cat stays exactly where the start picture had it.
  below: { position: 'absolute', top: '50%', left: 24, right: 24, marginTop: SPLASH.cat / 2 + 22, alignItems: 'center' },
  track: { width: TRACK, height: BALL + 3, alignItems: 'center', borderBottomWidth: 3, borderBottomColor: '#EAD7F0', borderRadius: 2 },
  comment: { ...typography.body, color: colors.subink, textAlign: 'center', marginTop: 20 },
});
