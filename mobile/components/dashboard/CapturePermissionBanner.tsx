/**
 * @file CapturePermissionBanner.tsx
 * @description Dashboard banner prompting Android users to enable automatic transaction
 * detection for Bank SMS and UPI apps (Google Pay, PhonePe, Paytm, CRED).
 */

import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemedText as Text } from '../ThemedText';
import { CaptureGuideModal } from '../CaptureGuideModal';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { useAlert } from '../../context/AlertContext';
import {
  CAPTURE_STATUS_EVENT,
  getCaptureDiagnostics,
  getCaptureState,
  hasSmsPermission,
  isNotificationAccessGranted,
  openCaptureAccessSettings,
  openCaptureAppInfo,
  requestSmsPermissionWithStatus,
  setCapturePaused,
} from '../../services/notificationCapture';

const SNOOZED_UNTIL_KEY = 'notifCapture.bannerSnoozedUntil.v1';
const LEGACY_DISMISSED_KEY = 'notifCapture.dismissedBanner.v1';
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export const CapturePermissionBanner = memo(function CapturePermissionBanner({
  colors: c,
}: {
  colors: ThemeColors;
}) {
  const { showAlert } = useAlert();
  const [visible, setVisible] = useState(false);
  const [hasSms, setHasSms] = useState(false);
  const [hasNotif, setHasNotif] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [returnedRestricted, setReturnedRestricted] = useState(false);
  const waitingForAccess = useRef(false);

  const checkStatus = useCallback(async () => {
    if (Platform.OS !== 'android') {
      setVisible(false);
      return;
    }
    try {
      const snoozedRaw = await AsyncStorage.getItem(SNOOZED_UNTIL_KEY);
      const snoozedUntil = snoozedRaw ? Number(snoozedRaw) : 0;
      if (Number.isFinite(snoozedUntil) && Date.now() < snoozedUntil) {
        setVisible(false);
        return;
      }
      // Migrate legacy permanent dismissal once into a clean 3-day snooze
      const legacyDismissed = await AsyncStorage.getItem(LEGACY_DISMISSED_KEY);
      if (legacyDismissed === 'true') {
        await AsyncStorage.removeItem(LEGACY_DISMISSED_KEY);
      }

      const sms = await hasSmsPermission();
      const notif = isNotificationAccessGranted();
      setHasSms(sms);
      setHasNotif(notif);
      setVisible(!sms || !notif);
      if (waitingForAccess.current) {
        waitingForAccess.current = false;
        if (!notif) {
          setReturnedRestricted(true);
          setGuideOpen(true);
        }
      }
    } catch {
      setVisible(false);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
    const appSub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void checkStatus();
      }
    });
    const statusSub = DeviceEventEmitter.addListener(CAPTURE_STATUS_EVENT, () => {
      void checkStatus();
    });
    return () => {
      appSub.remove();
      statusSub.remove();
    };
  }, [checkStatus]);

  const handleDismiss = useCallback(async () => {
    setVisible(false);
    try {
      await AsyncStorage.setItem(SNOOZED_UNTIL_KEY, String(Date.now() + SNOOZE_MS));
    } catch {
      /* best effort */
    }
  }, []);

  const promptNotificationAccess = useCallback(() => {
    if (getCaptureDiagnostics().restrictedSettingsPossible) {
      setReturnedRestricted(false);
      setGuideOpen(true);
      return;
    }
    showAlert(
      'Enable UPI Notification Reading',
      'To automatically capture payments from Google Pay, PhonePe, Paytm, and banking apps, switch on Notification Access for Expense Tracker in Android Settings.',
      [
        { text: 'Maybe Later', style: 'cancel', onPress: () => void checkStatus() },
        {
          text: 'Open Settings',
          onPress: () => {
            waitingForAccess.current = true;
            openCaptureAccessSettings();
          },
        },
      ],
      'info'
    );
  }, [showAlert, checkStatus]);

  const handleEnable = useCallback(async () => {
    if (getCaptureState() === 'paused') {
      setCapturePaused(false);
    }

    const diag = getCaptureDiagnostics();
    if (diag.restrictedSettingsPossible && !isNotificationAccessGranted()) {
      setReturnedRestricted(false);
      setGuideOpen(true);
      return;
    }

    // 1. Request SMS permission first if not yet granted
    let smsGranted = hasSms;
    let smsBlocked = false;
    if (!smsGranted) {
      const smsStatus = await requestSmsPermissionWithStatus();
      smsGranted = smsStatus === 'granted';
      smsBlocked = smsStatus === 'blocked';
      setHasSms(smsGranted);
    }

    const notifGranted = isNotificationAccessGranted();
    setHasNotif(notifGranted);

    if (smsBlocked && !notifGranted) {
      showAlert(
        'Permissions Needed',
        'SMS permission was previously blocked. Allow SMS in App Info, or continue to enable Notification Access for UPI & bank notifications.',
        [
          { text: 'Later', style: 'cancel', onPress: () => void checkStatus() },
          { text: 'App Info (SMS)', onPress: () => { openCaptureAppInfo(); } },
          { text: 'Notification Access', onPress: () => { openCaptureAccessSettings(); } },
        ],
        'info'
      );
      return;
    }

    if (smsBlocked && notifGranted) {
      showAlert(
        'SMS Permission Blocked',
        'UPI notification capture is active. To also capture bank SMS alerts automatically, allow SMS permission in App Info -> Permissions.',
        [
          { text: 'Later', style: 'cancel', onPress: () => void checkStatus() },
          { text: 'Open App Info', onPress: () => { openCaptureAppInfo(); } },
        ],
        'info'
      );
      return;
    }

    // 2. Guide user for Notification Access (for UPI apps like GPay, PhonePe, Paytm)
    if (!notifGranted) {
      promptNotificationAccess();
    } else if (smsGranted) {
      showAlert(
        'Auto-Capture Enabled',
        'Expense Tracker will now automatically record your bank debit SMS and UPI payments!',
        undefined,
        'success'
      );
      setVisible(false);
    } else {
      void checkStatus();
    }
  }, [hasSms, showAlert, checkStatus, promptNotificationAccess]);

  if (!visible || Platform.OS !== 'android') return null;

  const primaryInk = ensureColorContrast(c.primary, c.cardTotalBg, 4.5);
  const label =
    hasSms && !hasNotif
      ? 'Enable UPI notification access'
      : !hasSms && hasNotif
        ? 'Allow SMS for bank alerts'
        : 'Enable bank & UPI auto-capture';

  return (
    <View style={[styles.container, { backgroundColor: c.cardTotalBg }]}>
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => {
          setReturnedRestricted(false);
          setGuideOpen(true);
        }}
        style={styles.leadTap}
        accessibilityRole="button"
        accessibilityLabel={`${label}. Tap for setup guide`}
      >
        <Ionicons name="flash-outline" size={17} color={primaryInk} />
        <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
          {label}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={handleEnable}
        style={[styles.enableBtn, { backgroundColor: c.primary }]}
        accessibilityRole="button"
        accessibilityLabel="Enable automatic transaction capture"
      >
        <Text style={[styles.enableText, { color: c.onPrimary }]} numberOfLines={1}>Enable</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={handleDismiss}
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
        accessibilityLabel="Dismiss banner"
        style={styles.closeBtn}
      >
        <Ionicons name="close" size={17} color={c.textMuted} />
      </TouchableOpacity>
      <CaptureGuideModal
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
        onStatusChange={() => void checkStatus()}
        colors={c}
        initialReturnedRestricted={returnedRestricted}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    minHeight: 46,
  },
  leadTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  title: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  enableBtn: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    minHeight: 32,
    justifyContent: 'center',
  },
  enableText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
