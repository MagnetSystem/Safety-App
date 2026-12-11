import React, { useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronDown, Check } from 'lucide-react-native';
import { colors, radius, spacing, typography } from '../constants/theme';
import { statusLabel, WORKFLOW_STATUSES, type ComplaintStatus } from '../types';

const MEANING: Record<string, string> = {
  SUBMITTED: 'New, nobody has looked at it yet',
  UNDER_REVIEW: 'Someone is looking at it',
  INVESTIGATING: 'Actively being worked on',
  MORE_INFO_REQUESTED: 'Waiting for the reporter to reply',
  RESOLVED: 'Handled. Add a short summary',
  CLOSED: 'No further action needed',
};

function dotColor(s: ComplaintStatus) {
  if (s === 'RESOLVED') return colors.success;
  if (s === 'CLOSED') return colors.neutralInk;
  if (s === 'SUBMITTED') return colors.primary;
  return colors.warning;
}

/** Dropdown for choosing a case's next status. Opens a sheet listing every status with what it means. */
export function StatusSelect({ current, value, onChange }: {
  current: ComplaintStatus;
  value: ComplaintStatus | null;
  onChange: (s: ComplaintStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const shown = value ?? current;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Status: ${statusLabel(shown)}. Change status`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.field, open && styles.fieldOpen, pressed && { opacity: 0.9 }]}
      >
        <View style={[styles.dot, { backgroundColor: dotColor(shown) }]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.fieldValue}>{statusLabel(shown)}</Text>
          <Text style={styles.fieldSub} numberOfLines={1}>
            {value && value !== current ? `Changing from ${statusLabel(current)}` : 'Current status. Tap to change'}
          </Text>
        </View>
        <ChevronDown size={22} color={colors.subink} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close status list" />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>Change status</Text>
          <ScrollView>
            {WORKFLOW_STATUSES.map((s) => {
              const isCurrent = s === current;
              const selected = s === (value ?? current);
              return (
                <Pressable
                  key={s}
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: isCurrent }}
                  disabled={isCurrent}
                  onPress={() => { onChange(s); setOpen(false); }}
                  style={({ pressed }) => [styles.option, selected && styles.optionSelected, pressed && { backgroundColor: colors.neutralTint }]}
                >
                  <View style={[styles.dot, { backgroundColor: dotColor(s) }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.optionLabel, isCurrent && { color: colors.subink }]}>
                      {statusLabel(s)}{isCurrent ? '  (current)' : ''}
                    </Text>
                    <Text style={styles.optionSub}>{MEANING[s] ?? ''}</Text>
                  </View>
                  {selected && <Check size={22} color={colors.primary} />}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.lg,
  },
  fieldOpen: { borderColor: colors.primary },
  fieldValue: { ...typography.body, fontFamily: 'Inter_600SemiBold', fontSize: 16, color: colors.ink },
  fieldSub: { ...typography.caption, color: colors.subink },
  dot: { width: 12, height: 12, borderRadius: 6 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 20, 35, 0.4)' },
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: spacing.md, paddingTop: spacing.sm, maxHeight: '80%',
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.md },
  sheetTitle: { ...typography.h3, color: colors.ink, paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md },
  optionSelected: { backgroundColor: colors.primaryTint },
  optionLabel: { ...typography.body, fontFamily: 'Inter_500Medium', fontSize: 16, color: colors.ink },
  optionSub: { ...typography.caption, color: colors.subink },
});
