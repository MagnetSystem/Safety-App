import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Linking,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  HeartPulse,
  Edit2,
  Check,
  X,
  Download,
  Trash2,
  IdCard,
  Building2,
  Lock,
  Shield,
  LogOut,
  ChevronRight,
  Users,
  HandHeart,
  FileText,
  Mail,
  ShieldCheck,
} from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass, GlassInput } from '../../src/components/ui-kit';
import { MascotPicture } from '../../src/components/Scenery';
import { ProfileFieldInput } from '../../src/components/ProfileFieldInput';
import {
  getMyProfile, updateMyProfile, exportMyData, deleteMyAccount, joinOrganization,
} from '../../src/services/membersService';
import { changePassword } from '../../src/services/authService';
import { buildProfilePatch, dayFirstDateToIso, valuesFromProfile, resolveMemberFields, withoutMedical } from '../../src/lib/profileFields';
import { waitsForParent } from '../../src/lib/age';
import type { ProfileFieldDef, StudentProfile } from '../../src/types';
import { colors, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { tapFeedback } from '../../src/services/haptics';
import { confirmAsync } from '../../src/utils/confirm';
import { PRIVACY_URL, TERMS_URL } from '../../src/constants/legal';
import { getMyContacts, getPeopleIProtect } from '../../src/services/trustedContactsService';

type ProfileSheet = 'academic' | 'medical' | 'org' | 'password' | 'privacy';

type IconType = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

function MenuRow({
  icon: Icon,
  label,
  value,
  onPress,
  destructive,
}: {
  icon: IconType;
  label: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}
      onPress={onPress}
    >
      <View style={[styles.menuIcon, destructive && styles.menuIconDanger]}>
        <Icon size={18} strokeWidth={1.8} color={destructive ? colors.error : colors.primary} />
      </View>
      <Text style={[styles.menuLabel, destructive && styles.deleteText]} numberOfLines={1}>
        {label}
      </Text>
      {value ? (
        <Text style={styles.menuValue} numberOfLines={1}>{value}</Text>
      ) : null}
      {!destructive && <ChevronRight size={18} color={colors.mutedink} />}
    </Pressable>
  );
}

const SHEET_TITLES: Record<ProfileSheet, string> = {
  academic: 'Role & contact details',
  medical: 'Emergency medical info',
  org: 'Organization',
  password: 'Change password',
  privacy: 'Privacy & data',
};

const NOT_SET = 'Not set';
const KNOWN_MEDICAL_KEYS = new Set(['bloodGroup', 'emergencyContactName', 'emergencyContactPhone']);

const BLOOD_GROUP_FIELD: ProfileFieldDef = {
  key: 'bloodGroup',
  label: 'Blood Group',
  type: 'select',
  group: 'medical',
  options: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
};

function formatDetailValue(field: ProfileFieldDef, raw?: string): string {
  if (!raw) return NOT_SET;
  if (field.type === 'boolean') return raw === 'true' ? 'Yes' : 'No';
  return raw;
}

export default function ProfileScreen() {
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { logout, refreshProfileStatus } = useAuth();

  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<ProfileSheet | null>(null);
  const [contactCount, setContactCount] = useState<number | null>(null);
  const [protectingCount, setProtectingCount] = useState<number | null>(null);
  useFocusEffect(useCallback(() => {
    getMyContacts().then(c => setContactCount(c.filter(x => x.status === 'ACTIVE').length)).catch(() => {});
    getPeopleIProtect().then(p => setProtectingCount(p.length)).catch(() => {});
  }, []));
  useFocusEffect(useCallback(() => {
    if (section === 'org') {
      setSheet(section);
      router.setParams({ section: undefined });
    }
  }, [section, router]));

  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    bloodGroup: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });

  // The role/contact fields shown here depend on the organization's industry —
  // e.g. Roll number + Course for education, Employee ID + Job title for corporate,
  // Resident ID + Unit for care homes. Medical/emergency fields stay in their own sheet.
  const [detailFields, setDetailFields] = useState<ProfileFieldDef[]>([]);
  const [detailValues, setDetailValues] = useState<Record<string, string>>({});
  const setDetailValue = (key: string, value: string) => setDetailValues((prev) => ({ ...prev, [key]: value }));

  // bloodGroup / emergencyContactName / emergencyContactPhone are always present and are handled
  // above via `formData`. Any other medical/emergency field an org owner adds from Settings is
  // rendered generically here, the same way the academic sheet handles its fields.
  const [medicalFields, setMedicalFields] = useState<ProfileFieldDef[]>([]);
  const [medicalValues, setMedicalValues] = useState<Record<string, string>>({});
  const setMedicalValue = (key: string, value: string) => setMedicalValues((prev) => ({ ...prev, [key]: value }));


  const applyProfile = useCallback((p: StudentProfile) => {
    setProfile(p);
    const defs = withoutMedical(resolveMemberFields(p), waitsForParent(p));
    const usable = defs.filter((f) => f.group !== 'medical' && f.group !== 'emergency' && f.group !== 'organization');
    setDetailFields(usable);
    setDetailValues(valuesFromProfile(usable, p as unknown as Record<string, unknown>));
    const extraMedical = defs.filter(
      (f) => (f.group === 'medical' || f.group === 'emergency') && !KNOWN_MEDICAL_KEYS.has(f.key),
    );
    setMedicalFields(extraMedical);
    setMedicalValues(valuesFromProfile(extraMedical, p as unknown as Record<string, unknown>));
    setFormData({
      bloodGroup: p.bloodGroup || '',
      emergencyContactName: p.emergencyContactName || '',
      emergencyContactPhone: p.emergencyContactPhone || '',
    });
  }, []);

  const loadProfile = useCallback(() => {
    setLoading(true);
    getMyProfile()
      .then((p) => {
        applyProfile(p);
        setError(null);
      })
      .catch(() => setError('Could not load your profile.'))
      .finally(() => setLoading(false));
  }, [applyProfile]);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile])
  );

  const [busy, setBusy] = useState<null | 'export' | 'delete'>(null);
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<string | null>(null);

  const openSheet = (id: ProfileSheet) => {
    tapFeedback();
    setIsEditing(false);
    setError(null);
    setPasswordMsg(null);
    setSheet(id);
  };

  const closeSheet = () => {
    if (isEditing && profile) applyProfile(profile);
    setIsEditing(false);
    setSheet(null);
  };

  const handleSignOut = async () => {
    tapFeedback();
    await logout();
    router.replace('/(auth)/login');
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 8) {
      Alert.alert('Password too short', 'Use at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Passwords do not match', 'Re-enter the new password.');
      return;
    }
    setPasswordBusy(true);
    setPasswordMsg(null);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMsg('Password updated.');
    } catch (err: any) {
      Alert.alert('Could not change password', err?.response?.data?.message ?? 'Check your current password.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleExport = async () => {
    setBusy('export');
    try {
      const data = await exportMyData();
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url; link.download = `sayaa-data-${Date.now()}.json`;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      const file = new File(Paths.cache, `sayaa-data-${Date.now()}.json`);
      file.write(JSON.stringify(data, null, 2));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
      } else {
        Alert.alert('Export ready', `Saved to ${file.uri}`);
      }
    } catch {
      Alert.alert('Could not export', 'Please try again in a moment.');
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteAccount = async () => {
    const confirmed = await confirmAsync({
      title: 'Delete your account?',
      message: 'Your profile and personal details are permanently removed. Reports you filed are kept by your organization but no longer linked to you. This cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!confirmed) return;
    setBusy('delete');
    try {
      await deleteMyAccount();
      await logout();
      router.replace('/(auth)/login');
    } catch {
      setBusy(null);
      Alert.alert('Could not delete', 'Please try again in a moment.');
    }
  };

  const fieldsValid = (fields: ProfileFieldDef[], values: Record<string, string>) =>
    fields.every((f) => {
      const value = (values[f.key] ?? '').trim();
      if (f.required && value.length === 0) return false;
      if (f.type === 'date' && value && !dayFirstDateToIso(value)) return false;
      return true;
    });

  const detailsValid = fieldsValid(detailFields, detailValues);
  const medicalValid = fieldsValid(medicalFields, medicalValues);

  const handleSave = async () => {
    if (sheet === 'academic' && !detailsValid) return;
    if (sheet === 'medical' && !medicalValid) return;
    setSaving(true);
    setError(null);
    try {
      const payload =
        sheet === 'academic'
          ? (() => {
              const { columnPatch, profile: extra } = buildProfilePatch(detailFields, detailValues);
              return { ...columnPatch, profile: extra };
            })()
          : sheet === 'medical'
          ? (() => {
              const { columnPatch, profile: extra } = buildProfilePatch(medicalFields, medicalValues);
              return { ...formData, ...columnPatch, profile: extra };
            })()
          : { ...formData };
      const updated = await updateMyProfile(payload as any);
      applyProfile(updated);
      setIsEditing(false);
    } catch (err: any) {
      const raw = err.response?.data?.message;
      setError((Array.isArray(raw) ? raw.join('\n') : raw) || 'Could not save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setIsEditing(false);
    if (profile) applyProfile(profile);
  };

  const handleJoinOrg = async () => {
    setJoining(true);
    try {
      await joinOrganization(joinCode.trim());
      loadProfile();
      // The org just joined may require fields this member hasn't filled — this immediately
      // routes them to complete-profile via AuthContext's guard if that's the case.
      await refreshProfileStatus();
    } catch (err: any) {
      Alert.alert('Could not join', err?.response?.data?.message ?? 'Check the join code.');
    } finally {
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <Screen padded>
        <ActivityIndicator color={colors.primary} style={styles.loading} />
      </Screen>
    );
  }

  const name = profile?.name ?? 'Member';
  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const orgName = profile?.college?.name ?? profile?.organization?.name;
  const waiting = waitsForParent(profile);
  const canEditSheet = sheet === 'academic' || sheet === 'medical';
  const detailsPreviewField = detailFields.find((f) => f.group === 'role' && detailValues[f.key]) ?? detailFields.find((f) => detailValues[f.key]);
  const detailsPreview = detailsPreviewField ? detailValues[detailsPreviewField.key] : undefined;

  const renderSheetBody = () => {
    if (sheet === 'academic') {
      if (isEditing) {
        return (
          <View style={styles.editForm}>
            {detailFields.map((f) => (
              <ProfileFieldInput key={f.key} field={f} value={detailValues[f.key] ?? ''} onChange={(v) => setDetailValue(f.key, v)} />
            ))}
            <View style={styles.actionRow}>
              <Pressable style={[styles.actionBtn, styles.cancelBtn]} onPress={handleCancel} disabled={saving}>
                <X size={18} color={colors.subink} />
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.actionBtn, styles.saveBtn, !detailsValid && styles.actionBtnDisabled]} onPress={handleSave} disabled={saving || !detailsValid}>
                {saving ? <ActivityIndicator color="#FFF" size="small" /> : (
                  <>
                    <Check size={18} color="#FFF" />
                    <Text style={styles.saveText}>Save</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        );
      }
      return (
        <>
          <Row label="Email" value={profile?.user?.email ?? NOT_SET} />
          {detailFields.map((f) => (
            <React.Fragment key={f.key}>
              <View style={styles.divider} />
              <Row label={f.label} value={formatDetailValue(f, detailValues[f.key])} />
            </React.Fragment>
          ))}
        </>
      );
    }

    if (sheet === 'medical') {
      if (isEditing) {
        return (
          <View style={styles.editForm}>
            <Text style={[styles.medicalDesc, styles.flushText]}>Shared only when you send an emergency alert.</Text>
            <GlassInput label="Emergency Contact Name" value={formData.emergencyContactName} onChangeText={(t) => setFormData({ ...formData, emergencyContactName: t })} />
            <GlassInput label="Emergency Phone" value={formData.emergencyContactPhone} onChangeText={(t) => setFormData({ ...formData, emergencyContactPhone: t })} keyboardType="phone-pad" />
            {!waiting && <ProfileFieldInput field={BLOOD_GROUP_FIELD} value={formData.bloodGroup} onChange={(v) => setFormData({ ...formData, bloodGroup: v })} />}
            {medicalFields.map((f) => (
              <ProfileFieldInput key={f.key} field={f} value={medicalValues[f.key] ?? ''} onChange={(v) => setMedicalValue(f.key, v)} />
            ))}
            <View style={styles.actionRow}>
              <Pressable style={[styles.actionBtn, styles.cancelBtn]} onPress={handleCancel} disabled={saving}>
                <X size={18} color={colors.subink} />
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.actionBtn, styles.saveBtn, !medicalValid && styles.actionBtnDisabled]} onPress={handleSave} disabled={saving || !medicalValid}>
                {saving ? <ActivityIndicator color="#FFF" size="small" /> : (
                  <>
                    <Check size={18} color="#FFF" />
                    <Text style={styles.saveText}>Save</Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>
        );
      }
      return (
        <>
          <Text style={styles.medicalDesc}>Shared only when you send an emergency alert.</Text>
          <Row label="Emergency Contact" value={profile?.emergencyContactName ?? NOT_SET} />
          <View style={styles.divider} />
          <Row label="Emergency Phone" value={profile?.emergencyContactPhone ?? NOT_SET} />
          <View style={styles.divider} />
          <Row label="Blood group" value={waiting ? "After your parent's permission" : profile?.bloodGroup ?? NOT_SET} />
          {medicalFields.map((f) => (
            <React.Fragment key={f.key}>
              <View style={styles.divider} />
              <Row label={f.label} value={formatDetailValue(f, medicalValues[f.key])} />
            </React.Fragment>
          ))}
        </>
      );
    }

    if (sheet === 'org') {
      return (
        <>
          <Text style={styles.medicalDesc}>
            Join your school, college or workplace so its safety team receives your reports and SOS alerts.
          </Text>
          {orgName ? <Row label="Organization" value={orgName} /> : null}
          {(waiting || profile?.parentPermission === 'GIVEN') && (
            <>
              <View style={styles.divider} />
              <Row label="Parent's permission" value={!waiting ? 'Confirmed' : orgName ? 'Waiting for your organization' : 'Join your organization first'} />
            </>
          )}
          {!(profile?.organizationId || profile?.college?.id) && (
            <View style={styles.sheetSection}>
              <GlassInput label="Join code" placeholder="DEMOJOIN" value={joinCode} onChangeText={(t) => setJoinCode(t.toUpperCase())} autoCapitalize="characters" />
              <Pressable
                style={[styles.sheetBtn, (joining || joinCode.length < 4) && styles.sheetBtnDisabled]}
                disabled={joining || joinCode.length < 4}
                onPress={handleJoinOrg}
              >
                <Text style={styles.sheetBtnText}>{joining ? 'Joining…' : 'Join organization'}</Text>
              </Pressable>
            </View>
          )}
        </>
      );
    }

    if (sheet === 'password') {
      return (
        <View style={styles.sheetSection}>
          <GlassInput
            label="Current password"
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            autoCapitalize="none"
          />
          <GlassInput
            label="New password"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            autoCapitalize="none"
            placeholder="At least 8 characters"
          />
          <GlassInput
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            autoCapitalize="none"
          />
          {passwordMsg ? <Text style={styles.passwordOk}>{passwordMsg}</Text> : null}
          <Pressable
            style={[styles.sheetBtn, (passwordBusy || !currentPassword || !newPassword) && styles.sheetBtnDisabled]}
            onPress={handleChangePassword}
            disabled={passwordBusy || !currentPassword || !newPassword}
          >
            <Text style={styles.sheetBtnText}>{passwordBusy ? 'Updating…' : 'Update password'}</Text>
          </Pressable>
        </View>
      );
    }

    if (sheet === 'privacy') {
      return (
        <>
          <Pressable style={styles.privacyRow} onPress={handleExport} disabled={busy !== null}>
            <Download size={16} color={colors.primary} />
            <Text style={styles.privacyRowText}>
              {busy === 'export' ? 'Preparing…' : 'Export my data'}
            </Text>
          </Pressable>
          <View style={styles.divider} />
          <Pressable accessibilityRole="link" style={styles.privacyRow} onPress={() => { Linking.openURL(PRIVACY_URL).catch(() => {}); }}>
            <ShieldCheck size={16} color={colors.primary} />
            <Text style={styles.privacyRowText}>Privacy policy</Text>
          </Pressable>
          <View style={styles.divider} />
          <Pressable accessibilityRole="link" style={styles.privacyRow} onPress={() => { Linking.openURL(TERMS_URL).catch(() => {}); }}>
            <FileText size={16} color={colors.primary} />
            <Text style={styles.privacyRowText}>Terms of use</Text>
          </Pressable>
          <View style={styles.divider} />
          <Pressable accessibilityRole="button" style={styles.privacyRow} onPress={() => router.push('/support' as any)}>
            <Mail size={16} color={colors.primary} />
            <Text style={styles.privacyRowText}>Contact Sayaa support</Text>
          </Pressable>
          <View style={styles.divider} />
          <Pressable style={styles.privacyRow} onPress={handleDeleteAccount} disabled={busy !== null}>
            <Trash2 size={16} color={colors.error} />
            <Text style={[styles.privacyRowText, styles.deleteText]}>
              {busy === 'delete' ? 'Deleting…' : 'Delete my account'}
            </Text>
          </Pressable>
        </>
      );
    }

    return null;
  };

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <Text style={styles.screenTitle} accessibilityRole="header">Your space</Text>
        <Text style={{ ...typography.body, color: colors.subink, marginBottom: spacing.xl }}>Your details, trusted people, and preferences.</Text>

        {error && !sheet && <Text style={styles.error}>{error}</Text>}

        <Glass style={styles.avatarSection}>
          <MascotPicture width={320} height={150} tone="lavender" mood="happy" style={styles.banner} />
          <View style={styles.avatar}>
            <Text style={styles.avatarInitials}>{initials || '?'}</Text>
          </View>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.college}>{orgName ?? 'No organization yet'}</Text>
        </Glass>

        <Text style={styles.groupTitle}>Personal details</Text>
        <Glass style={styles.menuCard}>
          <MenuRow
            icon={IdCard}
            label="Role & contact details"
            value={detailsPreview}
            onPress={() => openSheet('academic')}
          />
        </Glass>
        <Text style={styles.groupTitle}>Safety setup</Text>
        <Glass style={styles.menuCard}>
              <MenuRow
                icon={HeartPulse}
                label="Emergency medical info"
                value={profile?.bloodGroup ?? undefined}
                onPress={() => openSheet('medical')}
              />
              <View style={styles.menuDivider} />
          <MenuRow
            icon={Building2}
            label="Organization"
            value={orgName ?? 'Not joined'}
            onPress={() => openSheet('org')}
          />
          <View style={styles.menuDivider} />
          <MenuRow
            icon={Users}
            label="Trusted contacts"
            value={contactCount === null ? undefined : contactCount === 0 ? 'None yet' : `${contactCount} added`}
            onPress={() => router.push('/trusted-contacts' as any)}
          />
          <View style={styles.menuDivider} />
          <MenuRow
            icon={HandHeart}
            label="People I protect"
            value={protectingCount ? `${protectingCount}` : undefined}
            onPress={() => router.push('/protecting' as any)}
          />
        </Glass>
        <Text style={styles.groupTitle}>Account & privacy</Text>
        <Glass style={styles.menuCard}>
          <MenuRow
            icon={Lock}
            label="Change password"
            onPress={() => openSheet('password')}
          />
          <View style={styles.menuDivider} />
          <MenuRow
            icon={Shield}
            label="Privacy & data"
            onPress={() => openSheet('privacy')}
          />
        </Glass>

        <Glass style={styles.menuCard}>
          <MenuRow
            icon={LogOut}
            label="Sign out"
            destructive
            onPress={handleSignOut}
          />
        </Glass>
      </ScrollView>

      <Modal
        visible={sheet !== null}
        transparent
        animationType="fade"
        onRequestClose={closeSheet}
        statusBarTranslucent
      >
        <KeyboardAvoidingView
          style={styles.modalRoot}
          behavior="padding"
        >
          <Pressable style={styles.modalBackdrop} onPress={closeSheet} />
          <View style={styles.popup}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {sheet ? SHEET_TITLES[sheet] : ''}
              </Text>
              <View style={styles.sheetHeaderActions}>
                {canEditSheet && !isEditing && (
                  <Pressable onPress={() => setIsEditing(true)} style={styles.editButton}>
                    <Edit2 size={16} color={colors.primary} />
                    <Text style={styles.editButtonText}>Edit</Text>
                  </Pressable>
                )}
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={closeSheet} style={styles.sheetClose} hitSlop={8}>
                  <X size={18} color={colors.subink} />
                </Pressable>
              </View>
            </View>
            {error && sheet && <Text style={styles.sheetError}>{error}</Text>}
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.sheetScroll}
            >
              {renderSheetBody()}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  groupTitle: { ...typography.h2, fontSize: 19, color: colors.ink, marginBottom: 10, marginTop: 8 },
  banner: { width: '100%' },
  scrollContent: {
    paddingBottom: spacing.xxl,
  },
  screenTitle: {
    ...typography.h1,
    color: colors.ink,
  },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.primaryTint,
    borderRadius: radius.pill,
  },
  editButtonText: {
    ...typography.body,
    color: colors.primary,
    fontFamily: fonts.medium,
  },
  loading: {
    marginTop: spacing.xxl,
  },
  error: {
    ...typography.caption,
    color: colors.error,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  sheetError: {
    ...typography.caption,
    color: colors.error,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  avatarSection: {
    backgroundColor: colors.surface,
    padding: 6,
    paddingBottom: spacing.xl,
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: colors.primaryTint,
    borderWidth: 4,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -24,
    marginBottom: spacing.sm,
  },
  avatarInitials: {
    fontFamily: fonts.semibold,
    fontSize: 24,
    color: colors.primaryInk,
  },
  name: {
    ...typography.h1,
    fontSize: 24,
    color: colors.ink,
    letterSpacing: -0.5,
  },
  college: {
    ...typography.body,
    fontSize: 14,
    color: colors.subink,
    marginTop: 2,
    textAlign: 'center',
  },
  menuCard: {
    paddingVertical: spacing.sm,
    paddingHorizontal: 0,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    gap: 12,
  },
  menuRowPressed: {
    backgroundColor: colors.neutralTint,
  },
  menuIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIconDanger: {
    backgroundColor: colors.errorTint,
  },
  menuLabel: {
    ...typography.label,
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
    flex: 1,
  },
  menuValue: {
    ...typography.caption,
    color: colors.mutedink,
    maxWidth: '34%',
    textAlign: 'right',
  },
  menuDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginLeft: 70,
  },
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
    paddingBottom: 24,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(23, 20, 28, 0.45)',
  },
  popup: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1.5,
    borderColor: colors.edge,
    maxHeight: '82%',
    overflow: 'hidden',
    ...Platform.select({
      web: {
        boxShadow: '0 24px 60px -20px rgba(122, 74, 51, 0.45)',
      } as any,
      default: {
        shadowColor: '#7A4A33',
        shadowOffset: { width: 0, height: 16 },
        shadowOpacity: 0.28,
        shadowRadius: 32,
        elevation: 16,
      },
    }),
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  sheetTitle: {
    ...typography.h3,
    fontSize: 18,
    color: colors.ink,
    flex: 1,
  },
  sheetHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sheetClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  flushText: {
    paddingHorizontal: 0,
  },
  flushRow: {
    paddingHorizontal: 0,
  },
  sheetSection: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  sheetBtn: {
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.pill,
    backgroundColor: colors.action,
    alignItems: 'center',
  },
  sheetBtnDisabled: {
    opacity: 0.5,
  },
  sheetBtnText: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  medicalDesc: {
    ...typography.caption,
    color: colors.mutedink,
    lineHeight: 18,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  rowLabel: {
    ...typography.caption,
    color: colors.mutedink,
  },
  rowValue: {
    ...typography.body,
    fontSize: 14,
    color: colors.ink,
    textAlign: 'right',
    maxWidth: '62%',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginHorizontal: spacing.lg,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  privacyRowText: {
    ...typography.body,
    fontSize: 14,
    color: colors.ink,
  },
  deleteText: {
    color: colors.error,
  },
  passwordOk: {
    ...typography.caption,
    color: colors.success,
    marginBottom: spacing.sm,
  },
  editForm: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: radius.pill,
    gap: 8,
  },
  cancelBtn: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.mutedink,
  },
  saveBtn: {
    backgroundColor: colors.action,
  },
  actionBtnDisabled: {
    opacity: 0.5,
  },
  cancelText: {
    ...typography.body,
    fontFamily: fonts.medium,
    color: colors.subink,
  },
  saveText: {
    ...typography.body,
    fontFamily: fonts.medium,
    color: '#FFF',
  },
});
