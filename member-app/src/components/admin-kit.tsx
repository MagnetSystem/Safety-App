import React from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, ViewStyle, ScrollView } from 'react-native';
import { ChevronRight, Siren } from 'lucide-react-native';
import { Glass, StatusPill } from './ui-kit';
import { colors, radius, spacing, typography, shadows } from '../constants/theme';
import { categoryLabel } from '../types';
import type { Case, CasePriority } from '../services/adminService';

/** Building blocks shared by the Owner / Admin / Staff screens. */

type ButtonTone = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({ label, onPress, tone = 'primary', loading, disabled, icon, style, size = 'regular' }: {
  label: string; onPress: () => void; tone?: ButtonTone; loading?: boolean; disabled?: boolean; icon?: React.ReactNode; style?: ViewStyle;
  /** large: for emergency actions people press in a hurry. */
  size?: 'regular' | 'large';
}) {
  const palette = {
    primary: { bg: colors.primary, fg: '#FFFFFF', border: colors.primary },
    secondary: { bg: colors.primaryTint, fg: colors.primaryInk, border: colors.primaryTint },
    danger: { bg: colors.errorTint, fg: colors.error, border: colors.errorTint },
    ghost: { bg: 'transparent', fg: colors.primaryInk, border: colors.border },
  }[tone];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [styles.button, size === 'large' && styles.buttonLarge, { backgroundColor: palette.bg, borderColor: palette.border }, tone === 'primary' && shadows.soft, off && styles.disabled, pressed && styles.pressed, style]}
    >
      {loading ? <ActivityIndicator color={palette.fg} /> : <>
        {icon}
        <Text style={[styles.buttonText, size === 'large' && styles.buttonTextLarge, { color: palette.fg }]}>{label}</Text>
      </>}
    </Pressable>
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction && <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8} style={styles.sectionAction}><Text style={styles.link}>{action}</Text></Pressable>}
    </View>
  );
}

export function StatTile({ label, value, tone = 'neutral', onPress }: { label: string; value: number | string; tone?: 'neutral' | 'alert' | 'warn' | 'good'; onPress?: () => void }) {
  const bg = { neutral: colors.surface, alert: colors.errorTint, warn: colors.warningTint, good: colors.successTint }[tone];
  const fg = { neutral: colors.ink, alert: colors.error, warn: colors.warning, good: colors.success }[tone];
  return (
    <Pressable accessibilityRole={onPress ? 'button' : 'text'} disabled={!onPress} onPress={onPress} style={({ pressed }) => [styles.stat, { backgroundColor: bg }, pressed && styles.pressed]}>
      <Text style={[styles.statValue, { color: fg }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

export function Chips<T extends string>({ options, value, onChange, wrap }: { options: { label: string; value: T }[]; value: T; onChange: (v: T) => void; wrap?: boolean }) {
  const chips = options.map(o => {
    const active = o.value === value;
    return (
      <Pressable key={o.value} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => onChange(o.value)} style={[styles.chip, active && styles.chipActive]}>
        <Text style={[styles.chipText, active && styles.chipTextActive]}>{o.label}</Text>
      </Pressable>
    );
  });
  return wrap
    ? <View style={[styles.chips, styles.chipsWrap]}>{chips}</View>
    : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{chips}</ScrollView>;
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { label: string; value: T }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {options.map(o => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(o.value)} style={[styles.segment, active && styles.segmentActive]}>
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function PriorityPill({ priority }: { priority: CasePriority }) {
  if (priority === 'NORMAL' || priority === 'LOW') return null;
  const critical = priority === 'CRITICAL';
  return (
    <View style={[styles.pill, { backgroundColor: critical ? colors.errorTint : colors.warningTint }]}>
      <Text style={[styles.pillText, { color: critical ? colors.error : colors.warning }]}>{critical ? 'Critical' : 'High'}</Text>
    </View>
  );
}

export function reporterName(c: Pick<Case, 'isAnonymous' | 'member' | 'reporterLabel'>) {
  if (c.isAnonymous) return 'Anonymous';
  return c.member?.name ?? c.reporterLabel ?? 'Unknown reporter';
}

export function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function CaseCard({ item, onPress }: { item: Case; onPress: () => void }) {
  const emergency = item.type === 'EMERGENCY';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${emergency ? 'Emergency SOS' : categoryLabel(item.category)}, ${item.code}`} onPress={onPress} style={({ pressed }) => [pressed && styles.pressed]}>
      <Glass style={emergency ? [styles.caseCard, styles.caseCardEmergency] : styles.caseCard}>
        <View style={styles.caseTop}>
          {emergency
            ? <View style={styles.sosTag}><Siren size={14} color="#FFFFFF" /><Text style={styles.sosTagText}>SOS</Text></View>
            : <Text style={styles.caseCode}>{item.code}</Text>}
          <PriorityPill priority={item.priority} />
          <View style={{ flex: 1 }} />
          <Text style={styles.caseMeta}>{timeAgo(item.createdAt)}</Text>
        </View>
        <Text style={styles.caseTitle} numberOfLines={1}>{emergency ? 'Emergency SOS' : categoryLabel(item.category)}</Text>
        <Text style={styles.caseMeta} numberOfLines={1}>{reporterName(item)}{item.location ? ` · ${item.location}` : ''}</Text>
        <View style={styles.caseBottom}>
          <StatusPill status={item.status} />
          <ChevronRight size={18} color={colors.mutedink} />
        </View>
      </Glass>
    </Pressable>
  );
}

export function InfoRow({ label, value, onPress }: { label: string; value?: string | null; onPress?: () => void }) {
  if (!value) return null;
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? 'link' : 'text'} style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={[styles.infoValue, onPress && { color: colors.primary }]}>{value}</Text>
    </Pressable>
  );
}

export const adminStyles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xxl, gap: spacing.lg },
  eyebrow: { ...typography.caption, fontSize: 11, letterSpacing: 1.2, color: colors.primaryInk },
  body: { ...typography.body, color: colors.subink },
  caption: { ...typography.caption, color: colors.subink },
  error: { ...typography.caption, color: colors.error },
  cardTitle: { ...typography.h3, fontSize: 16, color: colors.ink },
});

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: radius.lg, borderWidth: 1, paddingHorizontal: spacing.xl, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  buttonText: { fontFamily: 'Inter_500Medium', fontSize: 15 },
  buttonLarge: { minHeight: 60 },
  buttonTextLarge: { fontSize: 17 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { ...typography.h2, fontSize: 18, color: colors.ink },
  sectionAction: { minHeight: 40, justifyContent: 'center', paddingLeft: spacing.md },
  link: { ...typography.label, color: colors.primaryInk },
  stat: { flex: 1, minWidth: 140, borderRadius: radius.card, padding: spacing.lg, borderWidth: 1, borderColor: colors.border, gap: 2 },
  statValue: { fontFamily: 'Inter_600SemiBold', fontSize: 28, letterSpacing: -0.8 },
  statLabel: { ...typography.caption, color: colors.subink },
  chips: { gap: spacing.sm, paddingVertical: 2 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.label, fontSize: 13, color: colors.subink },
  chipTextActive: { color: '#FFFFFF' },
  segmented: { flexDirection: 'row', backgroundColor: colors.neutralTint, borderRadius: radius.lg, padding: 4 },
  segment: { flex: 1, minHeight: 42, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: colors.surface, ...shadows.soft },
  segmentText: { ...typography.label, color: colors.subink },
  segmentTextActive: { color: colors.ink },
  pill: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.pill },
  pillText: { ...typography.caption, fontSize: 12, fontFamily: 'Inter_500Medium' },
  caseCard: { gap: 6 },
  caseCardEmergency: { borderColor: colors.error, borderWidth: 1.5 },
  caseTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  caseCode: { ...typography.caption, fontFamily: 'Inter_500Medium', color: colors.subink },
  sosTag: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.error, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill },
  sosTagText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, color: '#FFFFFF', letterSpacing: 0.6 },
  caseTitle: { ...typography.h3, fontSize: 16, color: colors.ink },
  caseMeta: { ...typography.caption, color: colors.subink },
  caseBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  infoRow: { paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, gap: 2 },
  infoLabel: { ...typography.caption, color: colors.subink },
  infoValue: { ...typography.body, fontSize: 15, color: colors.ink },
});
