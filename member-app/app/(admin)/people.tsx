import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl, Pressable, Share } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { ChevronRight, UserPlus, Share2, KeyRound, Power } from 'lucide-react-native';
import { Screen } from '../../src/components/PhoneFrame';
import { Glass, ScreenHeader, LoadingCards, EmptyState, GlassInput } from '../../src/components/ui-kit';
import { Button, Chips, Segmented, adminStyles } from '../../src/components/admin-kit';
import { colors, radius, spacing, typography, fonts } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { isOwner } from '../../src/lib/roles';
import { confirmAsync } from '../../src/utils/confirm';
import { createTeamMember, errorMessage, getOrgMembers, getTeam, resetTeamMemberPassword, setTeamMemberActive, type OrgMember, type TeamMember } from '../../src/services/adminService';

type Tab = 'members' | 'team';

function generatePassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 12; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export default function PeopleScreen() {
  const [tab, setTab] = useState<Tab>('members');
  return (
    <Screen padded>
      {tab === 'members' ? <MembersList tab={tab} setTab={setTab} /> : <TeamList tab={tab} setTab={setTab} />}
    </Screen>
  );
}

function Header({ tab, setTab, subtitle }: { tab: Tab; setTab: (t: Tab) => void; subtitle: string }) {
  return (
    <View style={{ marginBottom: spacing.lg, gap: spacing.lg }}>
      <ScreenHeader title="People" subtitle={subtitle} />
      <View style={{ marginTop: -spacing.lg }}>
        <Segmented options={[{ label: 'Members', value: 'members' }, { label: 'Team', value: 'team' }]} value={tab} onChange={setTab} />
      </View>
    </View>
  );
}

function MembersList({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'NEEDED'>('ALL');
  const [items, setItems] = useState<OrgMember[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);

  useEffect(() => { const t = setTimeout(() => setQuery(search.trim()), 350); return () => clearTimeout(t); }, [search]);

  const load = useCallback(async (refresh = false) => {
    const current = ++request.current;
    if (refresh) setRefreshing(true);
    try {
      const data = await getOrgMembers({ pageSize: 50, search: query || undefined, parentPermission: filter === 'NEEDED' ? 'NEEDED' : undefined });
      if (current !== request.current) return;
      setItems(data.items); setTotal(data.total); setError(false);
    } catch { if (current === request.current) setError(true); }
    finally { if (current === request.current) { setLoading(false); setRefreshing(false); } }
  }, [query, filter]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <FlatList
      data={loading || error ? [] : items}
      keyExtractor={m => m.id}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
      ListHeaderComponent={<>
        <Header tab={tab} setTab={setTab} subtitle={loading ? 'People protected by your organization' : filter === 'NEEDED' ? `${total} waiting for permission` : `${total} ${total === 1 ? 'member' : 'members'} joined`} />
        <GlassInput label="Search members" placeholder="Name, ID or phone" value={search} onChangeText={setSearch} autoCapitalize="none" />
        <View style={{ marginBottom: spacing.lg }}>
          <Chips options={[{ label: 'Everyone', value: 'ALL' }, { label: "Needs parent's permission", value: 'NEEDED' }]} value={filter} onChange={setFilter} />
        </View>
      </>}
      ListEmptyComponent={loading ? <LoadingCards /> : error
        ? <EmptyState title="Members could not load" message="Check your connection and try again." onRetry={() => void load(true)} />
        : <EmptyState title={query ? 'No one matches' : filter === 'NEEDED' ? 'Nobody is waiting' : 'No members yet'} message={query ? 'Try a different name or number.' : filter === 'NEEDED' ? 'Members under 18 appear here until you confirm a parent\'s permission.' : 'Share your join code from Home. Members appear here as soon as they sign up.'} />}
      renderItem={({ item }) => (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/admin/member/${item.id}` as any)} style={({ pressed }) => [styles.card, styles.row, pressed && { opacity: 0.75 }]}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{item.name.slice(0, 1).toUpperCase()}</Text></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
            <Text style={adminStyles.caption} numberOfLines={1}>{[item.memberNumber, item.department, item.user?.email].filter(Boolean).join(' · ')}</Text>
            {item.parentPermission === 'NEEDED' && <Text style={styles.waiting}>Needs parent&apos;s permission</Text>}
          </View>
          <ChevronRight size={18} color={colors.mutedink} />
        </Pressable>
      )}
    />
  );
}

function TeamList({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const { user } = useAuth();
  const owner = isOwner(user?.role);
  const [items, setItems] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<SignInDetails | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    try { const data = await getTeam({ pageSize: 100 }); setItems(data.items); setError(false); }
    catch { setError(true); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const toggle = async (m: TeamMember) => {
    const turningOff = m.user.isActive;
    if (turningOff && !(await confirmAsync({ title: `Turn off access for ${m.name}?`, message: 'They will be signed out and can no longer see cases. You can turn access back on later.', confirmLabel: 'Turn off', destructive: true }))) return;
    setBusy(m.id); setActionError(null);
    try { await setTeamMemberActive(m.id, !turningOff); setOpenId(null); await load(); }
    catch (err) { setActionError(errorMessage(err, 'Could not change their access.')); }
    finally { setBusy(null); }
  };

  const resetPassword = async (m: TeamMember) => {
    const ok = await confirmAsync({
      title: `Reset password for ${m.name}?`,
      message: 'Their current password stops working right away. You will get a new one to share with them.',
      confirmLabel: 'Reset password',
      destructive: true,
    });
    if (!ok) return;
    setBusy(m.id); setActionError(null);
    const password = generatePassword();
    try {
      await resetTeamMemberPassword(m.id, password);
      setOpenId(null);
      setCreated({ name: m.name, email: m.user.email, password, kind: 'reset' });
    } catch (err) { setActionError(errorMessage(err, 'Could not reset their password.')); }
    finally { setBusy(null); }
  };

  return (
    <FlatList
      data={loading || error ? [] : items}
      keyExtractor={m => m.id}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
      ListHeaderComponent={<>
        <Header tab={tab} setTab={setTab} subtitle="Who can see and handle cases" />
        {created ? <CreatedCard info={created} onDone={() => setCreated(null)} />
          : adding ? <AddStaffForm owner={owner} onCancel={() => setAdding(false)} onCreated={info => { setAdding(false); setCreated({ ...info, kind: 'added' }); void load(); }} />
          : <Button label="Add team member" icon={<UserPlus size={18} color="#FFFFFF" />} onPress={() => setAdding(true)} style={{ marginBottom: spacing.lg }} />}
      </>}
      ListEmptyComponent={loading ? <LoadingCards /> : error
        ? <EmptyState title="Team could not load" message="Check your connection and try again." onRetry={() => void load(true)} />
        : <EmptyState title="Just you for now" message="Add staff so SOS alerts and cases reach more than one person." />}
      renderItem={({ item }) => {
        const self = item.user.id === user?.id;
        // Same rule as the server: owners manage admins and staff, admins manage staff; never yourself or the owner.
        const canManageRow = !self && item.orgRole !== 'OWNER' && (owner || item.orgRole === 'STAFF');
        const open = canManageRow && openId === item.id;
        return (
          <View style={[styles.card, !item.user.isActive && { opacity: 0.6 }]}>
            <Pressable
              accessibilityRole={canManageRow ? 'button' : undefined}
              accessibilityState={canManageRow ? { expanded: open } : undefined}
              accessibilityHint={canManageRow ? 'Shows actions for this person' : undefined}
              disabled={!canManageRow}
              onPress={() => { setActionError(null); setOpenId(open ? null : item.id); }}
              style={styles.row}
            >
              <View style={styles.avatar}><Text style={styles.avatarText}>{item.name.slice(0, 1).toUpperCase()}</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.name} numberOfLines={1}>{item.name}{self ? ' (you)' : ''}</Text>
                <Text style={adminStyles.caption} numberOfLines={1}>{item.orgRole === 'OWNER' ? 'Owner' : item.orgRole === 'ADMIN' ? 'Admin' : 'Staff'} · {item.user.isActive ? item.user.email : 'Access turned off'}</Text>
              </View>
              {canManageRow && <ChevronRight size={18} color={colors.mutedink} style={open ? { transform: [{ rotate: '90deg' }] } : undefined} />}
            </Pressable>
            {open && (
              <View style={styles.actions}>
                {actionError && <Text style={adminStyles.error}>{actionError}</Text>}
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  {item.user.isActive && (
                    <Button tone="ghost" label="Reset password" icon={<KeyRound size={16} color={colors.primaryInk} />} onPress={() => resetPassword(item)} loading={busy === item.id} style={{ flex: 1 }} />
                  )}
                  <Button
                    tone={item.user.isActive ? 'danger' : 'ghost'}
                    label={item.user.isActive ? 'Turn off' : 'Turn on access'}
                    icon={<Power size={16} color={item.user.isActive ? colors.error : colors.primaryInk} />}
                    onPress={() => toggle(item)}
                    disabled={busy === item.id}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            )}
          </View>
        );
      }}
    />
  );
}

function AddStaffForm({ owner, onCancel, onCreated }: { owner: boolean; onCancel: () => void; onCreated: (info: { name: string; email: string; password: string }) => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<'STAFF' | 'ADMIN'>('STAFF');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = name.trim().length > 1 && /\S+@\S+\.\S+/.test(email.trim());

  const save = async () => {
    if (!valid) return;
    setSaving(true); setError(null);
    const password = generatePassword();
    try {
      await createTeamMember({ name: name.trim(), email: email.trim().toLowerCase(), phone: phone.trim() || undefined, password, orgRole: role });
      onCreated({ name: name.trim(), email: email.trim().toLowerCase(), password });
    } catch (err) { setError(errorMessage(err, 'Could not add this person.')); }
    finally { setSaving(false); }
  };

  return (
    <Glass style={{ marginBottom: spacing.lg, gap: spacing.xs }}>
      <Text style={[adminStyles.cardTitle, { marginBottom: spacing.md }]}>Add team member</Text>
      <GlassInput label="Full name" value={name} onChangeText={setName} placeholder="Priya Sharma" />
      <GlassInput label="Work email" value={email} onChangeText={setEmail} placeholder="priya@organization.com" autoCapitalize="none" keyboardType="email-address" />
      <GlassInput label="Phone (optional)" value={phone} onChangeText={setPhone} placeholder="9876543210" keyboardType="phone-pad" />
      {owner && (
        <View style={{ gap: spacing.sm, marginBottom: spacing.md }}>
          <Text style={adminStyles.caption}>Role</Text>
          <Segmented options={[{ label: 'Staff: handles cases', value: 'STAFF' }, { label: 'Admin: manages all', value: 'ADMIN' }]} value={role} onChange={setRole} />
        </View>
      )}
      <Text style={[adminStyles.caption, { marginBottom: spacing.md }]}>We create a password for them. You will see it once, so share it with them right away.</Text>
      {error && <Text style={[adminStyles.error, { marginBottom: spacing.sm }]}>{error}</Text>}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button tone="ghost" label="Cancel" onPress={onCancel} style={{ flex: 1 }} />
        <Button label="Add" onPress={save} loading={saving} disabled={!valid} style={{ flex: 1 }} />
      </View>
    </Glass>
  );
}

type SignInDetails = { name: string; email: string; password: string; kind: 'added' | 'reset' };

function CreatedCard({ info, onDone }: { info: SignInDetails; onDone: () => void }) {
  const first = info.name.split(' ')[0];
  const intro = info.kind === 'reset'
    ? `Hi ${first}, your Sayaa password has been reset.`
    : `Hi ${first}, you've been added to our team on Sayaa.`;
  const message = `${intro}\n\nSign in with:\nEmail: ${info.email}\nPassword: ${info.password}\n\nPlease change your password after signing in (More → Change password).`;
  return (
    <Glass style={{ marginBottom: spacing.lg, gap: spacing.md, borderColor: colors.success }}>
      <Text style={adminStyles.cardTitle}>{info.kind === 'reset' ? `New password for ${info.name}` : `${info.name} is on the team`}</Text>
      <Text style={adminStyles.caption}>Share these sign-in details now. The password won&apos;t be shown again.</Text>
      <View style={styles.creds}>
        <Text style={adminStyles.caption}>Email</Text>
        <Text style={styles.credValue} selectable>{info.email}</Text>
        <Text style={[adminStyles.caption, { marginTop: spacing.sm }]}>Password</Text>
        <Text style={styles.credValue} selectable>{info.password}</Text>
      </View>
      <Button label="Share sign-in details" icon={<Share2 size={18} color="#FFFFFF" />} onPress={() => { Share.share({ message }).catch(() => {}); }} />
      <Button tone="ghost" label="Done" onPress={onDone} />
    </Glass>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.edge, borderRadius: radius.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 64 },
  actions: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.primaryInk },
  name: { ...typography.label, fontSize: 16, color: colors.ink },
  waiting: { ...typography.caption, fontFamily: fonts.medium, color: colors.warning },
  creds: { backgroundColor: colors.neutralTint, borderRadius: radius.md, padding: spacing.md },
  credValue: { fontFamily: fonts.medium, fontSize: 16, color: colors.ink },
});
