/**
 * @file NotificationCaptureCard.tsx
 * @description Profile card for automatic bank / UPI notification & SMS capture (Android only).
 * Explains exactly what is read, and enables both SMS Read and Android Notification access.
 */

import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import { CaptureGuideModal } from '../CaptureGuideModal';
import { ThemeColors } from '../../constants/theme';
import { useAlert } from '../../context/AlertContext';
import {
  CaptureState,
  getCaptureDiagnostics,
  getCaptureState,
  hasSmsPermission,
  isNotificationAccessGranted,
  openCaptureAccessSettings,
  openCaptureAppInfo,
  requestSmsPermissionWithStatus,
  setCapturePaused,
} from '../../services/notificationCapture';

export const NotificationCaptureCard = memo(function NotificationCaptureCard({
  colors: c,
}: {
  colors: ThemeColors;
}) {
  const { showAlert } = useAlert();
  const [state, setState] = useState<CaptureState>(() => getCaptureState());
  const [hasSms, setHasSms] = useState(false);
  const [hasNotif, setHasNotif] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [returnedRestricted, setReturnedRestricted] = useState(false);
  const waitingForGrant = useRef(false);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    const nextState = getCaptureState();
    const nextNotif = isNotificationAccessGranted();
    const nextSms = await hasSmsPermission();
    if (!mountedRef.current) return;
    setState(nextState);
    setHasNotif(nextNotif);
    setHasSms(nextSms);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    return () => {
      mountedRef.current = false;
    };
  }, [refresh]);

  const showRestrictedHelp = useCallback(() => {
    setReturnedRestricted(true);
    setGuideOpen(true);
  }, []);

  // On return from Settings: re-check
  useEffect(() => {
    let active = true;
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void refresh().then(() => {
        if (!active || !mountedRef.current) return;
        const now = getCaptureState();
        if (waitingForGrant.current) {
          waitingForGrant.current = false;
          if (now === 'needs-access') showRestrictedHelp();
          else if (now === 'active') {
            showAlert('Capture is on', 'Bank SMS and UPI debits will be recorded automatically.', undefined, 'success');
          }
        }
      });
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [showAlert, showRestrictedHelp, refresh]);

  const enableAll = useCallback(async () => {
    setCapturePaused(false);

    // Always open the interactive guided wizard when either Notification Access or SMS isn't enabled yet
    // so the user gets visual Android Restricted Settings steps, direct Settings deep-links, and auto-verification.
    if (!isNotificationAccessGranted() || !hasSms) {
      setReturnedRestricted(false);
      setGuideOpen(true);
      return;
    }

    // 2. Request SMS permission only if not already granted
    let smsOk: boolean = hasSms;
    let smsBlocked = false;
    if (!smsOk) {
      const smsStatus = await requestSmsPermissionWithStatus();
      if (!mountedRef.current) return;
      smsOk = smsStatus === 'granted';
      smsBlocked = smsStatus === 'blocked';
      setHasSms(smsOk);
    }

    // 2. Skip Android Notification Access prompt if already granted
    if (isNotificationAccessGranted()) {
      await refresh();
      if (smsBlocked) {
        showAlert(
          'SMS Permission Blocked',
          'Notification access is active, but SMS permission was denied permanently. Enable SMS under App info -> Permissions to capture bank texts too.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Open App info', onPress: () => { openCaptureAppInfo(); } },
          ],
          'info'
        );
      } else if (smsOk) {
        showAlert('Capture is on', 'Bank SMS and UPI debits will be recorded automatically.', undefined, 'success');
      }
      return;
    }

    // 3. Guide user to Notification Access for UPI apps
    showAlert(
      'Record UPI and Bank Debits?',
      smsBlocked
        ? 'SMS permission is currently blocked in Android Settings (enable it in App info -> Permissions). Tap Open Settings to turn on Notification access for Google Pay, PhonePe, and Paytm.'
        : 'Android will ask you to switch on Notification access so Google Pay, PhonePe, and Paytm alerts can also be read. Only money transactions are kept; OTPs and personal chats are completely ignored. Nothing leaves your phone.',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => void refresh() },
        ...(smsBlocked ? [{ text: 'App info (SMS)', onPress: () => { openCaptureAppInfo(); } }] : []),
        {
          text: 'Open Settings',
          onPress: () => {
            waitingForGrant.current = true;
            openCaptureAccessSettings();
          },
        },
      ],
      'info'
    );
  }, [hasSms, showAlert, refresh]);

  const togglePause = useCallback(() => {
    setCapturePaused(state === 'active');
    void refresh();
  }, [state, refresh]);

  if (Platform.OS === 'ios') {
    return (
      <View style={[styles.block, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={styles.row}>
          <View style={styles.left}>
            <View style={[styles.iconBox, { backgroundColor: c.primary + '18' }]}>
              <Ionicons name="phone-portrait-outline" size={20} color={c.primary} />
            </View>
            <View style={styles.texts}>
              <Text style={[styles.title, { color: c.text }]}>iPhone transaction capture</Text>
              <Text style={[styles.sub, { color: c.textMuted }]}>
                Use Apple Shortcuts &amp; Clipboard detection (iOS blocks silent SMS/notification reading).
              </Text>
            </View>
          </View>
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => setGuideOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open iPhone transaction capture guide"
            style={[styles.button, { backgroundColor: c.primary + '18', borderColor: c.primary + '55' }]}
          >
            <Text style={[styles.buttonText, { color: c.primary }]}>Setup</Text>
          </TouchableOpacity>
        </View>
        <CaptureGuideModal
          visible={guideOpen}
          onClose={() => setGuideOpen(false)}
          colors={c}
        />
      </View>
    );
  }

  if (state === 'unsupported') return null;

  const isFullyActive = state === 'active' && hasSms;
  const isPartiallyActive = state === 'active' || hasSms;

  let subtitle = 'Off. Record bank SMS and UPI debits automatically.';
  if (state === 'paused') {
    subtitle = 'Paused. Detection is temporarily disabled.';
  } else if (isFullyActive) {
    subtitle = 'Active. Bank SMS and UPI payments are recorded automatically.';
  } else if (isPartiallyActive) {
    subtitle = hasNotif
      ? 'UPI apps active · Grant SMS permission for bank text alerts.'
      : 'Bank SMS active · Grant Notification access for UPI apps.';
  }

  return (
    <View style={[styles.block, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.row}>
        <View style={styles.left}>
          <View style={[styles.iconBox, { backgroundColor: c.primary + '18' }]}>
            <Ionicons name="notifications-circle-outline" size={20} color={c.primary} />
          </View>
          <View style={styles.texts}>
            <Text style={[styles.title, { color: c.text }]}>Automatic transaction capture</Text>
            <Text style={[styles.sub, { color: c.textMuted }]}>{subtitle}</Text>
          </View>
        </View>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={!isPartiallyActive ? () => { void enableAll(); } : togglePause}
          accessibilityRole="button"
          accessibilityLabel="Automatic transaction capture action"
          style={[styles.button, { backgroundColor: c.primary + '18', borderColor: c.primary + '55' }]}
        >
          <Text style={[styles.buttonText, { color: c.primary }]}>
            {!isPartiallyActive ? 'Enable' : state === 'active' ? 'Pause' : 'Resume'}
          </Text>
        </TouchableOpacity>
      </View>
      {isPartiallyActive && (!hasSms || !hasNotif) && (
        <View style={[styles.secondaryRow, { borderTopColor: c.border }]}>
          <Text style={[styles.partialNotice, { color: c.textMuted }]}>
            {!hasSms ? '• Bank SMS permission is missing' : '• UPI Notification access is missing'}
          </Text>
          <TouchableOpacity
            onPress={() => {
              setReturnedRestricted(false);
              setGuideOpen(true);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Complete transaction capture setup"
          >
            <Text style={[styles.completeBtnText, { color: c.primary }]}>Setup Guide</Text>
          </TouchableOpacity>
        </View>
      )}
      {!isPartiallyActive && (
        <View style={[styles.secondaryRow, { borderTopColor: c.border }]}>
          <Text style={[styles.partialNotice, { color: c.textMuted }]}>
            Switch greyed out on Android 13+?
          </Text>
          <TouchableOpacity
            onPress={() => {
              setReturnedRestricted(true);
              setGuideOpen(true);
            }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="View restricted settings help"
          >
            <Text style={[styles.completeBtnText, { color: c.primary }]}>Restricted Settings Guide</Text>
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
  block: { borderRadius: 22, borderWidth: StyleSheet.hairlineWidth, marginBottom: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  secondaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, paddingHorizontal: 16, borderTopWidth: StyleSheet.hairlineWidth },
  left: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  iconBox: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  texts: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 11.5, marginTop: 2 },
  partialNotice: { fontSize: 11.5, fontWeight: '500' },
  completeBtnText: { fontSize: 12, fontWeight: '700' },
  button: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, borderWidth: 1 },
  buttonText: { fontSize: 12.5, fontWeight: '700' },
});
