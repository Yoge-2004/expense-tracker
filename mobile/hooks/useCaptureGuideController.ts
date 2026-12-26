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
} from '../services/notificationCapture';

export type WizardStep = 1 | 2 | 3 | 4;

export interface FeedbackBanner {
  tone: 'info' | 'success' | 'warning';
  text: string;
}

const INITIAL_STATUS: BackgroundSyncStatus = {
  runtime: 'unsupported',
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
};

/** Controller hook managing auto-capture setup wizard state and permission re-verification on return. */
export function useCaptureGuideController(
  visible: boolean,
  initialReturnedRestricted: boolean,
  onStatusChange?: () => void
) {
  const [status, setStatus] = useState<BackgroundSyncStatus>(INITIAL_STATUS);
  const [smsBlocked, setSmsBlocked] = useState(false);
  const [postNotifBlocked, setPostNotifBlocked] = useState(false);
  const [step, setStep] = useState<WizardStep>(1);
  const [feedbackBanner, setFeedbackBanner] = useState<FeedbackBanner | null>(null);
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
