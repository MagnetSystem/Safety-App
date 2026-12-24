import React from 'react';
import { useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { View, Text, StyleSheet, Platform, KeyboardAvoidingView, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CloudBackdrop, type SceneTone } from './Scenery';
import { touchReporter } from '../lib/touch';
import { colors, gradients, radius, shadows, typography, spacing } from '../constants/theme';

function AmbientFrame({ children, framed = false }: { children: React.ReactNode; framed?: boolean }) {
  return (
    <View style={framed ? styles.phoneFrame : styles.fullScreen} {...touchReporter}>
      <LinearGradient colors={gradients.appBackground} locations={gradients.appBackgroundLocations} pointerEvents="none" style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

export function PhoneFrame({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const showFrame = isWeb && width > 480;

  if (!showFrame) {
    return <AmbientFrame>{children}</AmbientFrame>;
  }

  return (
    <View style={styles.webContainer}>
      <LinearGradient
        colors={gradients.appBackground}
        locations={gradients.appBackgroundLocations}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.frameWrapper}>
        <AmbientFrame framed>{children}</AmbientFrame>
        <Text style={styles.caption}>
          Your safety, within reach
        </Text>
      </View>
    </View>
  );
}

/** Every screen sits in this, so it also keeps text fields above the keyboard (Android no longer resizes for it). */
export function Screen({ children, padded = true, style, scene }: { children: React.ReactNode, padded?: boolean, style?: any, scene?: SceneTone }) {
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  const hasTabs = segments[0] === '(tabs)' || (segments[0] as string) === '(admin)';

  return (
    <LinearGradient
      colors={scene === 'alert' ? gradients.alertBackground : gradients.appBackground}
      style={[styles.screen, padded && styles.screenPadded, padded && { paddingTop: Math.max(insets.top, 12) + 12,
        // Tab screens scroll on under the tab bar; its own bottom padding already covers the inset.
        paddingBottom: hasTabs ? 60 + Math.max(insets.bottom, 8) : insets.bottom }, style]}
    >
      {scene && <CloudBackdrop tone={scene} />}
      <KeyboardAvoidingView behavior="padding" style={styles.fullScreen}>{children}</KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
  },
  webContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 12,
  },
  frameWrapper: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
  },
  phoneFrame: {
    width: '100%',
    minHeight: 720,
    height: '90vh',
    maxHeight: 850,
    borderRadius: radius.phoneFrame,
    borderWidth: 1,
    borderColor: colors.frame,
    overflow: 'hidden',
    position: 'relative',
    // Web specific shadow
    ...Platform.select({
      web: {
        boxShadow: '0 30px 70px -30px rgba(122, 74, 51, 0.28)',
      } as any,
      default: shadows.phone,
    }),
  },
  caption: {
    ...typography.caption,
    color: colors.mutedink,
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  screen: {
    flex: 1,
  },
  screenPadded: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxxl,
    paddingBottom: 112, // Clears tab bar
  },
});
