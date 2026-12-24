import React from 'react';
import { Linking, StyleSheet, Text } from 'react-native';
import { PRIVACY_URL, TERMS_URL } from '../constants/legal';
import { colors, fonts, spacing, typography } from '../constants/theme';

/** Goes under the button that agrees to the terms. `action` is that button's label. */
export function LegalNote({ action }: { action: string }) {
  const open = (url: string) => () => { Linking.openURL(url).catch(() => {}); };
  return (
    <Text style={styles.note}>
      By tapping {action}, you agree to the{' '}
      <Text accessibilityRole="link" style={styles.link} onPress={open(TERMS_URL)}>Terms of use</Text>
      {' '}and confirm you have read the{' '}
      <Text accessibilityRole="link" style={styles.link} onPress={open(PRIVACY_URL)}>Privacy policy</Text>.
    </Text>
  );
}

const styles = StyleSheet.create({
  note: { ...typography.caption, color: colors.subink, textAlign: 'center', marginTop: spacing.md, paddingHorizontal: spacing.sm },
  link: { color: colors.primary, fontFamily: fonts.medium },
});
