import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, FlatList, RefreshControl, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Screen } from '../../src/components/PhoneFrame';
import { ScreenHeader, LoadingCards, EmptyState, GlassInput } from '../../src/components/ui-kit';
import { CaseCard, Chips } from '../../src/components/admin-kit';
import { colors, spacing } from '../../src/constants/theme';
import { useAuth } from '../../src/store/AuthContext';
import { canManage } from '../../src/lib/roles';
import { getCases, type Case } from '../../src/services/adminService';
import type { ComplaintStatus } from '../../src/types';

type Filter = 'ALL' | ComplaintStatus;
const FILTERS: { label: string; value: Filter }[] = [
  { label: 'All', value: 'ALL' },
  { label: 'New', value: 'SUBMITTED' },
  { label: 'In review', value: 'UNDER_REVIEW' },
  { label: 'Investigating', value: 'INVESTIGATING' },
  { label: 'Needs info', value: 'MORE_INFO_REQUESTED' },
  { label: 'Resolved', value: 'RESOLVED' },
  { label: 'Closed', value: 'CLOSED' },
];
const PAGE_SIZE = 20;

export default function CasesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ status?: string }>();
  const validParam = (v?: string) => (v && FILTERS.some(f => f.value === v) ? (v as Filter) : null);
  const [filter, setFilter] = useState<Filter>(() => validParam(params.status) ?? 'ALL');
  const [seenParam, setSeenParam] = useState(params.status);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Case[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);

  // A stat tile on Home can open this (already mounted) tab pre-filtered.
  if (params.status !== seenParam) {
    setSeenParam(params.status);
    const next = validParam(params.status);
    if (next && next !== filter) { setLoading(true); setFilter(next); }
  }

  // Forget the request once applied, so tapping the same tile again applies it again.
  useFocusEffect(useCallback(() => { if (params.status) router.setParams({ status: undefined }); }, [params.status, router]));

  // Debounce typing so each keystroke doesn't hit the API.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async (refresh = false) => {
    const current = ++request.current;
    if (refresh) setRefreshing(true);
    try {
      const data = await getCases({ page: 1, pageSize: PAGE_SIZE, status: filter === 'ALL' ? undefined : filter, search: query || undefined });
      if (current !== request.current) return;
      setItems(data.items); setTotal(data.total); setPage(1); setError(false);
    } catch {
      if (current === request.current) setError(true);
    } finally {
      if (current === request.current) { setLoading(false); setRefreshing(false); }
    }
  }, [filter, query]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const loadMore = async () => {
    if (loadingMore || refreshing || loading || items.length >= total) return;
    setLoadingMore(true);
    const current = request.current;
    try {
      const data = await getCases({ page: page + 1, pageSize: PAGE_SIZE, status: filter === 'ALL' ? undefined : filter, search: query || undefined });
      if (current !== request.current) return;
      setItems(prev => [...prev, ...data.items]); setPage(page + 1);
    } catch { /* keep what we have; pull to refresh retries */ } finally { setLoadingMore(false); }
  };

  return (
    <Screen padded>
      <FlatList
        data={loading || error ? [] : items}
        keyExtractor={c => c.id}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: spacing.xxl }}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.primary} />}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View style={styles.head}>
            <ScreenHeader title="Cases" subtitle={canManage(user?.role) ? 'Every report and SOS in your organization' : 'SOS alerts and cases assigned to you'} />
            <GlassInput label="Search" placeholder="Case code, place or details" value={search} onChangeText={setSearch} autoCapitalize="none" returnKeyType="search" />
            <Chips options={FILTERS} value={filter} onChange={v => { if (v === filter) return; setLoading(true); setFilter(v); }} />
          </View>
        }
        ListEmptyComponent={loading ? <LoadingCards /> : error
          ? <EmptyState title="Cases could not load" message="Check your connection and try again." onRetry={() => void load(true)} />
          : <EmptyState title={query || filter !== 'ALL' ? 'No matching cases' : 'No cases yet'} message={query || filter !== 'ALL' ? 'Try another filter or search.' : 'Reports and SOS alerts from members will appear here.'} />}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.lg }} /> : null}
        renderItem={({ item }) => <CaseCard item={item} onPress={() => router.push(`/admin/case/${item.id}` as any)} />}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { marginBottom: spacing.lg },
});
