import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { POLICY_SITE } from '../constants/legal';
import policy from '../constants/policy.json';
import { colors, fonts, radius, spacing, typography } from '../constants/theme';

type Run = { text: string; bold?: boolean; href?: string };
type Block = { type: string; depth?: number; runs: Run[] };

const open = (href: string) => () => { Linking.openURL(href.startsWith('/') ? `${POLICY_SITE}${href}` : href).catch(() => {}); };

/** The whole privacy policy or terms of use, from the copy kept in the app (see scripts/policy-text.js). */
export function PolicyText({ page }: { page: keyof typeof policy }) {
  return (policy[page] as Block[]).map(({ type, depth = 0, runs }, index) => {
    const heading = type === 'h1' || type === 'h2';
    const text = (
      <Text accessibilityRole={heading ? 'header' : undefined} style={[styles.p, type === 'h1' && styles.h1, type === 'h2' && styles.h2, type === 'meta' && styles.meta, depth > 0 && styles.fill]}>
        {runs.map((run, i) => (
          <Text key={i} accessibilityRole={run.href ? 'link' : undefined} onPress={run.href ? open(run.href) : undefined} style={[run.bold && styles.bold, run.href && styles.link]}>{run.text}</Text>
        ))}
      </Text>
    );
    if (type === 'card') return <View key={index} style={styles.card}>{text}</View>;
    if (!depth) return <React.Fragment key={index}>{text}</React.Fragment>;
    return (
      <View key={index} style={[styles.item, { paddingLeft: (depth - 1) * 18 }]}>
        <Text style={[styles.p, styles.bullet]} importantForAccessibility="no" accessibilityElementsHidden>{type === 'li' ? '•' : ''}</Text>
        {text}
      </View>
    );
  });
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  p: { ...typography.body, color: colors.subink, marginTop: spacing.sm },
  h1: { ...typography.h2, lineHeight: 28, color: colors.ink, marginTop: 0 },
  h2: { ...typography.h3, lineHeight: 24, color: colors.ink, marginTop: spacing.xl },
  meta: { ...typography.caption, marginTop: 2 },
  bold: { fontFamily: fonts.semibold, color: colors.ink },
  link: { color: colors.primary, textDecorationLine: 'underline' },
  item: { flexDirection: 'row' },
  bullet: { width: 18 },
  card: { backgroundColor: colors.warningTint, borderRadius: radius.card, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, marginTop: spacing.md },
});
