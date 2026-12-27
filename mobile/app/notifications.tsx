/**
 * @file notifications.tsx
 * @description Notifications hub screen presenting the chronological Inbox and grouped alert Preferences.
 */

import React from 'react';
import { RefreshControl, ScrollView, SectionList, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowSizeClass } from '../hooks/desktop/useWindowSizeClass';
import { useNotificationsController } from '../hooks/useNotificationsController';
import { ThemedText as Text } from '../components/primitives/ThemedText';
import {
  AppChip,
  PressScale,
  SignaturePulseMark,
  SyncStatusRibbon,
} from '../components/ui';
import { AnimatedUnderlineTabs } from '../components/primitives/AnimatedUnderlineTabs';
import { AmbientAura } from '../components/primitives/AmbientAura';
import { SwipeableNotificationItem } from '../components/notifications/SwipeableNotificationItem';
import {
  NotificationEmptyState,
  NotificationPreferencesPane,
} from '../components/notifications/NotificationPreferencesPane';
import { type InboxFilter } from '../components/notifications/notificationMeta';
import { notificationsStyles as styles } from '../components/notifications/notificationsStyles';
import { useAuth } from '../context/auth/AuthContext';
import { useAlert } from '../context/alert/AlertContext';
import { Colors, ensureColorContrast } from '../constants/theme';

/** In-app notification inbox displaying budget alerts, bill reminders, goal milestones, and update notices. */
export default function NotificationsScreen() {
  const { theme, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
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

  const {
    tab,
    setTab,
    filter,
    setFilter,
    items,
    unread,
    prefs,
    soundEnabled,
    loading,
    refreshing,
    filteredItems,
    sections,
    tabs,
    refresh,
    handleToggleSound,
    markRead,
    clearNotification,
    clearAllNotifications,
    openNotification,
    togglePreference,
    sendTest,
  } = useNotificationsController();

  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);

  return (
    <View style={[styles.screen, { backgroundColor: c.bg, paddingTop: insets.top + 8 }]}>
      <AmbientAura />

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
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={c.primary}
              colors={[c.primary]}
              progressBackgroundColor={c.cardTotalBg}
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
              onOpen={openNotification}
              onClear={clearNotification}
            />
          )}
          ListEmptyComponent={
            <NotificationEmptyState
              colors={c}
              primaryInk={primaryInk}
              filter={filter}
              onAction={() => (filter === 'ALL' ? setTab('preferences') : setFilter('ALL'))}
            />
          }
          ListFooterComponent={
            filteredItems.length > 0 ? (
              <Text style={[styles.footerHint, { color: c.textMuted }]}>
                Swipe any card left or right to dismiss it.
              </Text>
            ) : undefined
          }
        />
      ) : (
        <NotificationPreferencesPane
          colors={c}
          primaryInk={primaryInk}
          soundEnabled={soundEnabled}
          prefs={prefs}
          contentContainerStyle={[styles.prefsContent, horizontalPad, centeredColumn, { paddingBottom: insets.bottom + 36 }]}
          onToggleSound={handleToggleSound}
          onTogglePreference={togglePreference}
          onSendTest={sendTest}
          onLockedNotice={() =>
            showAlert(
              'Always on',
              'Account and security notices stay enabled so you never miss important changes.',
              undefined,
              'info'
            )
          }
        />
      )}
    </View>
  );
}
