/** Notification channel preference toggles and inbox empty-state view for Notifications screen. */
import React from 'react';
import { ScrollView, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { AppButton, LuxurySwitch } from '../ui';
import { getNotificationMeta, type InboxFilter } from './notificationMeta';
import { notificationsStyles as styles } from './notificationsStyles';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';

export interface NotificationPrefItem {
  type: string;
  label: string;
  description: string;
  enabled: boolean;
  locked?: boolean;
}

interface NotificationEmptyStateProps {
  colors: ThemeColors;
  primaryInk: string;
  filter: InboxFilter;
  onAction: () => void;
}

export const NotificationEmptyState: React.FC<NotificationEmptyStateProps> = ({
  colors: c,
  primaryInk,
  filter,
  onAction,
}) => (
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
      onPress={onAction}
    />
  </LinearGradient>
);

interface NotificationPreferencesPaneProps {
  colors: ThemeColors;
  primaryInk: string;
  soundEnabled: boolean;
  prefs: NotificationPrefItem[];
  contentContainerStyle: StyleProp<ViewStyle>;
  onToggleSound: (value: boolean) => void;
  onTogglePreference: (type: string, value: boolean) => Promise<void>;
  onSendTest: () => Promise<void>;
  onLockedNotice: () => void;
}

export const NotificationPreferencesPane: React.FC<NotificationPreferencesPaneProps> = ({
  colors: c,
  primaryInk,
  soundEnabled,
  prefs,
  contentContainerStyle,
  onToggleSound,
  onTogglePreference,
  onSendTest,
  onLockedNotice,
}) => (
  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={contentContainerStyle}>
    <Text style={[styles.groupTitle, { color: c.textMuted }]}>Sound</Text>
    <View style={[styles.groupCard, { backgroundColor: c.card }]}>
      <View style={styles.prefRow}>
        <View style={[styles.prefIconChip, { backgroundColor: c.primary + '22' }]}>
          <Ionicons
            name={soundEnabled ? 'volume-high-outline' : 'volume-mute-outline'}
            size={18}
            color={primaryInk}
          />
        </View>
        <View style={styles.prefText}>
          <Text style={[styles.prefLabel, { color: c.text }]}>Chime on arrival</Text>
          <Text style={[styles.prefHint, { color: c.textMuted }]}>
            Play a soft chime when new alerts come through
          </Text>
        </View>
        <LuxurySwitch
          value={soundEnabled}
          onValueChange={onToggleSound}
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
                      onLockedNotice();
                      return;
                    }
                    void onTogglePreference(pref.type, value);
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
        onPress={() => void onSendTest()}
      />
    </LinearGradient>
  </ScrollView>
);
