/**
 * @file useCaptureGuideController.ts
 * @description State, AppState verification loop, and Android/iOS permission actions for CaptureGuideModal.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import {
  type BackgroundSyncStatus,
  getBackgroundSyncStatus,
  getCaptureDiagnostics,
  openAppNotificationSettings,
  openBatteryOptimizationSettings,
  openCaptureAccessSettings,
  openCaptureAppInfo,
  requestPostNotificationsPermission,
  requestSmsPermissionWithStatus,
  setCapturePaused,
} from '../../services/notifications/capture/notificationCapture';
import {
  type FeedbackBanner,
  INITIAL_CAPTURE_STATUS,
  type PendingCaptureAction,
  type WizardStep,
  resolveInitialCaptureStep,
  resolveReturnCaptureTransition,
} from './captureGuideTransitions';

export type { FeedbackBanner, WizardStep };

/** Controller hook managing auto-capture setup wizard state and permission re-verification on return. */
export function useCaptureGuideController(
  visible: boolean,
  initialReturnedRestricted: boolean,
  onStatusChange?: () => void
) {
  const [status, setStatus] = useState<BackgroundSyncStatus>(INITIAL_CAPTURE_STATUS);
  const [smsBlocked, setSmsBlocked] = useState(false);
  const [postNotifBlocked, setPostNotifBlocked] = useState(false);
  const [step, setStep] = useState<WizardStep>(1);
  const [feedbackBanner, setFeedbackBanner] = useState<FeedbackBanner | null>(null);
  const [copiedWhich, setCopiedWhich] = useState<'pay' | 'sms' | null>(null);

  const pendingAction = useRef<PendingCaptureAction>('none');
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

      const transition = isReturnFromSettings
        ? resolveReturnCaptureTransition(pendingAction.current, next)
        : resolveInitialCaptureStep(next, diag.restrictedSettingsPossible, initialReturnedRestricted);

      if (transition.clearPending) pendingAction.current = 'none';
      if (transition.nextStep !== undefined) setStep(transition.nextStep);
      if (transition.banner !== undefined) setFeedbackBanner(transition.banner);
      if (transition.haptic === 'success') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else if (transition.haptic === 'warning') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      } else if (transition.haptic === 'light') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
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

  const handleOpenAccess = useCallback(
    (tag: 'try-access' | 'enable-access') => {
      if (!requireNativeGuard()) return;
      setCapturePaused(false);
      pendingAction.current = tag;
      openCaptureAccessSettings();
    },
    [requireNativeGuard]
  );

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

  return {
    status,
    smsBlocked,
    postNotifBlocked,
    step,
    setStep,
    feedbackBanner,
    copiedWhich,
    handleOpenAccess,
    handleOpenAppInfo,
    handleRequestSms,
    handleRequestPostNotifs,
    handleOpenBattery,
    handleCopyUrl,
  };
}
