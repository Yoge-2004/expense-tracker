/**
 * @file CaptureGuideModal.tsx
 * @description Interactive step-by-step guided wizard for Android 13+ Restricted Settings,
 * Notification Access, Bank SMS, Confirmation Alerts, and Battery Optimization — plus live
 * background sync health diagnostics so users see exactly why closed-app capture runs or stalls.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from './ThemedText';
import { ThemeColors, ensureColorContrast } from '../constants/theme';
import { AnimatedSheetModal, ModalHeader, PressScale } from './ui';
import {
  BackgroundSyncStatus,
  getBackgroundSyncStatus,
  getCaptureDiagnostics,
  openAppNotificationSettings,
  openBatteryOptimizationSettings,
  openCaptureAccessSettings,
  openCaptureAppInfo,
  requestPostNotificationsPermission,
  requestSmsPermissionWithStatus,
  setCapturePaused,
} from '../services/notificationCapture';

const IOS_TRANSACTION_URL = 'expensetracker://capture?amount=Amount&merchant=Merchant&direction=DEBIT';
const IOS_SMS_URL = 'expensetracker://capture?text=Shortcut%20Input';

interface CaptureGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onStatusChange?: () => void;
  colors: ThemeColors;
  initialReturnedRestricted?: boolean;
}

type WizardStep = 1 | 2 | 3 | 4;

const ERROR_LABELS: Record<string, string> = {
  auth_expired: 'Sign-in expired — sign out and sign back in to resume',
  categories_unavailable: 'Waiting for categories to load online',
  network: 'Offline or timed out — will retry automatically',
};

function describeSyncError(code: string): string {
  if (!code) return 'None';
  if (ERROR_LABELS[code]) return ERROR_LABELS[code];
  if (code.startsWith('http_')) return `Server error (${code.replace('http_', 'HTTP ')}) — will retry automatically`;
  return code;
}

function formatLastTime(ts: number): string {
  if (!ts || ts <= 0) return 'Not yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86_400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86_400)}d ago`;
}

/** Interactive setup guide explaining Android notification listener and SMS capture permissions. */
export function CaptureGuideModal({
  visible,
  onClose,
  onStatusChange,
  colors: c,
  initialReturnedRestricted = false,
}: CaptureGuideModalProps) {
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const isCenteredDialog = winWidth >= 600 || winHeight < 580;

  const [status, setStatus] = useState<BackgroundSyncStatus>({
    runtime: Platform.OS === 'android' ? 'unsupported' : 'unsupported',
    hasNativeBackgroundSync: false,
    hasSession: null,
    sessionExpired: false,
    queueSize: 0,
    accessGranted: false,
    hasSmsPermission: false,
    canPostNotifications: true,
    ignoringBatteryOptimizations: null,
    instantAlertsEnabled: true,
    isPaused: false,
    lastSyncAtMs: 0,
    lastRecordedAtMs: 0,
    lastSyncError: '',
  });
  const [smsBlocked, setSmsBlocked] = useState(false);
  const [postNotifBlocked, setPostNotifBlocked] = useState(false);
  const [step, setStep] = useState<WizardStep>(1);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    tone: 'info' | 'success' | 'warning';
    text: string;
  } | null>(null);
  const [copiedWhich, setCopiedWhich] = useState<'pay' | 'sms' | null>(null);

  const pendingAction = useRef<'none' | 'try-access' | 'app-info' | 'enable-access' | 'battery' | 'notif-post'>('none');
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  const verifyAndroidPermissions = useCallback(
    async (isReturnFromSettings: boolean) => {
      if (Platform.OS !== 'android') return;
      const next = await getBackgroundSyncStatus();
      const diag = getCaptureDiagnostics();
      setStatus(next);
      if (next.hasSmsPermission) setSmsBlocked(false);
      if (next.canPostNotifications) setPostNotifBlocked(false);
      onStatusChangeRef.current?.();

      const requiredDone = next.accessGranted && next.hasSmsPermission;
      if (requiredDone && (pendingAction.current === 'none' || !isReturnFromSettings)) {
        if (!isReturnFromSettings) {
          setStep(4);
          setFeedbackBanner(null);
        } else if (pendingAction.current === 'battery' || pendingAction.current === 'notif-post') {
          pendingAction.current = 'none';
          setFeedbackBanner({
            tone: 'success',
            text:
              next.ignoringBatteryOptimizations === false
                ? 'Settings refreshed. Battery optimization is still on, so Doze may delay closed-app sync.'
                : 'Settings verified. Background capture status updated.',
          });
        }
        return;
      }

      if (!isReturnFromSettings) {
        if (next.runtime === 'expo-go') {
          setStep(1);
          setFeedbackBanner(null);
        } else if (next.accessGranted) {
          setStep(3);
          setFeedbackBanner({
            tone: 'success',
            text: 'Notification access is active. Complete the checks below to finish setup.',
          });
        } else if (initialReturnedRestricted) {
          setStep(2);
          setFeedbackBanner({
            tone: 'info',
            text: 'Unlock "Allow restricted settings" in App info so Android enables the switch.',
          });
        } else if (!diag.restrictedSettingsPossible) {
          setStep(3);
          setFeedbackBanner(null);
        } else {
          setStep(1);
          setFeedbackBanner(null);
        }
        return;
      }

      const action = pendingAction.current;
      pendingAction.current = 'none';

      if (action === 'try-access') {
        if (next.accessGranted) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setFeedbackBanner({
            tone: 'success',
            text: 'Notification access verified. Finish the remaining checks below.',
          });
          setStep(next.hasSmsPermission ? 4 : 3);
        } else {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          setFeedbackBanner({
            tone: 'info',
            text: 'Notification access is still off. If Android showed "Restricted setting", follow Step 2 to unlock it; otherwise jump to Step 3.',
          });
          setStep(2);
        }
      } else if (action === 'app-info') {
        setFeedbackBanner({
          tone: 'info',
          text: 'Back from App info. Now tap Enable on UPI notification access below.',
        });
        setStep(3);
      } else if (action === 'enable-access') {
        if (next.accessGranted) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          setStep(next.hasSmsPermission ? 4 : 3);
          setFeedbackBanner({
            tone: 'success',
            text: next.hasSmsPermission
              ? 'Required permissions are verified.'
              : 'Notification access verified. Allow Bank SMS below to complete setup.',
          });
        } else {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          setFeedbackBanner({
            tone: 'warning',
            text: 'Notification access is still off. If the switch was greyed out, go back to Step 2.',
          });
        }
      } else if (action === 'battery') {
        setFeedbackBanner({
          tone: next.ignoringBatteryOptimizations ? 'success' : 'warning',
          text: next.ignoringBatteryOptimizations
            ? 'Unrestricted battery enabled. Android Doze will not pause background sync.'
            : 'Battery optimization is still enabled. Android may delay closed-app sync until the phone wakes.',
        });
      } else if (action === 'notif-post') {
        setFeedbackBanner({
          tone: next.canPostNotifications ? 'success' : 'warning',
          text: next.canPostNotifications
            ? 'Confirmation alerts enabled.'
            : 'Confirmation alerts are off. Transactions will still record silently.',
        });
      }
    },
    [initialReturnedRestricted]
  );

  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => {
      void verifyAndroidPermissions(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, verifyAndroidPermissions]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        void verifyAndroidPermissions(true);
      }
    });
    return () => sub.remove();
  }, [visible, verifyAndroidPermissions]);

  const requireNativeGuard = useCallback((): boolean => {
    if (status.runtime === 'expo-go') {
      setFeedbackBanner({
        tone: 'warning',
        text: 'Expo Go cannot read notifications or SMS. Install the standalone Expense Tracker APK to run these steps.',
      });
      return false;
    }
    return true;
  }, [status.runtime]);

  const handleOpenAccess = useCallback((tag: 'try-access' | 'enable-access') => {
    if (!requireNativeGuard()) return;
    setCapturePaused(false);
    pendingAction.current = tag;
    openCaptureAccessSettings();
  }, [requireNativeGuard]);

  const handleOpenAppInfo = useCallback(() => {
    if (!requireNativeGuard()) return;
    pendingAction.current = 'app-info';
    openCaptureAppInfo();
  }, [requireNativeGuard]);

  const handleRequestSms = useCallback(async () => {
    if (!requireNativeGuard()) return;
    setCapturePaused(false);
    const result = await requestSmsPermissionWithStatus();
    if (result === 'granted') {
      setSmsBlocked(false);
      await verifyAndroidPermissions(false);
    } else if (result === 'blocked') {
      setSmsBlocked(true);
      setFeedbackBanner({
        tone: 'warning',
        text: 'SMS permission is blocked by Android. Open App info -> Permissions -> SMS -> Allow.',
      });
    }
  }, [requireNativeGuard, verifyAndroidPermissions]);

  const handleRequestPostNotifs = useCallback(async () => {
    if (!requireNativeGuard()) return;
    if (postNotifBlocked) {
      pendingAction.current = 'notif-post';
      openAppNotificationSettings();
      return;
    }
    const result = await requestPostNotificationsPermission();
    if (result === 'granted') {
      setPostNotifBlocked(false);
      await verifyAndroidPermissions(false);
    } else if (result === 'blocked') {
      setPostNotifBlocked(true);
      setFeedbackBanner({
        tone: 'warning',
        text: 'Notifications are blocked. Open App notifications to allow confirmation alerts.',
      });
    }
  }, [postNotifBlocked, requireNativeGuard, verifyAndroidPermissions]);

  const handleOpenBattery = useCallback(() => {
    if (!requireNativeGuard()) return;
    pendingAction.current = 'battery';
    openBatteryOptimizationSettings();
  }, [requireNativeGuard]);

  const handleCopyUrl = useCallback(async (kind: 'pay' | 'sms', value: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopiedWhich(kind);
      setTimeout(() => setCopiedWhich((prev) => (prev === kind ? null : prev)), 2000);
    } catch {
      /* best effort */
    }
  }, []);

  const isIos = Platform.OS === 'ios';
  const isExpoGo = status.runtime === 'expo-go';
  const isLegacyNative = status.runtime === 'native-legacy';
  const isFullyHealthy =
    status.accessGranted &&
    status.hasSmsPermission &&
    status.hasNativeBackgroundSync &&
    !status.sessionExpired;
  const progressPct = step === 1 ? 25 : step === 2 ? 55 : step === 3 ? 85 : 100;
  const maxSheetHeight = Math.max(360, Math.min(winHeight * 0.9, isCenteredDialog ? 680 : winHeight * 0.9));

  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const successInk = ensureColorContrast(c.success, c.inputBg, 4.5);
  const warningInk = ensureColorContrast(c.warning, c.inputBg, 4.5);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.textMuted + '40'}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.surface,
          maxWidth: isCenteredDialog ? 540 : '100%',
          height: isCenteredDialog ? 640 : maxSheetHeight,
          borderRadius: isCenteredDialog ? 28 : 0,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
        },
      ]}
    >
      <View style={styles.headerWrap}>
        <ModalHeader
          colors={c}
          title={isIos ? 'iPhone capture' : 'Auto-capture setup'}
          subtitle={
            isIos
              ? 'Apple Shortcuts and clipboard detection'
              : step === 4
                ? 'Live permission and background sync status'
                : `Step ${step} of 4 · Auto-verifies when you return`
          }
          icon="flash-outline"
          onClose={onClose}
          closeLabel="Close capture setup guide"
        />
      </View>

      {!isIos && (
        <View style={styles.stepperWrap}>
          <View style={[styles.progressTrack, { backgroundColor: c.trackBg }]}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${progressPct}%`,
                  backgroundColor: step === 4 && isFullyHealthy ? c.success : step === 4 ? c.warning : c.primary,
                },
              ]}
            />
          </View>
          <View style={styles.stepDotsRow}>
            {(
              [
                { num: 1 as WizardStep, label: 'Start' },
                { num: 2 as WizardStep, label: 'Trust app' },
                { num: 3 as WizardStep, label: 'Verify' },
                { num: 4 as WizardStep, label: 'Health' },
              ] as const
            ).map((item) => {
              const done =
                item.num === 3
                  ? status.accessGranted && status.hasSmsPermission
                  : item.num < step && !isExpoGo;
              const active = step === item.num;
              return (
                <TouchableOpacity
                  key={item.num}
                  onPress={() => setStep(item.num)}
                  style={styles.stepDotBtn}
                  accessibilityRole="button"
                >
                  <View
                    style={[
                      styles.stepDot,
                      {
                        backgroundColor: done ? c.success : active ? c.primary : c.inputBg,
                      },
                    ]}
                  >
                    {done ? (
                      <Ionicons name="checkmark" size={11} color={c.onSuccess} />
                    ) : (
                      <Text
                        numeric
                        style={[
                          styles.stepDotNum,
                          { color: active ? c.onPrimary : c.textMuted },
                        ]}
                      >
                        {item.num}
                      </Text>
                    )}
                  </View>
                  <Text
                    style={[
                      styles.stepDotLabel,
                      { color: active ? c.text : done ? successInk : c.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollBody}
        bounces={false}
      >
        {!isIos && isExpoGo && (
          <View style={[styles.noticeCard, { backgroundColor: c.warning + '18' }]}>
            <Ionicons name="information-circle-outline" size={18} color={warningInk} style={styles.noticeIcon} />
            <Text style={[styles.noticeText, { color: c.text }]}>
              You are previewing inside <Text style={{ fontWeight: '700' }}>Expo Go</Text>. Android Notification Access and SMS receivers only work inside the installed Expense Tracker APK build.
            </Text>
          </View>
        )}

        {!isIos && isLegacyNative && (
          <View style={[styles.noticeCard, { backgroundColor: c.warning + '18' }]}>
            <Ionicons name="cloud-download-outline" size={18} color={warningInk} style={styles.noticeIcon} />
            <Text style={[styles.noticeText, { color: c.text }]}>
              This APK build predates native closed-app syncing. It queues alerts while closed and records them when you open the app. Install <Text style={{ fontWeight: '700' }}>v1.3.0+</Text> for instant background recording with automatic retries.
            </Text>
          </View>
        )}

        {isIos ? (
          <View style={styles.iosWrap}>
            <View style={[styles.noticeCard, { backgroundColor: c.inputBg }]}>
              <Ionicons name="lock-closed-outline" size={18} color={primaryInk} style={styles.noticeIcon} />
              <Text style={[styles.noticeText, { color: c.text }]}>
                iPhone keeps SMS and other apps&apos; notifications private. Log payments automatically using an{' '}
                <Text style={{ fontWeight: '700' }}>Apple Shortcut Automation</Text> or{' '}
                <Text style={{ fontWeight: '700' }}>Copy &amp; Open</Text>.
              </Text>
            </View>

            <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
              <Text style={[styles.stepHeading, { color: c.text }]}>Apple Pay or SMS Shortcut</Text>
              <Text style={[styles.stepBody, { color: c.textMuted }]}>
                1. Open <Text style={{ fontWeight: '700', color: c.text }}>Shortcuts</Text> →{' '}
                <Text style={{ fontWeight: '700', color: c.text }}>Automation</Text> → tap <Text style={{ fontWeight: '700', color: c.text }}>+</Text>.{'\n'}
                2. Pick <Text style={{ fontWeight: '700', color: c.text }}>Transaction</Text> or{' '}
                <Text style={{ fontWeight: '700', color: c.text }}>Message</Text> → select{' '}
                <Text style={{ fontWeight: '700', color: c.text }}>Run Immediately</Text>.{'\n'}
                3. Add <Text style={{ fontWeight: '700', color: c.text }}>Open URLs</Text> and paste one of these:
              </Text>

              {(
                [
                  { id: 'pay' as const, label: 'Apple Pay automation', url: IOS_TRANSACTION_URL },
                  { id: 'sms' as const, label: 'Bank SMS automation', url: IOS_SMS_URL },
                ] as const
              ).map((entry) => (
                <View key={entry.id} style={[styles.codeBox, { backgroundColor: c.surface }]}>
                  <Text style={[styles.codeLabel, { color: c.textMuted }]}>{entry.label}</Text>
                  <Text style={[styles.codeText, { color: c.text }]} numberOfLines={2}>
                    {entry.url}
                  </Text>
                  <PressScale
                    onPress={() => void handleCopyUrl(entry.id, entry.url)}
                    haptic="light"
                    style={[styles.copyBtn, { backgroundColor: c.cardTotalBg }]}
                  >
                    <Ionicons
                      name={copiedWhich === entry.id ? 'checkmark-circle' : 'copy-outline'}
                      size={14}
                      color={primaryInk}
                    />
                    <Text style={[styles.copyBtnText, { color: primaryInk }]}>
                      {copiedWhich === entry.id ? 'Copied' : 'Copy URL'}
                    </Text>
                  </PressScale>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <Animated.View key={`guide-step-${step}`} entering={FadeIn.duration(180)} style={styles.stepStack}>
            {feedbackBanner && (
              <View
                style={[
                  styles.noticeCard,
                  {
                    backgroundColor:
                      (feedbackBanner.tone === 'success'
                        ? c.success
                        : feedbackBanner.tone === 'warning'
                          ? c.warning
                          : c.primary) + '1A',
                  },
                ]}
              >
                <Ionicons
                  name={
                    feedbackBanner.tone === 'success'
                      ? 'checkmark-circle'
                      : feedbackBanner.tone === 'warning'
                        ? 'alert-circle'
                        : 'sparkles-outline'
                  }
                  size={18}
                  color={
                    feedbackBanner.tone === 'success'
                      ? successInk
                      : feedbackBanner.tone === 'warning'
                        ? warningInk
                        : primaryInk
                  }
                  style={styles.noticeIcon}
                />
                <Text style={[styles.noticeText, { color: c.text }]}>{feedbackBanner.text}</Text>
              </View>
            )}

            {step === 1 && (
              <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
                <Text style={[styles.stepHeading, { color: c.text }]}>
                  1. Open notification access once
                </Text>
                <Text style={[styles.stepBody, { color: c.textMuted }]}>
                  Find <Text style={{ fontWeight: '700', color: c.text }}>Expense Tracker</Text> in Android&apos;s Notification access screen and try turning the switch on.
                </Text>

                <View style={[styles.hintBox, { backgroundColor: c.surface }]}>
                  <Ionicons name="shield-checkmark-outline" size={16} color={primaryInk} style={styles.noticeIcon} />
                  <Text style={[styles.hintText, { color: c.textMuted }]}>
                    On sideloaded Android 13–15 APKs, Android may block the switch once with{' '}
                    <Text style={{ fontWeight: '700', color: c.text }}>&quot;Restricted setting&quot;</Text>. Tap{' '}
                    <Text style={{ fontWeight: '700', color: c.text }}>OK</Text> and return here to unlock it in Step 2.
                  </Text>
                </View>

                <PressScale
                  onPress={() => handleOpenAccess('try-access')}
                  haptic="light"
                  style={[styles.primaryBtn, { backgroundColor: c.primary }]}
                  accessibilityLabel="Open notification access"
                >
                  <Ionicons name="notifications-outline" size={17} color={c.onPrimary} />
                  <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>Open notification access</Text>
                </PressScale>

                <TouchableOpacity onPress={() => setStep(2)} style={styles.skipLink}>
                  <Text style={[styles.skipLinkText, { color: c.textMuted }]}>
                    Already saw &quot;Restricted setting&quot;? Go to Step 2 →
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {step === 2 && (
              <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
                <Text style={[styles.stepHeading, { color: c.text }]}>
                  2. Allow restricted settings
                </Text>
                <Text style={[styles.stepBody, { color: c.textMuted }]}>
                  Android requires one manual trust step for sideloaded apps before enabling Notification access.
                </Text>

                <View style={[styles.mockupCard, { backgroundColor: c.surface }]}>
                  <View style={[styles.mockupTopBar, { borderBottomColor: c.border }]}>
                    <View style={styles.mockupLeft}>
                      <Ionicons name="arrow-back" size={15} color={c.textMuted} />
                      <Text style={[styles.mockupBarTitle, { color: c.text }]}>App info</Text>
                    </View>
                    <View style={[styles.mockupDotsHighlight, { backgroundColor: c.cardTotalBg }]}>
                      <Ionicons name="ellipsis-vertical" size={15} color={primaryInk} />
                    </View>
                  </View>

                  <View style={styles.mockupMenuPreview}>
                    <View style={[styles.mockupPopup, { backgroundColor: c.cardTotalBg }]}>
                      <Ionicons name="shield-checkmark-outline" size={15} color={primaryInk} />
                      <Text style={[styles.mockupPopupText, { color: c.text }]}>Allow restricted settings</Text>
                    </View>
                  </View>

                  <View style={styles.miniSteps}>
                    <Text style={[styles.miniStepText, { color: c.textMuted }]}>
                      <Text style={{ fontWeight: '700', color: primaryInk }}>A.</Text> Motorola &amp; Pixel: tap the{' '}
                      <Text style={{ fontWeight: '700', color: c.text }}>⋮ three dots</Text> at the top-right.
                    </Text>
                    <Text style={[styles.miniStepText, { color: c.textMuted }]}>
                      <Text style={{ fontWeight: '700', color: primaryInk }}>B.</Text> Samsung, OnePlus &amp; Xiaomi: scroll to the bottom of App info for{' '}
                      <Text style={{ fontWeight: '700', color: c.text }}>Allow restricted settings</Text>.
                    </Text>
                    <Text style={[styles.miniStepText, { color: c.textMuted }]}>
                      <Text style={{ fontWeight: '700', color: primaryInk }}>C.</Text> Confirm with your PIN or fingerprint, then press Back to continue.
                    </Text>
                  </View>
                </View>

                <PressScale
                  onPress={handleOpenAppInfo}
                  haptic="light"
                  style={[styles.primaryBtn, { backgroundColor: c.primary }]}
                  accessibilityLabel="Open app info"
                >
                  <Ionicons name="settings-outline" size={17} color={c.onPrimary} />
                  <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>Open app info</Text>
                </PressScale>

                <TouchableOpacity onPress={() => setStep(3)} style={styles.skipLink}>
                  <Text style={[styles.skipLinkText, { color: c.textMuted }]}>
                    Already allowed restricted settings → Continue
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {step === 3 && (
              <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
                <Text style={[styles.stepHeading, { color: c.text }]}>
                  3. Verify &amp; optimize
                </Text>
                <Text style={[styles.stepBody, { color: c.textMuted }]}>
                  Every switch updates automatically when you return to the app.
                </Text>

                <PermRow
                  colors={c}
                  icon={status.accessGranted ? 'checkmark-circle' : 'notifications-outline'}
                  title="UPI notification access"
                  subtitle={status.accessGranted ? 'Verified · GPay, PhonePe, Paytm' : 'Required for UPI & bank alerts'}
                  done={status.accessGranted}
                  actionLabel="Enable"
                  onAction={() => handleOpenAccess('enable-access')}
                />

                <PermRow
                  colors={c}
                  icon={status.hasSmsPermission ? 'checkmark-circle' : 'chatbubble-ellipses-outline'}
                  title="Bank SMS alerts"
                  subtitle={
                    status.hasSmsPermission
                      ? 'Verified · debit & credit texts'
                      : smsBlocked
                        ? 'Blocked — allow in App info'
                        : 'Required for bank SMS parsing'
                  }
                  done={status.hasSmsPermission}
                  actionLabel={smsBlocked ? 'App info' : 'Allow'}
                  onAction={() => (smsBlocked ? handleOpenAppInfo() : void handleRequestSms())}
                />

                <PermRow
                  colors={c}
                  icon={status.canPostNotifications ? 'checkmark-circle' : 'alert-circle-outline'}
                  title="Confirmation alerts"
                  subtitle={
                    status.canPostNotifications
                      ? 'Active · shows auto-logged amounts'
                      : 'Recommended · otherwise entries save silently'
                  }
                  done={status.canPostNotifications}
                  actionLabel={postNotifBlocked ? 'Settings' : 'Allow'}
                  onAction={() => void handleRequestPostNotifs()}
                  optional
                />

                <PermRow
                  colors={c}
                  icon={status.ignoringBatteryOptimizations === true ? 'checkmark-circle' : 'battery-charging-outline'}
                  title="Unrestricted battery"
                  subtitle={
                    status.ignoringBatteryOptimizations === true
                      ? 'Active · Doze will not delay sync'
                      : status.ignoringBatteryOptimizations === null
                        ? 'Available on APK v1.3.0+ · set Battery to Unrestricted'
                        : 'Recommended · prevents Android Doze delays'
                  }
                  done={status.ignoringBatteryOptimizations === true}
                  actionLabel="Settings"
                  onAction={handleOpenBattery}
                  optional
                />

                {!status.accessGranted && (
                  <TouchableOpacity onPress={() => setStep(2)} style={styles.skipLink}>
                    <Text style={[styles.skipLinkText, { color: primaryInk }]}>
                      Switch still greyed out? Back to Step 2
                    </Text>
                  </TouchableOpacity>
                )}

                <PressScale
                  onPress={() => setStep(4)}
                  haptic="light"
                  style={[styles.secondaryBtn, { backgroundColor: c.surface }]}
                >
                  <Text style={[styles.secondaryBtnText, { color: c.text }]}>View sync health</Text>
                </PressScale>
              </View>
            )}

            {step === 4 && (
              <View style={[styles.stepCard, { backgroundColor: c.inputBg }]}>
                <View style={styles.healthHero}>
                  <View
                    style={[
                      styles.doneIconCircle,
                      {
                        backgroundColor:
                          status.accessGranted && status.hasSmsPermission && status.hasNativeBackgroundSync && !status.sessionExpired
                            ? c.success + '22'
                            : c.warning + '22',
                      },
                    ]}
                  >
                    <Ionicons
                      name={
                        status.accessGranted && status.hasSmsPermission && status.hasNativeBackgroundSync && !status.sessionExpired
                          ? 'checkmark-done'
                          : 'pulse-outline'
                      }
                      size={26}
                      color={
                        status.accessGranted && status.hasSmsPermission && status.hasNativeBackgroundSync && !status.sessionExpired
                          ? successInk
                          : warningInk
                      }
                    />
                  </View>
                  <Text style={[styles.doneTitle, { color: c.text }]}>
                    {status.accessGranted && status.hasSmsPermission && status.hasNativeBackgroundSync && !status.sessionExpired
                      ? 'Background capture ready'
                      : 'Background sync health'}
                  </Text>
                  <Text style={[styles.doneSub, { color: c.textMuted }]}>
                    OTPs and personal chats are ignored. Failed syncs retry automatically with Android JobScheduler once online.
                  </Text>
                </View>

                <View style={[styles.diagCard, { backgroundColor: c.surface }]}>
                  <DiagRow
                    colors={c}
                    label="Closed-app worker"
                    value={
                      status.runtime === 'native-v2'
                        ? 'Active (v1.3.0+)'
                        : status.runtime === 'native-legacy'
                          ? 'Legacy (syncs on open)'
                          : 'Expo Go (unavailable)'
                    }
                    tone={status.runtime === 'native-v2' ? 'ok' : 'warn'}
                  />
                  <DiagRow
                    colors={c}
                    label="Saved sign-in session"
                    value={
                      status.hasSession === null
                        ? 'Unavailable'
                        : status.sessionExpired
                          ? 'Expired — sign in again'
                          : status.hasSession
                            ? 'Active'
                            : 'Not signed in'
                    }
                    tone={status.hasSession === true ? 'ok' : 'warn'}
                  />
                  <DiagRow
                    colors={c}
                    label="Pending queue"
                    value={status.queueSize === 0 ? '0 queued' : `${status.queueSize} waiting`}
                    tone={status.queueSize === 0 ? 'ok' : 'warn'}
                  />
                  <DiagRow
                    colors={c}
                    label="Battery mode"
                    value={
                      status.ignoringBatteryOptimizations === null
                        ? 'Unknown'
                        : status.ignoringBatteryOptimizations
                          ? 'Unrestricted'
                          : 'Optimized (may delay)'
                    }
                    tone={status.ignoringBatteryOptimizations === true ? 'ok' : 'warn'}
                  />
                  <DiagRow
                    colors={c}
                    label="Last background sync"
                    value={formatLastTime(status.lastSyncAtMs)}
                    tone="muted"
                  />
                  {status.lastSyncError ? (
                    <DiagRow
                      colors={c}
                      label="Last issue"
                      value={describeSyncError(status.lastSyncError)}
                      tone="warn"
                    />
                  ) : null}
                </View>

                {status.ignoringBatteryOptimizations === false && (
                  <PressScale
                    onPress={handleOpenBattery}
                    haptic="light"
                    style={[styles.secondaryBtn, { backgroundColor: c.cardTotalBg }]}
                  >
                    <Text style={[styles.secondaryBtnText, { color: primaryInk }]}>
                      Set battery to Unrestricted
                    </Text>
                  </PressScale>
                )}

                <PressScale
                  onPress={onClose}
                  haptic="medium"
                  style={[styles.primaryBtn, { backgroundColor: c.primary }]}
                  accessibilityLabel="Finish setup guide"
                >
                  <Text style={[styles.primaryBtnText, { color: c.onPrimary }]}>Done</Text>
                </PressScale>
              </View>
            )}
          </Animated.View>
        )}
      </ScrollView>
    </AnimatedSheetModal>
  );
}

interface PermRowProps {
  colors: ThemeColors;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  done: boolean;
  actionLabel: string;
  onAction: () => void;
  optional?: boolean;
}

function PermRow({ colors: c, icon, title, subtitle, done, actionLabel, onAction, optional }: PermRowProps) {
  const accent = done ? c.success : optional ? c.warning : c.primary;
  const accentInk = ensureColorContrast(accent, c.surface, 4.2);
  return (
    <View style={[styles.permRow, { backgroundColor: c.surface }]}>
      <View style={styles.permLeft}>
        <View style={[styles.permIcon, { backgroundColor: accent + '1E' }]}>
          <Ionicons name={icon} size={18} color={accentInk} />
        </View>
        <View style={styles.permTextWrap}>
          <Text style={[styles.permTitle, { color: c.text }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[styles.permSub, { color: done ? accentInk : c.textMuted }]} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
      </View>
      {!done && (
        <PressScale
          onPress={onAction}
          haptic="light"
          style={[styles.permBtn, { backgroundColor: c.primary }]}
        >
          <Text style={[styles.permBtnText, { color: c.onPrimary }]}>{actionLabel}</Text>
        </PressScale>
      )}
    </View>
  );
}

function DiagRow({
  colors: c,
  label,
  value,
  tone,
}: {
  colors: ThemeColors;
  label: string;
  value: string;
  tone: 'ok' | 'warn' | 'muted';
}) {
  const valueColor =
    tone === 'ok'
      ? ensureColorContrast(c.success, c.surface, 4.2)
      : tone === 'warn'
        ? ensureColorContrast(c.warning, c.surface, 4.2)
        : c.textMuted;
  return (
    <View style={styles.diagRow}>
      <Text style={[styles.diagLabel, { color: c.textMuted }]}>{label}</Text>
      <Text numeric style={[styles.diagValue, { color: valueColor }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    width: '100%',
    alignSelf: 'center',
    overflow: 'hidden',
  },
  headerWrap: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 8,
  },
  stepperWrap: {
    paddingHorizontal: 20,
    marginBottom: 12,
    gap: 10,
  },
  progressTrack: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  stepDotsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  stepDotBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 0,
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepDotNum: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  stepDotLabel: {
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 1,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingBottom: 28,
    gap: 12,
  },
  iosWrap: {
    gap: 12,
  },
  stepStack: {
    gap: 12,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 16,
    padding: 13,
    gap: 10,
  },
  noticeIcon: {
    marginTop: 1,
    flexShrink: 0,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },
  stepCard: {
    borderRadius: 20,
    padding: 16,
    gap: 12,
  },
  stepHeading: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  stepBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  hintBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 14,
    padding: 12,
    gap: 9,
  },
  hintText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17.5,
  },
  mockupCard: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  mockupTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mockupLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mockupBarTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  mockupDotsHighlight: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockupMenuPreview: {
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  mockupPopup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  mockupPopupText: {
    fontSize: 12,
    fontWeight: '600',
  },
  miniSteps: {
    padding: 12,
    gap: 6,
  },
  miniStepText: {
    fontSize: 12,
    lineHeight: 17,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 18,
  },
  primaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  secondaryBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  secondaryBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  skipLink: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  skipLinkText: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
    borderRadius: 14,
  },
  permLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  permTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  permIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  permTitle: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  permSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  permBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    flexShrink: 0,
  },
  permBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  healthHero: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  doneIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
  },
  doneSub: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  diagCard: {
    borderRadius: 14,
    padding: 12,
    gap: 9,
  },
  diagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  diagLabel: {
    fontSize: 12,
    flexShrink: 0,
  },
  diagValue: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
  },
  codeBox: {
    borderRadius: 12,
    padding: 11,
    gap: 6,
  },
  codeLabel: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  codeText: {
    fontSize: 11.5,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
  },
  copyBtnText: {
    fontSize: 12,
    fontWeight: '600',
  },
});
