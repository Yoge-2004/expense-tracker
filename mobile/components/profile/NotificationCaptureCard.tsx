/**
 * @file NotificationCaptureCard.tsx
 * @description Settings card for automatic bank / UPI notification & SMS capture.
 * Honestly surfaces Expo Go, legacy APK builds lacking closed-app sync, missing permissions,
 * battery optimization warnings, expired sessions, and queued items.
 */

import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { CaptureGuideModal } from '../capture/CaptureGuideModal';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { PressScale } from '../ui/motion/MotionPrimitives';
import {
  BackgroundSyncStatus,
  getBackgroundSyncStatus,
  setCapturePaused,
} from '../../services/notifications/capture/notificationCapture';

export const NotificationCaptureCard = memo(function NotificationCaptureCard({
  colors: c,
}: {
  colors: ThemeColors;
}) {
  const [status, setStatus] = useState<BackgroundSyncStatus | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [returnedRestricted, setReturnedRestricted] = useState(false);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    const next = await getBackgroundSyncStatus();
    if (!mountedRef.current) return;
    setStatus(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });
    return () => {
      mountedRef.current = false;
      sub.remove();
    };
  }, [refresh]);

  const openGuide = useCallback((restricted = false) => {
    setReturnedRestricted(restricted);
    setGuideOpen(true);
  }, []);

  const togglePause = useCallback(() => {
    if (!status) return;
    setCapturePaused(!status.isPaused);
    void refresh();
  }, [status, refresh]);

  if (Platform.OS === 'ios') {
    return (
      <View style={[styles.block, { backgroundColor: c.card }]}>
        <View style={styles.row}>
          <View style={styles.left}>
            <View style={styles.iconBox}>
              <Ionicons name="phone-portrait-outline" size={19} color={ensureColorContrast(c.primary, c.card, 4.5)} />
            </View>
            <View style={styles.texts}>
              <Text style={[styles.title, { color: c.text }]}>iPhone transaction capture</Text>
              <Text style={[styles.sub, { color: c.textMuted }]}>
                Use Apple Shortcuts and clipboard detection.
              </Text>
            </View>
          </View>
          <PressScale
            onPress={() => openGuide(false)}
            haptic="light"
            accessibilityLabel="Open iPhone transaction capture guide"
            style={[styles.button, { backgroundColor: c.cardTotalBg }]}
          >
            <Text style={[styles.buttonText, { color: ensureColorContrast(c.primary, c.cardTotalBg, 4.5) }]}>Setup</Text>
          </PressScale>
        </View>
        <CaptureGuideModal
          visible={guideOpen}
          onClose={() => setGuideOpen(false)}
          colors={c}
        />
      </View>
    );
  }

  if (!status || status.runtime === 'unsupported') return null;

  const isExpoGo = status.runtime === 'expo-go';
  const isLegacy = status.runtime === 'native-legacy';
  const isPaused = status.isPaused;
  const isFullyActive = !isExpoGo && !isPaused && status.accessGranted && status.hasSmsPermission;
  const isPartiallyActive = !isExpoGo && !isPaused && (status.accessGranted || status.hasSmsPermission);

  let subtitle = 'Off. Record bank SMS and UPI debits automatically.';
  if (isExpoGo) {
    subtitle = 'Unavailable in Expo Go. Install the Android APK to enable.';
  } else if (isPaused) {
    subtitle = 'Paused. Detection is temporarily disabled.';
  } else if (isFullyActive) {
    subtitle = isLegacy
      ? 'Legacy APK — queues while closed, syncs when app opens.'
      : 'Active. Bank SMS and UPI alerts record in the background.';
  } else if (isPartiallyActive) {
    subtitle = status.accessGranted
      ? 'UPI active · allow Bank SMS for text alerts.'
      : 'SMS active · turn on Notification access for UPI apps.';
  }

  let secondaryText: string | null = null;
  let secondaryAction = 'Setup guide';
  let secondaryRestricted = false;
  if (isExpoGo) {
    secondaryText = 'Preview the setup steps & iOS/Android flow';
    secondaryAction = 'Preview guide';
  } else if (isFullyActive && isLegacy) {
    secondaryText = 'Update APK to v1.3.0+ for closed-app recording';
    secondaryAction = 'Details';
  } else if (isFullyActive && status.sessionExpired) {
    secondaryText = 'Sign-in expired — sign in again to resume background sync';
    secondaryAction = 'Sync health';
  } else if (isFullyActive && status.ignoringBatteryOptimizations === false) {
    secondaryText = 'Battery optimization may delay closed-app sync';
    secondaryAction = 'Fix';
  } else if (isFullyActive && !status.canPostNotifications) {
    secondaryText = 'Confirmation alerts are off (entries save silently)';
    secondaryAction = 'Fix';
  } else if (isFullyActive && status.queueSize > 0) {
    secondaryText = `${status.queueSize} alert${status.queueSize === 1 ? '' : 's'} waiting to sync`;
    secondaryAction = 'Check status';
  } else if (isPartiallyActive) {
    secondaryText = !status.hasSmsPermission
      ? 'Bank SMS permission is missing'
      : 'UPI notification access is missing';
  } else if (!isPartiallyActive && !isPaused) {
    secondaryText = 'Switch greyed out on Android 13+?';
    secondaryAction = 'Help';
    secondaryRestricted = true;
  }

  return (
    <View style={[styles.block, { backgroundColor: c.card }]}>
      <View style={styles.row}>
        <View style={styles.left}>
          <View style={styles.iconBox}>
            <Ionicons
              name={isExpoGo ? 'flask-outline' : 'notifications-circle-outline'}
              size={20}
              color={ensureColorContrast(c.primary, c.card, 4.5)}
            />
          </View>
          <View style={styles.texts}>
            <Text style={[styles.title, { color: c.text }]}>Automatic capture</Text>
            <Text style={[styles.sub, { color: c.textMuted }]}>{subtitle}</Text>
          </View>
        </View>
        <PressScale
          onPress={
            isExpoGo || (!isPartiallyActive && !isPaused)
              ? () => openGuide(false)
              : togglePause
          }
          haptic="light"
          accessibilityLabel="Automatic transaction capture action"
          style={[styles.button, { backgroundColor: c.cardTotalBg }]}
        >
          <Text style={[styles.buttonText, { color: ensureColorContrast(c.primary, c.cardTotalBg, 4.5) }]}>
            {isExpoGo ? 'Guide' : !isPartiallyActive && !isPaused ? 'Enable' : isPaused ? 'Resume' : 'Pause'}
          </Text>
        </PressScale>
      </View>

      {secondaryText && (
        <View style={[styles.secondaryRow, { borderTopColor: c.border }]}>
          <Text style={[styles.partialNotice, { color: c.textMuted }]} numberOfLines={2}>
            {secondaryText}
          </Text>
          <TouchableOpacity
            onPress={() => openGuide(secondaryRestricted)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={secondaryAction}
          >
            <Text style={[styles.completeBtnText, { color: ensureColorContrast(c.primary, c.card, 4.5) }]}>
              {secondaryAction}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <CaptureGuideModal
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
        onStatusChange={() => void refresh()}
        colors={c}
        initialReturnedRestricted={returnedRestricted}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  block: { borderRadius: radius.lg, marginBottom: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  secondaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 10, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth },
  left: { flexDirection: 'row', alignItems: 'center', gap: 14, flex: 1 },
  iconBox: { width: 24, height: 24, justifyContent: 'center', alignItems: 'center' },
  texts: { flex: 1 },
  title: { fontSize: 14.5, fontWeight: '600' },
  sub: { fontSize: 12, marginTop: 2 },
  partialNotice: { fontSize: 11.5, fontWeight: '500', flex: 1 },
  completeBtnText: { fontSize: 12, fontWeight: '700', flexShrink: 0 },
  button: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: radius.pill },
  buttonText: { fontSize: 12.5, fontWeight: '700' },
});
