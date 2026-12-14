import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Share, Pressable, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { UserPlus, Share2, Copy, Check, Clock, ShieldCheck } from 'lucide-react-native';
import { Screen } from '../src/components/PhoneFrame';
import { Glass, ScreenHeader, LoadingCards, EmptyState } from '../src/components/ui-kit';
import { Button, adminStyles } from '../src/components/admin-kit';
import { colors, radius, spacing, typography } from '../src/constants/theme';
import { confirmAsync } from '../src/utils/confirm';
import { errorMessage } from '../src/services/adminService';
import {
  getMyContacts, inviteContact, inviteShareMessage, removeContact, MAX_TRUSTED_CONTACTS, type TrustedContact,
} from '../src/services/trustedContactsService';

export default function TrustedContactsScreen() {
  const [items, setItems] = useState<TrustedContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [code, setCode] = useState<{ id: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true);
    try { setItems(await getMyContacts()); setLoadError(false); }
    catch { setLoadError(true); }
    finally { setLoading(false); setRefreshing(false); }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const invite = async () => {
    setInviting(true); setError(null);
    try { const r = await inviteContact(); setCode({ id: r.id, code: r.code }); await load(); }
    catch (err) { setError(errorMessage(err, 'Could not create an invite.')); }
    finally { setInviting(false); }
  };

  const remove = async (c: TrustedContact) => {
    const who = c.name ?? c.email ?? 'this invite';
    const ok = await confirmAsync({
      title: c.status === 'PENDING' ? 'Cancel this invite?' : `Remove ${who}?`,
      message: c.status === 'PENDING' ? 'The code stops working.' : 'They will no longer be alerted when you press SOS.',
      confirmLabel: c.status === 'PENDING' ? 'Cancel invite' : 'Remove',
      destructive: true,
    });
    if (!ok) return;
    try {
      await removeContact(c.id);
      if (code?.id === c.id) setCode(null);
      await load();
    }
    catch (err) { setError(errorMessage(err, 'Could not remove them.')); }
  };

  const copy = async () => {
    if (!code) return;
    await Clipboard.setStringAsync(code.code);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  const full = items.length >= MAX_TRUSTED_CONTACTS;

  return (
    <Screen padded>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={adminStyles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}>
        <ScreenHeader title="Trusted contacts" subtitle="Alerted only when you press SOS" back="/(tabs)/profile" />

        <Glass style={{ gap: spacing.sm }}>
          <View style={styles.row}>
            <ShieldCheck size={20} color={colors.primaryInk} />
            <Text style={[adminStyles.cardTitle, { flex: 1 }]}>How it works</Text>
          </View>
          <Text style={adminStyles.caption}>
            Family or friends you trust get an alert with your live location the moment you press SOS. They never see your
            other reports. They need the Sayaa app and an account. Up to {MAX_TRUSTED_CONTACTS} people.
          </Text>
        </Glass>

        {code ? (
          <Glass style={{ gap: spacing.md, borderColor: colors.success }}>
            <Text style={adminStyles.cardTitle}>Send this code to them</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Invite code ${code.code}. Tap to copy`} onPress={copy} style={styles.codeBox}>
              <Text style={styles.code} selectable>{code.code}</Text>
              {copied ? <Check size={20} color={colors.success} /> : <Copy size={20} color={colors.primaryInk} />}
            </Pressable>
            <Text style={adminStyles.caption}>They enter it in Profile → People I protect. It works once and expires in 7 days.</Text>
            <Button label="Share invite" icon={<Share2 size={18} color="#FFFFFF" />} onPress={() => { Share.share({ message: inviteShareMessage(code.code) }).catch(() => {}); }} />
            <Button tone="ghost" label="Done" onPress={() => setCode(null)} />
          </Glass>
        ) : (
          <Button
            label={full ? `You have ${MAX_TRUSTED_CONTACTS} contacts` : 'Invite a trusted contact'}
            icon={<UserPlus size={18} color="#FFFFFF" />}
            onPress={invite}
            loading={inviting}
            disabled={full}
          />
        )}
        {error && <Text style={adminStyles.error}>{error}</Text>}

        {loading ? <LoadingCards /> : loadError ? (
          <EmptyState title="Could not load your contacts" message="Check your connection and try again." onRetry={() => void load(true)} />
        ) : items.length === 0 ? (
          <EmptyState title="No trusted contacts yet" message="Invite a parent, partner or friend so someone close to you hears about an emergency right away." />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {items.map((c) => (
              <View key={c.id} style={styles.card}>
                <View style={styles.avatar}>
                  {c.status === 'PENDING'
                    ? <Clock size={18} color={colors.mutedink} />
                    : <Text style={styles.avatarText}>{(c.name ?? c.email ?? '?').slice(0, 1).toUpperCase()}</Text>}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.name} numberOfLines={1}>{c.status === 'PENDING' ? 'Invite not used yet' : c.name ?? c.email}</Text>
                  <Text style={adminStyles.caption} numberOfLines={1}>
                    {c.status === 'PENDING'
                      ? `Expires ${new Date(c.expiresAt!).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
                      : c.email}
                  </Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => remove(c)} hitSlop={8} style={styles.remove}>
                  <Text style={styles.removeText}>{c.status === 'PENDING' ? 'Cancel' : 'Remove'}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  codeBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.primaryTint, borderRadius: radius.lg, padding: spacing.lg },
  code: { fontFamily: 'Inter_600SemiBold', fontSize: 24, letterSpacing: 4, color: colors.primaryInk },
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md, minHeight: 64 },
  avatar: { width: 40, height: 40, borderRadius: 14, backgroundColor: colors.primaryTint, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, color: colors.primaryInk },
  name: { ...typography.label, fontSize: 15, color: colors.ink },
  remove: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.sm },
  removeText: { ...typography.label, fontSize: 13, color: colors.error },
});
