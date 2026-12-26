/**
 * @file notifications.tsx
 * @description Notifications hub screen presenting the chronological Inbox and grouped alert Preferences.
 */

import React from 'react';
import {
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWindowSizeClass } from '../hooks/useWindowSizeClass';
import { useNotificationsController } from '../hooks/useNotificationsController';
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
import { SwipeableNotificationItem } from '../components/notifications/SwipeableNotificationItem';
import { getNotificationMeta, type InboxFilter } from '../components/notifications/notificationMeta';
import { notificationsStyles as styles } from '../components/notifications/notificationsStyles';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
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
              refreshing={false}
              onRefresh={refresh}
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
              onOpen={openNotification}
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

          {prefs.length > 0 && (
            <>
              <Text style={[styles.groupTitle, { color: c.textMuted }]}>What you hear about</Text>
              <View style={[styles.groupCard, { backgroundColor: c.card }]}>
                {prefs.map((pref, idx) => {
                  const meta = getNotificationMeta(pref.type);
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
