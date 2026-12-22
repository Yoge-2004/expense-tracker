import React, { memo } from 'react';
import { View, TouchableOpacity, Pressable, Image, StyleSheet } from 'react-native';
import { ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemeColors } from '../../constants/theme';
import { resolveAvatarUrl } from '../../services/api';
import { ThemeToggleBtn } from '../ThemeToggleBtn';

export interface DashboardHeaderProps {
  onPressNotifications: () => void;
  userName: string | null;
  profilePicture: string | null;
  unreadNotifications: number;
  isStealthMode: boolean;
  toggleStealthMode: () => Promise<void> | void;
  onOpenExportModal: () => void;
  onPressHelp?: () => void;
  colors: ThemeColors;
  theme: 'light' | 'dark';
}

function getTimeOfDayGreeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const DashboardHeader = memo(function DashboardHeader({
  userName,
  profilePicture,
  unreadNotifications,
  isStealthMode,
  toggleStealthMode,
  onOpenExportModal,
  onPressNotifications,
  colors: c,
  theme,
}: DashboardHeaderProps) {
  const isLight = theme === 'light';
  const now = new Date();
  const greeting = getTimeOfDayGreeting(now.getHours());
  const firstName = (userName || 'User').trim();

  return (
    <View style={styles.bar}>
      {/* Left: Open Editorial Identity */}
      <View style={styles.identity}>
        <View
          style={[
            styles.avatarRing,
            {
              borderColor: c.primary + '88',
              backgroundColor: c.primary + '1A',
            },
          ]}
        >
          <View style={[styles.avatarCircle, { backgroundColor: c.primary }]}>
            {profilePicture ? (
              <Image
                source={{ uri: resolveAvatarUrl(profilePicture) || undefined }}
                style={styles.avatarImg}
              />
            ) : (
              <Text style={[styles.avatarLetter, { color: c.onPrimary }]}>
                {firstName.charAt(0).toUpperCase()}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.identityText}>
          <Text style={[styles.greeting, { color: c.textMuted }]} numberOfLines={1}>
            {greeting.toUpperCase()}
          </Text>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={1}>
            {firstName}
          </Text>
        </View>
      </View>

      {/* Right: Unified Floating Glass Action Capsule */}
      <View
        style={[
          styles.actionCapsule,
          {
            backgroundColor: isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(18, 24, 36, 0.82)',
            borderColor: c.border,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.75}
          onPress={onOpenExportModal}
          style={styles.capsuleBtn}
          accessibilityRole="button"
          accessibilityLabel="Export Data"
        >
          <Ionicons name="share-outline" size={18} color={c.highlight} />
        </TouchableOpacity>

        <View style={styles.bellWrap}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={onPressNotifications}
            style={styles.capsuleBtn}
            accessibilityRole="button"
            accessibilityLabel={
              unreadNotifications > 0 ? `Notifications, ${unreadNotifications} unread` : 'Notifications'
            }
          >
            <Ionicons name="notifications-outline" size={18} color={c.accent} />
          </TouchableOpacity>
          {unreadNotifications > 0 && (
            <View pointerEvents="none" style={[styles.bellBadge, { borderColor: c.card }]}>
              <Text style={styles.bellBadgeText}>
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </Text>
            </View>
          )}
        </View>

        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            void toggleStealthMode();
          }}
          style={({ pressed }) => [
            styles.capsuleBtn,
            isStealthMode && { backgroundColor: c.primary + '24' },
            pressed && { opacity: 0.7 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Toggle Privacy Mode"
        >
          <Ionicons
            name={isStealthMode ? 'eye-off' : 'eye-outline'}
            size={18}
            color={isStealthMode ? c.primary : c.primary}
          />
        </Pressable>

        <View style={styles.themeWrap}>
          <ThemeToggleBtn />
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
    gap: 10,
    marginBottom: 18,
    paddingTop: 2,
  },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  avatarRing: {
    padding: 2,
    borderRadius: 999,
    borderWidth: 1.5,
    flexShrink: 0,
  },
  avatarCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarLetter: {
    fontSize: 16,
    fontWeight: '800',
  },
  identityText: {
    flex: 1,
    minWidth: 0,
  },
  greeting: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 1,
  },
  name: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.4,
    lineHeight: 21,
  },
  actionCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 3,
    gap: 2,
    flexShrink: 0,
  },
  capsuleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellWrap: {
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 1,
    right: 1,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 3,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
    includeFontPadding: false,
  },
  themeWrap: {
    transform: [{ scale: 0.84 }],
    marginHorizontal: -2,
  },
});
