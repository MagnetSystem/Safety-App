import React, { useState } from 'react';
import { View, Text, StyleSheet, Pressable, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '../src/components/PhoneFrame';
import { SOSButton } from '../src/components/SOSButton';
import { MascotRing } from '../src/components/Scenery';
import { useAuth } from '../src/store/AuthContext';
import { isOperator } from '../src/lib/roles';
import { colors, spacing, typography } from '../src/constants/theme';

/**
 * Opened by the home-screen "SOS" shortcut (studentapp://sos). Still hold-to-send,
 * so a pocket tap on the shortcut can't raise an alert on its own.
 */
export default function SosShortcutScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [holding, setHolding] = useState(false);
  const { height } = useWindowDimensions();
  // The character gives way on short phones so the button and the way out always fit.
  const ringWidth = Math.max(140, Math.min((height - 530) / 0.75, 320));

  // Staff accounts handle SOS alerts; only members can send one.
  if (user && isOperator(user.role)) {
    return (
      <Screen padded scene="dawn">
        <View style={styles.wrap}>
          <MascotRing mood="calm" />
          <Text style={styles.title}>SOS is for members</Text>
          <Text style={styles.sub}>You are signed in as safety staff. Open the app to see the alerts your organization has received.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.cancel}>
            <Text style={styles.cancelText}>Open Sayaa</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  return (
    <Screen padded scene="dawn">
      <View style={styles.wrap}>
        <MascotRing width={ringWidth} mood={holding ? 'alert' : 'down'} tone={holding ? 'alert' : 'dawn'} />
        <Text style={styles.title}>Emergency SOS</Text>
        <Text style={styles.sub}>Hold the button for 2 seconds. We alert your safety team and trusted contacts with your location.</Text>
        <SOSButton onArmed={() => router.replace('/report/emergency')} onHoldingChange={setHolding} />
        <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.cancel}>
          <Text style={styles.cancelText}>Not now</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl },
  title: { ...typography.h1, color: colors.ink, textAlign: 'center' },
  sub: { ...typography.body, color: colors.subink, textAlign: 'center', paddingHorizontal: spacing.lg },
  cancel: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.lg },
  cancelText: { ...typography.label, fontSize: 16, color: colors.ink },
});
