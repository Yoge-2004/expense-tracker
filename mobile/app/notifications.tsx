/**
 * @file notifications.tsx
 * @description Redesigned Notifications hub with Inbox | Preferences tabs, semantic type badges,
 * chronological grouping (Today / Yesterday / Earlier), filter pills, tactile swipe-to-dismiss,
 * rich empty states, and grouped preference cards using the shared single-accent UI kit.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  PanResponder,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowSizeClass } from '../hooks/useWindowSizeClass';
import { ThemedText as Text } from '../components/ThemedText';
import {
  AppButton,
  AppChip,
  LuxurySwitch,
  PressScale,
  SignaturePulseMark,
  SyncStatusRibbon,
} from '../components/ui';
import { AnimatedUnderlineTabs } from '../components/AnimatedUnderlineTabs';
import { AmbientAura } from '../components/AmbientAura';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { useUpdate } from '../context/UpdateContext';
import { apiRequest, ApiError } from '../services/api';
import { APP_UPDATE_ROUTE } from '../services/appUpdate';
import { getNotificationSoundEnabled, setNotificationSoundEnabled } from '../services/notifications';
import { Colors, ensureColorContrast, radius, spacing, type ThemeColors } from '../constants/theme';
import { formatNotificationTime, parseNotificationDate } from '../utils/notificationDate';

interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  route?: string | null;
  read: boolean;
  createdAt: string;
}

interface Preference {
  type: string;
  label: string;
  description: string;
  enabled: boolean;
  locked: boolean;
}

type InboxTab = 'inbox' | 'preferences';
type InboxFilter = 'ALL' | 'UNREAD' | 'MONEY' | 'UPDATES';

interface TypeVisualMeta {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  toneKey: 'warning' | 'danger' | 'primary' | 'success' | 'accent' | 'highlight';
}

const TYPE_META: Record<string, TypeVisualMeta> = {
  BUDGET_WARNING: { icon: 'pie-chart-outline', label: 'Budget', toneKey: 'warning' },
  BUDGET_EXCEEDED: { icon: 'alert-circle-outline', label: 'Budget limit', toneKey: 'danger' },
  SUBSCRIPTION_DUE: { icon: 'repeat-outline', label: 'Bill', toneKey: 'accent' },
  GOAL_MILESTONE: { icon: 'flag-outline', label: 'Goal', toneKey: 'success' },
  LARGE_EXPENSE: { icon: 'trending-up-outline', label: 'Spending', toneKey: 'danger' },
  WEEKLY_DIGEST: { icon: 'bar-chart-outline', label: 'Weekly recap', toneKey: 'primary' },
  APP_UPDATE: { icon: 'sparkles-outline', label: 'App update', toneKey: 'highlight' },
  SYSTEM: { icon: 'shield-checkmark-outline', label: 'Account', toneKey: 'primary' },
};

const DEFAULT_META: TypeVisualMeta = {
  icon: 'notifications-outline',
  label: 'Notice',
  toneKey: 'primary',
};

const MONEY_TYPES = new Set([
  'BUDGET_WARNING',
  'BUDGET_EXCEEDED',
  'SUBSCRIPTION_DUE',
  'GOAL_MILESTONE',
  'LARGE_EXPENSE',
  'WEEKLY_DIGEST',
]);

const ROUTES: Record<string, Href> = {
  budgets: '/(tabs)',
  goals: '/(tabs)',
  dashboard: '/(tabs)',
  subscriptions: '/(tabs)/subscriptions',
};

function getMeta(type: string): TypeVisualMeta {
  return TYPE_META[(type || '').toUpperCase()] || DEFAULT_META;
}

function getBucketLabel(createdAt: string): string {
  const dt = parseNotificationDate(createdAt);
  if (Number.isNaN(dt.getTime())) return 'Earlier';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfItem = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfItem) / 86_400_000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return 'This week';
  return 'Earlier';
}

interface SwipeableItemProps {
  item: NotificationItem;
  theme: ThemeColors;
  onOpen: (item: NotificationItem) => void;
  onClear: (id: number) => void;
}

const SwipeableNotificationItem: React.FC<SwipeableItemProps> = React.memo(({
  item,
  theme: c,
  onOpen,
  onClear,
}) => {
  const [pan] = useState(() => new Animated.ValueXY());
  const meta = getMeta(item.type);
  const toneColor = c[meta.toneKey];
  const cardBg = item.read ? c.card : c.cardTotalBg;
  const toneInk = ensureColorContrast(toneColor, cardBg, 4.5);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 14 && Math.abs(gs.dy) < 12,
        onPanResponderMove: (_, gs) => {
          pan.x.setValue(gs.dx);
        },
        onPanResponderRelease: (_, gs) => {
          if (Math.abs(gs.dx) > 90) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            Animated.timing(pan.x, {
              toValue: gs.dx > 0 ? 450 : -450,
              duration: 180,
              useNativeDriver: true,
            }).start(() => onClear(item.id));
          } else {
            Animated.spring(pan.x, {
              toValue: 0,
              friction: 7,
              tension: 50,
              useNativeDriver: true,
            }).start();
          }
        },
      }),
    [item.id, onClear, pan.x]
  );

  const bgOpacity = pan.x.interpolate({
    inputRange: [-60, -15, 0, 15, 60],
    outputRange: [1, 0.3, 0, 0.3, 1],
    extrapolate: 'clamp',
  });

  const leftActionOpacity = pan.x.interpolate({
    inputRange: [0, 22, 68],
    outputRange: [0, 0.4, 1],
    extrapolate: 'clamp',
  });

  const rightActionOpacity = pan.x.interpolate({
    inputRange: [-68, -22, 0],
    outputRange: [1, 0.4, 0],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.swipeContainer}>
      <Animated.View style={[styles.swipeBackground, { backgroundColor: c.danger, opacity: bgOpacity }]}>
        <Animated.View style={[styles.swipeAction, { opacity: leftActionOpacity }]}>
          <Ionicons name="checkmark-done-outline" size={18} color={c.onDanger} />
          <Text style={[styles.swipeActionText, { color: c.onDanger }]}>Dismiss</Text>
        </Animated.View>
        <Animated.View style={[styles.swipeAction, { opacity: rightActionOpacity }]}>
          <Text style={[styles.swipeActionText, { color: c.onDanger }]}>Dismiss</Text>
          <Ionicons name="trash-outline" size={17} color={c.onDanger} />
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={[
          styles.itemCard,
          { backgroundColor: cardBg, transform: [{ translateX: pan.x }] },
        ]}
        {...panResponder.panHandlers}
      >
        {!item.read && (
          <View style={[styles.unreadRail, { backgroundColor: c.primary }]} />
        )}

        <PressScale
          haptic="light"
          scaleTo={0.985}
          onPress={() => onOpen(item)}
          style={styles.itemPressable}
          accessibilityLabel={`${meta.label}: ${item.title}. ${item.body}`}
        >
          <View style={[styles.typeBadge, { backgroundColor: toneColor + '22' }]}>
            <Ionicons name={meta.icon} size={19} color={toneInk} />
          </View>

          <View style={styles.itemContent}>
            <View style={styles.metaRow}>
              <Text style={[styles.categoryLabel, { color: toneInk }]} numberOfLines={1}>
                {meta.label}
              </Text>
              <View style={styles.timeGroup}>
                <Text numeric style={[styles.itemTime, { color: c.textMuted }]}>
                  {formatNotificationTime(item.createdAt)}
                </Text>
                {!item.read && (
                  <View style={[styles.unreadDot, { backgroundColor: c.primary }]} />
                )}
              </View>
            </View>

            <Text
              style={[
                styles.itemTitle,
                { color: c.text, fontWeight: item.read ? '600' : '700' },
              ]}
            >
              {item.title}
            </Text>

            <Text style={[styles.itemBody, { color: c.textMuted }]}>
              {item.body}
            </Text>
          </View>
        </PressScale>
      </Animated.View>
    </View>
  );
});
SwipeableNotificationItem.displayName = 'SwipeableNotificationItem';

/** In-app notification inbox displaying budget alerts, bill reminders, goal milestones, and update notices. */
export default function NotificationsScreen() {
  const { userId, theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const { openPrompt } = useUpdate();
  const insets = useSafeAreaInsets();
  const { contentPadding, isAtLeastMedium, isAtLeastExpanded } = useWindowSizeClass();
  const c = themeColors || Colors[theme];
  const contentMaxWidth = isAtLeastExpanded ? 780 : isAtLeastMedium ? 680 : undefined;
  const horizontalPad = {
    paddingLeft: Math.max(contentPadding, insets.left),
    paddingRight: Math.max(contentPadding, insets.right),
  };
  const centeredColumn = contentMaxWidth
    ? { maxWidth: contentMaxWidth, width: '100%' as const, alignSelf: 'center' as const }
    : undefined;

  const [tab, setTab] = useState<InboxTab>('inbox');
  const [filter, setFilter] = useState<InboxFilter>('ALL');
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [prefs, setPrefs] = useState<Preference[]>([]);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const base = `/notifications/user/${userId}`;

  useEffect(() => {
    void getNotificationSoundEnabled().then(setSoundEnabled).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const [inbox, preferences] = await Promise.all([
        apiRequest<{ items?: NotificationItem[]; unreadCount?: number }>(`${base}?limit=50`),
        apiRequest<Preference[]>(`${base}/preferences`),
      ]);
      setItems(inbox?.items ?? []);
      setUnread(inbox?.unreadCount ?? 0);
      setPrefs(Array.isArray(preferences) ? preferences : []);
    } catch {
      // Keep current view; pull to refresh tries again.
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId, base]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const handleToggleSound = async (val: boolean) => {
    Haptics.selectionAsync().catch(() => {});
    setSoundEnabled(val);
    await setNotificationSoundEnabled(val);
  };

  const markRead = async (ids: number[]) => {
    try {
      await apiRequest(`${base}/read`, { method: 'POST', body: JSON.stringify({ ids }) });
    } catch {
      // Next refresh reconciles state.
    }
    void load();
  };

  const clearNotification = useCallback(async (id: number) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target && !target.read) setUnread((u) => Math.max(0, u - 1));
      return prev.filter((i) => i.id !== id);
    });
    try {
      await apiRequest(`${base}/${id}`, { method: 'DELETE' });
    } catch {
      // Offline fallback; next refresh reconciles.
    }
  }, [base]);

  const clearAllNotifications = () => {
    showAlert(
      'Clear inbox?',
      'All saved notifications will be removed from your inbox.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear all',
          style: 'destructive',
          onPress: async () => {
            setItems([]);
            setUnread(0);
            try {
              await apiRequest(base, { method: 'DELETE' });
            } catch {
              // Offline fallback
            }
            void load();
          },
        },
      ],
      'destructive'
    );
  };

  const open = useCallback(async (item: NotificationItem) => {
    if (!item.read) await markRead([item.id]);
    if (item.route === APP_UPDATE_ROUTE) {
      openPrompt();
      return;
    }
    const target = item.route ? ROUTES[item.route] : undefined;
    if (target) router.replace(target);
  }, [openPrompt, router, markRead]);

  const togglePreference = async (type: string, enabled: boolean) => {
    const next = prefs.map((p) => (p.type === type ? { ...p, enabled } : p));
    setPrefs(next);
    try {
      await apiRequest(`${base}/preferences`, {
        method: 'PUT',
        body: JSON.stringify({ disabledTypes: next.filter((p) => !p.enabled).map((p) => p.type) }),
      });
    } catch (e) {
      showAlert('Could not save', e instanceof ApiError ? e.message : 'Check your connection and try again.', undefined, 'error');
      void load();
    }
  };

  const sendTest = async () => {
    try {
      await apiRequest(`${base}/test`, { method: 'POST' });
      showAlert('Test alert sent', 'It should appear here and in your notification tray shortly.', undefined, 'success');
      void load();
    } catch (e) {
      showAlert('Could not send', e instanceof ApiError ? e.message : 'Check your connection and try again.', undefined, 'error');
    }
  };

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'UNREAD') return !item.read;
      if (filter === 'MONEY') return MONEY_TYPES.has((item.type || '').toUpperCase());
      if (filter === 'UPDATES') return !MONEY_TYPES.has((item.type || '').toUpperCase());
      return true;
    });
  }, [items, filter]);

  const sections = useMemo(() => {
    const order = ['Today', 'Yesterday', 'This week', 'Earlier'];
    const map = new Map<string, NotificationItem[]>();
    for (const item of filteredItems) {
      const bucket = getBucketLabel(item.createdAt);
      const list = map.get(bucket) || [];
      list.push(item);
      map.set(bucket, list);
    }
    return order
      .filter((key) => map.has(key))
      .map((title) => ({ title, data: map.get(title)! }));
  }, [filteredItems]);

  const tabs = useMemo(
    () => [
      { key: 'inbox' as const, label: 'Inbox', count: unread > 0 ? unread : undefined },
      { key: 'preferences' as const, label: 'Preferences' },
    ],
    [unread]
  );

  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);

  const emptyState = (
    <LinearGradient
      colors={[c.cardTotalBg, c.card]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.emptyCard}
    >
      <View style={[styles.emptyIconWrap, { backgroundColor: c.card }]}>
        <Ionicons
          name={filter === 'UNREAD' ? 'checkmark-done-outline' : 'notifications-off-outline'}
          size={26}
          color={primaryInk}
        />
      </View>
      <Text display style={[styles.emptyTitle, { color: c.text }]}>
        {filter === 'UNREAD' ? 'Nothing unread' : filter === 'ALL' ? 'All caught up' : 'Nothing here yet'}
      </Text>
      <Text style={[styles.emptySub, { color: c.textMuted }]}>
        {filter === 'ALL'
          ? 'Budget nudges, upcoming bills, and savings wins will appear here.'
          : 'Try switching back to All to see earlier updates.'}
      </Text>
      <AppButton
        colors={c}
        label={filter === 'ALL' ? 'Tune alert settings' : 'Show all'}
        variant="tonal"
        size="sm"
        onPress={() => (filter === 'ALL' ? setTab('preferences') : setFilter('ALL'))}
      />
    </LinearGradient>
  );

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + 8 }]}>
      <AmbientAura />

      {/* Header */}
      <View style={[styles.header, horizontalPad, centeredColumn]}>
        <PressScale
          haptic="light"
          scaleTo={0.92}
          onPress={() => router.back()}
          style={[styles.backBtn, { backgroundColor: c.card }]}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={19} color={primaryInk} />
        </PressScale>

        <View style={styles.headerText}>
          <Text display style={[styles.title, { color: c.text }]}>Notifications</Text>
          <Text style={[styles.subtitle, { color: c.textMuted }]} numeric>
            {unread > 0
              ? `${unread} unread update${unread === 1 ? '' : 's'}`
              : items.length > 0
                ? 'Everything read'
                : 'Quiet for now'}
          </Text>
        </View>

        {tab === 'inbox' && items.length > 0 && (
          <View style={styles.headerActions}>
            {unread > 0 && (
              <PressScale
                haptic="light"
                scaleTo={0.92}
                onPress={() => void markRead([])}
                style={[styles.headerActionBtn, { backgroundColor: c.cardTotalBg }]}
                accessibilityLabel="Mark all as read"
              >
                <Ionicons name="checkmark-done-outline" size={18} color={primaryInk} />
              </PressScale>
            )}
            <PressScale
              haptic="light"
              scaleTo={0.92}
              onPress={clearAllNotifications}
              style={[styles.headerActionBtn, { backgroundColor: c.card }]}
              accessibilityLabel="Clear all notifications"
            >
              <Ionicons name="trash-outline" size={17} color={dangerInk} />
            </PressScale>
          </View>
        )}
      </View>

      {/* Primary Segmented Switcher */}
      <View style={[styles.tabsWrap, horizontalPad, centeredColumn]}>
        <AnimatedUnderlineTabs
          tabs={tabs}
          activeKey={tab}
          onChange={(next) => {
            Haptics.selectionAsync().catch(() => {});
            setTab(next);
          }}
          colors={c}
        />
      </View>

      <SyncStatusRibbon
        refreshing={refreshing}
        colors={c}
        label="Checking updates…"
        doneLabel="Inbox updated"
      />

      {loading ? (
        <View style={styles.loadingWrap}>
          <SignaturePulseMark size="lg" color={c.primary} accentColor={c.accent} />
          <Text style={[styles.loadingText, { color: c.textMuted }]}>
            Loading your inbox…
          </Text>
        </View>
      ) : tab === 'inbox' ? (
        <SectionList
          sections={sections}
          keyExtractor={(item) => String(item.id)}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.listContent, horizontalPad, centeredColumn, { paddingBottom: insets.bottom + 36 }]}
          refreshControl={
            <RefreshControl
              refreshing={false}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
              tintColor="transparent"
              colors={['transparent']}
              progressBackgroundColor="transparent"
            />
          }
          ListHeaderComponent={
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {(
                [
                  { key: 'ALL', label: `All (${items.length})` },
                  { key: 'UNREAD', label: `Unread (${unread})` },
                  { key: 'MONEY', label: 'Money & bills' },
                  { key: 'UPDATES', label: 'App & account' },
                ] as { key: InboxFilter; label: string }[]
              ).map((chip) => (
                <AppChip
                  key={chip.key}
                  colors={c}
                  label={chip.label}
                  selected={filter === chip.key}
                  onPress={() => setFilter(chip.key)}
                />
              ))}
            </ScrollView>
          }
          renderSectionHeader={({ section }) => (
            <Text style={[styles.sectionHeader, { color: c.textMuted }]}>
              {section.title}
            </Text>
          )}
          renderItem={({ item }) => (
            <SwipeableNotificationItem
              item={item}
              theme={c}
              onOpen={open}
              onClear={clearNotification}
            />
          )}
          ListEmptyComponent={emptyState}
          ListFooterComponent={
            filteredItems.length > 0 ? (
              <Text style={[styles.footerHint, { color: c.textMuted }]}>
                Swipe any card left or right to dismiss it.
              </Text>
            ) : undefined
          }
        />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.prefsContent, horizontalPad, centeredColumn, { paddingBottom: insets.bottom + 36 }]}
        >
          {/* Sound Group */}
          <Text style={[styles.groupTitle, { color: c.textMuted }]}>Sound</Text>
          <View style={[styles.groupCard, { backgroundColor: c.card }]}>
            <View style={styles.prefRow}>
              <View style={[styles.prefIconChip, { backgroundColor: c.primary + '22' }]}>
                <Ionicons name={soundEnabled ? 'volume-high-outline' : 'volume-mute-outline'} size={18} color={primaryInk} />
              </View>
              <View style={styles.prefText}>
                <Text style={[styles.prefLabel, { color: c.text }]}>Chime on arrival</Text>
                <Text style={[styles.prefHint, { color: c.textMuted }]}>
                  Play a soft chime when new alerts come through
                </Text>
              </View>
              <LuxurySwitch
                value={soundEnabled}
                onValueChange={handleToggleSound}
                colors={c}
                accessibilityLabel="Toggle notification chime"
              />
            </View>
          </View>

          {/* Alert Categories Group */}
          {prefs.length > 0 && (
            <>
              <Text style={[styles.groupTitle, { color: c.textMuted }]}>What you hear about</Text>
              <View style={[styles.groupCard, { backgroundColor: c.card }]}>
                {prefs.map((pref, idx) => {
                  const meta = getMeta(pref.type);
                  const tone = c[meta.toneKey];
                  const toneInk = ensureColorContrast(tone, c.card, 4.5);
                  return (
                    <View
                      key={pref.type}
                      style={[
                        styles.prefRow,
                        idx < prefs.length - 1 && {
                          borderBottomWidth: StyleSheet.hairlineWidth,
                          borderBottomColor: c.border,
                        },
                      ]}
                    >
                      <View style={[styles.prefIconChip, { backgroundColor: tone + '20' }]}>
                        <Ionicons name={meta.icon} size={18} color={toneInk} />
                      </View>
                      <View style={styles.prefText}>
                        <View style={styles.prefTitleRow}>
                          <Text style={[styles.prefLabel, { color: c.text }]}>{pref.label}</Text>
                          {pref.locked && (
                            <Ionicons name="lock-closed-outline" size={12} color={c.textMuted} />
                          )}
                        </View>
                        <Text style={[styles.prefHint, { color: c.textMuted }]}>
                          {pref.description}
                        </Text>
                      </View>
                      <LuxurySwitch
                        value={pref.enabled}
                        onValueChange={(value) => {
                          if (pref.locked) {
                            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                            showAlert(
                              'Always on',
                              'Account and security notices stay enabled so you never miss important changes.',
                              undefined,
                              'info'
                            );
                            return;
                          }
                          void togglePreference(pref.type, value);
                        }}
                        colors={c}
                        accessibilityLabel={`Toggle ${pref.label}`}
                      />
                    </View>
                  );
                })}
              </View>
            </>
          )}

          {/* Delivery Check Card */}
          <LinearGradient
            colors={[c.cardTotalBg, c.card]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.testCard}
          >
            <View style={styles.testCopy}>
              <Text style={[styles.testTitle, { color: c.text }]}>Check your tray</Text>
              <Text style={[styles.testSub, { color: c.textMuted }]}>
                Send a quick ping to confirm alerts reach this phone.
              </Text>
            </View>
            <AppButton
              colors={c}
              label="Send test alert"
              icon="paper-plane-outline"
              variant="primary"
              size="md"
              onPress={() => void sendTest()}
            />
          </LinearGradient>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 12.5,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerActionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabsWrap: {
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  loadingText: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  listContent: {
    paddingHorizontal: spacing.lg,
    gap: 10,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 6,
    marginBottom: 4,
  },
  sectionHeader: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 2,
    marginLeft: 2,
  },
  swipeContainer: {
    position: 'relative',
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  swipeBackground: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  swipeAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  swipeActionText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  itemCard: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    position: 'relative',
  },
  unreadRail: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 3.5,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    zIndex: 2,
  },
  itemPressable: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
  },
  typeBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  itemContent: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  categoryLabel: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  timeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  itemTime: {
    fontSize: 11,
    fontWeight: '500',
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  itemTitle: {
    fontSize: 14.5,
    lineHeight: 20,
    letterSpacing: -0.15,
  },
  itemBody: {
    fontSize: 13,
    lineHeight: 18.5,
  },
  footerHint: {
    textAlign: 'center',
    fontSize: 12,
    marginTop: 10,
  },
  emptyCard: {
    marginTop: 16,
    borderRadius: radius.xl,
    padding: 26,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emptyTitle: {
    fontSize: 21,
    letterSpacing: -0.3,
  },
  emptySub: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 4,
  },
  prefsContent: {
    paddingHorizontal: spacing.lg,
    gap: 10,
  },
  groupTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    marginTop: 6,
    marginLeft: 2,
  },
  groupCard: {
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  prefIconChip: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  prefTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  prefLabel: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  prefHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  testCard: {
    borderRadius: radius.xl,
    padding: 16,
    gap: 12,
    marginTop: 6,
  },
  testCopy: {
    gap: 3,
  },
  testTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  testSub: {
    fontSize: 12.5,
    lineHeight: 18,
  },
});
