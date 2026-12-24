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
import { ThemeColors } from '../../constants/theme';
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

  return (
    <View style={[styles.container, { backgroundColor: c.card, borderColor: c.primary + '55' }]}>
      <View style={styles.topRow}>
        <View style={[styles.iconBox, { backgroundColor: c.primary + '18' }]}>
          <Ionicons name="flash-outline" size={20} color={c.primary} />
        </View>
        <View style={styles.content}>
          <Text style={[styles.title, { color: c.text }]}>Auto-Capture Bank & UPI Debits</Text>
          <Text style={[styles.description, { color: c.textMuted }]}>
            {hasSms && !hasNotif
              ? 'Bank SMS capture is ready. Enable Notification access to record Google Pay, PhonePe, and Paytm payments too.'
              : !hasSms && hasNotif
                ? 'UPI notification capture is ready. Allow SMS permission to record bank text alerts automatically.'
                : 'Never manually enter transactions again. Enable SMS & notification access to record GPay, PhonePe, Paytm, and bank alerts automatically.'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={handleDismiss}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          accessibilityLabel="Dismiss banner"
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={18} color={c.textMuted} />
        </TouchableOpacity>
      </View>
      <View style={styles.actionStack}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={handleEnable}
          style={[styles.enableBtn, { backgroundColor: c.primary }]}
          accessibilityRole="button"
          accessibilityLabel="Enable automatic transaction capture"
        >
          <Ionicons name="shield-checkmark-outline" size={16} color={c.onPrimary} style={{ marginRight: 7 }} />
          <Text style={[styles.enableText, { color: c.onPrimary }]} numberOfLines={1}>Enable Auto-Capture</Text>
        </TouchableOpacity>
        <View style={styles.secondaryRow}>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => {
              setReturnedRestricted(false);
              setGuideOpen(true);
            }}
            style={[styles.secondaryBtn, { backgroundColor: c.fillSubtle, borderColor: c.primary + '45' }]}
            accessibilityRole="button"
          >
            <Ionicons name="book-outline" size={14} color={c.primary} style={{ marginRight: 5 }} />
            <Text style={[styles.dismissText, { color: c.primary }]} numberOfLines={1}>Setup Guide</Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={handleDismiss}
            style={[styles.secondaryBtn, { backgroundColor: c.fillSubtle, borderColor: c.border }]}
            accessibilityRole="button"
          >
            <Text style={[styles.dismissText, { color: c.textMuted }]} numberOfLines={1}>Not Now</Text>
          </TouchableOpacity>
        </View>
      </View>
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
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 3,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  content: {
    flex: 1,
    marginRight: 6,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 4,
  },
  description: {
    fontSize: 12,
    lineHeight: 16,
  },
  closeBtn: {
    padding: 2,
  },
  actionStack: {
    marginTop: 12,
    gap: 8,
  },
  enableBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  enableText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  secondaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  dismissText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
});
