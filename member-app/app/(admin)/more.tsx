import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, Share, Linking } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Bell, ChevronRight, KeyRound, LogOut, Monitor, LifeBuoy, FileText, Mail, ShieldCheck, Trash2, Share2, RefreshCw, Copy, Check, Pencil } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass, ScreenHeader, GlassInput } from '../../src/components/ui-kit';
import { Button, InfoRow, adminStyles } from '../../src/components/admin-kit';
import { colors, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { canManage, roleLabel } from '../../src/lib/roles';
import { confirmAsync } from '../../src/utils/confirm';
import { emailSupport } from '../../src/lib/support';
import { DELETE_ACCOUNT_URL, PRIVACY_URL, TERMS_URL } from '../../src/constants/legal';
import { changePassword } from '../../src/services/authService';
import { errorMessage, getJoinCode, getMeDetails, getMyOrganization, inviteMessage, rotateJoinCode, updateMyStaffProfile, type MeResponse, type MyOrganization } from '../../src/services/adminService';

const WEB_DASHBOARD_URL = process.env.EXPO_PUBLIC_ADMIN_URL || 'https://admin.sayaa.in';

export default function MoreScreen() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const manager = canManage(user?.role);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [org, setOrg] = useState<MyOrganization | null>(null);
  const [joinCode, setJoinCode] = useState<string | null>(null);
  const [rotating, setRotating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);

  useFocusEffect(useCallback(() => {
    getMeDetails().then(setMe).catch(() => {});
    getMyOrganization().then(setOrg).catch(() => {});
    if (manager) getJoinCode().then(j => setJoinCode(j.joinCode)).catch(() => {});
  }, [manager]));

  const orgName = org?.name ?? me?.orgStaff?.organization.name ?? 'Your organization';

  const rotate = async () => {
    const ok = await confirmAsync({ title: 'Create a new join code?', message: 'The old code stops working right away. People who already joined stay in your organization.', confirmLabel: 'New code', destructive: true });
    if (!ok) return;
    setRotating(true);
    try { const j = await rotateJoinCode(); setJoinCode(j.joinCode); } catch { /* keep old code */ } finally { setRotating(false); }
  };

  const copy = async () => {
    if (!joinCode) return;
    await Clipboard.setStringAsync(joinCode);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  const signOut = async () => {
    if (await confirmAsync({ title: 'Sign out?', confirmLabel: 'Sign out' })) {
      await logout();
      router.replace('/(auth)/welcome' as any);
    }
  };

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={adminStyles.scroll}>
        <ScreenHeader title="More" subtitle={orgName} />

        {editingProfile && me?.orgStaff ? (
          <EditProfileForm
            name={me.orgStaff.name}
            phone={me.orgStaff.phone}
            onCancel={() => setEditingProfile(false)}
            onSaved={updated => { setMe(updated); setEditingProfile(false); }}
          />
        ) : (
          <Glass style={styles.profile}>
            <View style={styles.avatar}><Text style={styles.avatarText}>{(me?.orgStaff?.name ?? user?.email ?? '?').slice(0, 1).toUpperCase()}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={adminStyles.cardTitle} numberOfLines={1}>{me?.orgStaff?.name ?? 'Your account'}</Text>
              <Text style={adminStyles.caption} numberOfLines={1}>{user?.email}</Text>
              {me?.orgStaff?.phone ? <Text style={adminStyles.caption} numberOfLines={1}>{me.orgStaff.phone}</Text> : null}
              <Text style={styles.role}>{roleLabel(user?.role)}</Text>
            </View>
            {me?.orgStaff && (
              <Pressable accessibilityRole="button" accessibilityLabel="Edit your name and phone" onPress={() => setEditingProfile(true)} style={styles.editButton} hitSlop={6}>
                <Pencil size={16} color={colors.primaryInk} />
                <Text style={styles.editText}>Edit</Text>
              </Pressable>
            )}
          </Glass>
        )}

        <Glass style={{ gap: spacing.xs }}>
          <Text style={[adminStyles.cardTitle, { marginBottom: spacing.sm }]}>Organization</Text>
          <InfoRow label="Name" value={orgName} />
          <InfoRow label="Type" value={org?.organizationType?.label} />
          <InfoRow label="Members" value={org?._count?.members != null ? String(org._count.members) : null} />
          {manager && joinCode && (
            <View style={{ gap: spacing.md, marginTop: spacing.md }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`Join code ${joinCode}. Tap to copy`} onPress={copy} style={styles.codeBox}>
                <View>
                  <Text style={adminStyles.caption}>Join code</Text>
                  <Text style={styles.code} selectable>{joinCode}</Text>
                </View>
                {copied ? <Check size={20} color={colors.success} /> : <Copy size={20} color={colors.primaryInk} />}
              </Pressable>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button label="Share" icon={<Share2 size={18} color="#FFFFFF" />} onPress={() => { Share.share({ message: inviteMessage(orgName, joinCode) }).catch(() => {}); }} style={{ flex: 1 }} />
                <Button tone="ghost" label="New code" icon={<RefreshCw size={16} color={colors.primaryInk} />} onPress={rotate} loading={rotating} style={{ flex: 1 }} />
              </View>
            </View>
          )}
        </Glass>

        <View style={styles.list}>
          <Row icon={<Bell size={20} color={colors.primaryInk} />} label="Notifications" onPress={() => router.push('/notifications')} />
          <Row icon={<KeyRound size={20} color={colors.primaryInk} />} label="Change password" onPress={() => setShowPassword(v => !v)} />
          {showPassword && <ChangePasswordForm onDone={() => setShowPassword(false)} />}
          {manager && <Row icon={<Monitor size={20} color={colors.primaryInk} />} label="Open web dashboard" hint="Departments, organization settings, case PDFs" onPress={() => Linking.openURL(WEB_DASHBOARD_URL)} />}
          <Row icon={<LifeBuoy size={20} color={colors.primaryInk} />} label="Helplines" onPress={() => router.push('/help')} />
          <Row icon={<ShieldCheck size={20} color={colors.primaryInk} />} label="Privacy policy" onPress={() => { Linking.openURL(PRIVACY_URL).catch(() => {}); }} />
          <Row icon={<FileText size={20} color={colors.primaryInk} />} label="Terms of use" onPress={() => { Linking.openURL(TERMS_URL).catch(() => {}); }} />
          <Row icon={<Mail size={20} color={colors.primaryInk} />} label="Contact Sayaa support" onPress={() => { void emailSupport('Help with Sayaa'); }} />
          <Row icon={<Trash2 size={20} color={colors.error} />} label="Delete my account" hint="Or close your whole organization" onPress={() => { Linking.openURL(`${DELETE_ACCOUNT_URL}#staff`).catch(() => {}); }} />
        </View>

        <Button tone="danger" label="Sign out" icon={<LogOut size={18} color={colors.error} />} onPress={signOut} />
      </ScrollView>
    </Screen>
  );
}

function Row({ icon, label, hint, onPress }: { icon: React.ReactNode; label: string; hint?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      <View style={styles.rowIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint && <Text style={adminStyles.caption}>{hint}</Text>}
      </View>
      <ChevronRight size={18} color={colors.mutedink} />
    </Pressable>
  );
}

function EditProfileForm({ name: initialName, phone: initialPhone, onCancel, onSaved }: {
  name: string; phone: string | null; onCancel: () => void; onSaved: (me: MeResponse) => void;
}) {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim().length >= 2;
  const save = async () => {
    setSaving(true); setError(null);
    try { onSaved(await updateMyStaffProfile({ name: name.trim(), phone: phone.trim() })); }
    catch (err) { setError(errorMessage(err, 'Could not save your details.')); }
    finally { setSaving(false); }
  };
  return (
    <Glass style={{ gap: spacing.xs }}>
      <Text style={[adminStyles.cardTitle, { marginBottom: spacing.md }]}>Your details</Text>
      <GlassInput label="Full name" value={name} onChangeText={setName} autoComplete="name" />
      <GlassInput label="Phone (optional)" value={phone} onChangeText={setPhone} placeholder="9876543210" keyboardType="phone-pad" autoComplete="tel" />
      <Text style={[adminStyles.caption, { marginBottom: spacing.md }]}>Your email is your sign-in, so it can&apos;t be changed here.</Text>
      {error && <Text style={[adminStyles.error, { marginBottom: spacing.sm }]}>{error}</Text>}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button tone="ghost" label="Cancel" onPress={onCancel} style={{ flex: 1 }} />
        <Button label="Save" onPress={save} loading={saving} disabled={!valid} style={{ flex: 1 }} />
      </View>
    </Glass>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const valid = current.length > 0 && next.length >= 8;
  const save = async () => {
    setSaving(true); setError(null);
    try { await changePassword(current, next); setDone(true); setTimeout(onDone, 1200); }
    catch (err) { setError(errorMessage(err, 'Could not change your password.')); }
    finally { setSaving(false); }
  };
  return (
    <Glass style={{ gap: spacing.xs }}>
      {done ? <Text style={[adminStyles.cardTitle, { color: colors.success }]}>Password changed.</Text> : <>
        <GlassInput label="Current password" value={current} onChangeText={setCurrent} secureTextEntry />
        <GlassInput label="New password" placeholder="At least 8 characters" value={next} onChangeText={setNext} secureTextEntry />
        {error && <Text style={[adminStyles.error, { marginBottom: spacing.sm }]}>{error}</Text>}
        <Button label="Save new password" onPress={save} loading={saving} disabled={!valid} />
      </>}
    </Glass>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.semibold, fontSize: 20, color: colors.primaryInk },
  editButton: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: spacing.sm },
  editText: { ...typography.label, fontSize: 14, color: colors.primaryInk },
  role: { ...typography.caption, fontFamily: fonts.medium, color: colors.primaryInk, marginTop: 2 },
  codeBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.primaryTint, borderRadius: radius.lg, padding: spacing.lg },
  code: { fontFamily: fonts.semibold, fontSize: 22, letterSpacing: 3, color: colors.primaryInk },
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.card, padding: spacing.md, minHeight: 68 },
  rowIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { ...typography.label, fontSize: 16, color: colors.ink },
});
