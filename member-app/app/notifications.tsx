import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Pressable, FlatList, RefreshControl, ActivityIndicator } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Screen } from '../src/components/PhoneFrame';
import { Glass, ScreenHeader } from '../src/components/ui-kit';
import { colors, spacing, typography } from '../src/constants/theme';
import { useAuth } from '../src/store/AuthContext';
import { caseHref, homeFor, isOperator } from '../src/lib/roles';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  type AppNotification,
} from '../src/services/notificationsService';

export default function NotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback((isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    getNotifications({ pageSize: 50 })
      .then((data) => setItems(data.items))
      .catch(() => {})
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const handlePress = async (notification: AppNotification) => {
    if (!notification.isRead) {
      setItems((prev) => prev.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n)));
      try {
        await markNotificationRead(notification.id);
      } catch {
        // best-effort — a manual refresh will resync
      }
    }
    const complaintId = notification.data?.complaintId as string | undefined;
    if (complaintId) router.push(caseHref(user?.role, complaintId) as any);
  };

  const handleMarkAllRead = async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    try {
      await markAllNotificationsRead();
    } catch {
      load();
    }
  };

  const hasUnread = items.some((n) => !n.isRead);

  return (
    <Screen padded>
      <FlatList
        data={loading ? [] : items}
        keyExtractor={(n) => n.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.primary} />}
        ListHeaderComponent={
          <>
            <ScreenHeader title="Notifications" subtitle={isOperator(user?.role) ? 'New cases, SOS alerts and replies' : 'Updates on your reports'} back={homeFor(user?.role)} />
            {hasUnread && (
              <Pressable accessibilityRole="button" onPress={handleMarkAllRead} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end' }}>
                <Text style={styles.markAll}>Mark all as read</Text>
              </Pressable>
            )}
          </>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.primary} style={styles.loading} />
          ) : (
            <Glass style={styles.emptyCard}>
              <Text style={styles.emptyText}>
                Nothing yet. You will see updates here when your reports change status.
              </Text>
            </Glass>
          )
        }
        renderItem={({ item: n }) => (
          <Pressable accessibilityRole="button" onPress={() => handlePress(n)} style={styles.cardWrap}>
            <Glass style={n.isRead ? styles.card : [styles.card, styles.cardUnread]}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>{n.title}</Text>
                {!n.isRead && <View style={styles.unreadDot} />}
              </View>
              <Text style={styles.cardBody}>{n.body}</Text>
              <Text style={styles.cardDate}>{new Date(n.createdAt).toLocaleString()}</Text>
            </Glass>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: {
    paddingBottom: spacing.xxl,
  },
  markAll: {
    ...typography.caption,
    color: colors.primary,
    textAlign: 'right',
    marginBottom: spacing.md,
  },
  loading: {
    marginTop: spacing.xxl,
  },
  emptyCard: {
    padding: spacing.lg,
  },
  emptyText: {
    ...typography.body,
    fontSize: 13,
    color: colors.mutedink,
    lineHeight: 20,
  },
  cardWrap: {
    marginBottom: spacing.md,
  },
  card: {
    padding: spacing.lg,
  },
  cardUnread: {
    borderColor: colors.primary,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    ...typography.h3,
    color: colors.ink,
    flex: 1,
    marginRight: spacing.sm,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  cardBody: {
    ...typography.body,
    fontSize: 13,
    color: colors.subink,
    marginTop: spacing.xs,
    lineHeight: 20,
  },
  cardDate: {
    ...typography.caption,
    color: colors.mutedink,
    marginTop: spacing.sm,
  },
});
