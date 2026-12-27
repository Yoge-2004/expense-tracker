/**
 * @module components/dashboard/DashboardHeader
 * @description Adaptive top header for the mobile/tablet/desktop Dashboard displaying the
 * greeting, live sync indicator, quick actions (calculator, notifications, export), and avatar.
 *
 * @example
 * ```tsx
 * <DashboardHeader
 *   userName="Alex"
 *   unreadCount={3}
 *   onOpenNotifications={() => router.push('/notifications')}
 * />
 * ```
 */
import React, { memo } from 'react';
import { View, Pressable, Image, StyleSheet, useWindowDimensions } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemeColors, ensureColorContrast, hitSlop, radius, spacing } from '../../constants/theme';
import { resolveAvatarUrl } from '../../services/api';
import { openQuickCalculator } from '../../utils/calculatorEvents';

export interface DashboardHeaderProps {
  onPressNotifications: () => void;
  userName: string | null;
  profilePicture: string | null;
  unreadNotifications: number;
  isStealthMode: boolean;
  toggleStealthMode: () => Promise<void> | void;
  onOpenExportModal: () => void;
  onPressHelp?: () => void;
  onPressProfile?: () => void;
  colors: ThemeColors;
  theme: 'light' | 'dark';
}

export const DashboardHeader = memo(function DashboardHeader({
  userName,
  profilePicture,
  unreadNotifications,
  isStealthMode,
  toggleStealthMode,
  onOpenExportModal,
  onPressHelp,
  onPressProfile,
  onPressNotifications,
  colors: c,
}: DashboardHeaderProps) {
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = screenWidth < 360;
  const displayName = (userName || 'Account').trim();
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);

  return (
    <View style={styles.bar}>
      <Pressable
        onPress={onPressProfile}
        disabled={!onPressProfile}
        accessibilityRole={onPressProfile ? 'button' : undefined}
        accessibilityLabel={onPressProfile ? 'Open Profile' : undefined}
        style={({ pressed }) => [styles.identity, pressed && { opacity: 0.72 }]}
      >
        <View
          style={[
            styles.avatarWrap,
            { backgroundColor: c.cardTotalBg, borderColor: c.borderAccent, borderWidth: 1 },
          ]}
        >
          {profilePicture ? (
            <Image
              source={{ uri: resolveAvatarUrl(profilePicture) || undefined }}
              style={styles.avatarImg}
            />
          ) : (
            <Text style={[styles.avatarLetter, { color: primaryInk }]}>
              {displayName.charAt(0).toUpperCase()}
            </Text>
          )}
        </View>

        <Text display style={[styles.name, { color: c.text }]} numberOfLines={1}>
          {displayName}
        </Text>
      </Pressable>

      <View style={styles.actions}>
        <Pressable
          onPress={() => openQuickCalculator()}
          hitSlop={hitSlop.sm}
          style={({ pressed }) => [styles.iconBtn, isCompact && styles.iconBtnCompact, pressed && { opacity: 0.55 }]}
          accessibilityRole="button"
          accessibilityLabel="Open Quick Calculator"
        >
          <Ionicons name="calculator-outline" size={20} color={c.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            void toggleStealthMode();
          }}
          hitSlop={hitSlop.sm}
          style={({ pressed }) => [styles.iconBtn, isCompact && styles.iconBtnCompact, pressed && { opacity: 0.55 }]}
          accessibilityRole="button"
          accessibilityState={{ selected: isStealthMode }}
          accessibilityLabel="Toggle Privacy Mode"
        >
          <Ionicons
            name={isStealthMode ? 'eye-off-outline' : 'eye-outline'}
            size={20}
            color={isStealthMode ? primaryInk : c.textMuted}
          />
        </Pressable>

        {onPressHelp ? (
          <Pressable
            onPress={onPressHelp}
            hitSlop={hitSlop.sm}
            style={({ pressed }) => [styles.iconBtn, isCompact && styles.iconBtnCompact, pressed && { opacity: 0.55 }]}
            accessibilityRole="button"
            accessibilityLabel="Open Help Guide"
          >
            <Ionicons name="help-circle-outline" size={20} color={c.textMuted} />
          </Pressable>
        ) : null}

        <Pressable
          onPress={onOpenExportModal}
          hitSlop={hitSlop.sm}
          style={({ pressed }) => [styles.iconBtn, isCompact && styles.iconBtnCompact, pressed && { opacity: 0.55 }]}
          accessibilityRole="button"
          accessibilityLabel="Export Data"
        >
          <Ionicons name="share-outline" size={20} color={c.textMuted} />
        </Pressable>

        <View style={styles.bellWrap}>
          <Pressable
            onPress={onPressNotifications}
            hitSlop={hitSlop.sm}
            style={({ pressed }) => [styles.iconBtn, isCompact && styles.iconBtnCompact, pressed && { opacity: 0.55 }]}
            accessibilityRole="button"
            accessibilityLabel={
              unreadNotifications > 0 ? `Notifications, ${unreadNotifications} unread` : 'Notifications'
            }
          >
            <Ionicons name="notifications-outline" size={20} color={c.textMuted} />
          </Pressable>
          {unreadNotifications > 0 && (
            <View
              pointerEvents="none"
              style={[styles.bellDot, { backgroundColor: c.danger, borderColor: c.bg }]}
            />
          )}
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.lg,
    paddingTop: spacing.xs,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  avatarWrap: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarLetter: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  name: {
    fontSize: 21,
    letterSpacing: -0.4,
    lineHeight: 26,
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnCompact: {
    width: 32,
    height: 32,
  },
  bellWrap: {
    position: 'relative',
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
});
