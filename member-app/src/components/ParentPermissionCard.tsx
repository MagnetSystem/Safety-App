import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Glass, GlassInput } from './ui-kit';
import { Button, Chips, InfoRow, adminStyles } from './admin-kit';
import { colors, spacing, typography } from '../constants/theme';
import { confirmAsync } from '../utils/confirm';
import {
  errorMessage, giveParentPermission, PERMISSION_METHODS, withdrawParentPermission, type OrgMember, type PermissionMethod,
} from '../services/adminService';

/** For owners and admins: shows and records a parent's permission for a member under 18. */
export function ParentPermissionCard({ member, onChange }: { member: OrgMember; onChange: (member: OrgMember) => void }) {
  const [open, setOpen] = useState(false);
  const [parentName, setParentName] = useState(member.guardianName ?? '');
  const [parentPhone, setParentPhone] = useState(member.guardianPhone ?? '');
  const [method, setMethod] = useState<PermissionMethod>('SIGNED_FORM');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (member.parentPermission !== 'NEEDED' && member.parentPermission !== 'GIVEN') return null;

  const run = async (job: () => Promise<OrgMember>) => {
    setSaving(true); setError(null);
    try { onChange(await job()); setOpen(false); setConfirmed(false); }
    catch (err) { setError(errorMessage(err, 'Could not save this. Please try again.')); }
    finally { setSaving(false); }
  };

  const withdraw = async () => {
    const ok = await confirmAsync({
      title: 'Remove the permission?',
      message: `${member.name} can still send an SOS, but not reports. Their medical details will be deleted.`,
      confirmLabel: 'Remove',
      destructive: true,
    });
    if (ok) await run(() => withdrawParentPermission(member.id));
  };

  if (member.parentPermission === 'GIVEN') {
    return (
      <Glass>
        <Text style={[adminStyles.cardTitle, styles.title]}>Parent&apos;s permission</Text>
        <InfoRow label="Parent or guardian" value={member.guardianName} />
        <InfoRow label="Their phone" value={member.guardianPhone} />
        <InfoRow label="How they agreed" value={PERMISSION_METHODS.find((m) => m.value === member.parentPermissionMethod)?.label} />
        <InfoRow label="Confirmed by" value={member.parentPermissionByName} />
        <InfoRow label="On" value={member.parentPermissionAt ? new Date(member.parentPermissionAt).toLocaleDateString() : null} />
        {error && <Text style={adminStyles.error}>{error}</Text>}
        <Button tone="ghost" label="Parent changed their mind" onPress={() => { void withdraw(); }} loading={saving} style={styles.top} />
      </Glass>
    );
  }

  return (
    <Glass style={styles.waiting}>
      <Text style={adminStyles.cardTitle}>Parent&apos;s permission needed</Text>
      <Text style={[adminStyles.caption, styles.title]}>{member.name} is under 18. SOS works now. Reports and medical details open once you confirm that a parent or guardian agreed.</Text>
      {!open ? <Button label="Confirm permission" onPress={() => setOpen(true)} /> : (
        <>
          <GlassInput label="Parent or guardian's name" value={parentName} onChangeText={setParentName} placeholder="Full name" />
          <GlassInput label="Their phone (optional)" value={parentPhone} onChangeText={setParentPhone} placeholder="9876543210" keyboardType="phone-pad" />
          <Text style={[adminStyles.caption, styles.label]}>How did they agree?</Text>
          <Chips wrap options={PERMISSION_METHODS} value={method} onChange={setMethod} />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmed }} onPress={() => setConfirmed((was) => !was)} style={styles.agree}>
            <View style={[styles.box, confirmed && styles.boxTicked]}>{confirmed && <Check size={17} color="#FFFFFF" strokeWidth={3} />}</View>
            <Text style={styles.agreeText}>This parent or guardian has seen the Sayaa privacy policy and agrees that {member.name} may use Sayaa.</Text>
          </Pressable>
          {error && <Text style={[adminStyles.error, styles.title]}>{error}</Text>}
          <View style={styles.buttons}>
            <Button tone="ghost" label="Cancel" onPress={() => { setOpen(false); setError(null); }} style={styles.half} />
            <Button
              label="Save"
              loading={saving}
              disabled={!confirmed || parentName.trim().length < 2}
              onPress={() => { void run(() => giveParentPermission(member.id, { parentName: parentName.trim(), parentPhone: parentPhone.trim() || undefined, method, confirmed: true })); }}
              style={styles.half}
            />
          </View>
        </>
      )}
    </Glass>
  );
}

const styles = StyleSheet.create({
  waiting: { borderColor: colors.warning },
  title: { marginBottom: spacing.md },
  label: { marginBottom: spacing.sm },
  top: { marginTop: spacing.md },
  agree: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, marginVertical: spacing.md },
  box: { width: 28, height: 28, borderRadius: 9, borderWidth: 2, borderColor: colors.mutedink, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  boxTicked: { backgroundColor: colors.primary, borderColor: colors.primary },
  agreeText: { ...typography.caption, flex: 1, color: colors.ink },
  buttons: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1 },
});
