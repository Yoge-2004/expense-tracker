/**
 * @file captureGuideTransitions.ts
 * @description Pure step-transition and feedback resolvers for useCaptureGuideController (SRP).
 */
import type { BackgroundSyncStatus } from '../../services/notifications/capture/notificationCapture';

export type WizardStep = 1 | 2 | 3 | 4;

export type PendingCaptureAction =
  | 'none'
  | 'try-access'
  | 'app-info'
  | 'enable-access'
  | 'battery'
  | 'notif-post';

export interface FeedbackBanner {
  tone: 'info' | 'success' | 'warning';
  text: string;
}

export interface CaptureTransitionResult {
  nextStep?: WizardStep;
  banner?: FeedbackBanner | null;
  haptic?: 'success' | 'light' | 'warning';
  clearPending?: boolean;
}

export const INITIAL_CAPTURE_STATUS: BackgroundSyncStatus = {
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

/** Resolves initial wizard step and banner when opening the setup modal. */
export function resolveInitialCaptureStep(
  next: BackgroundSyncStatus,
  restrictedSettingsPossible: boolean,
  initialReturnedRestricted: boolean
): CaptureTransitionResult {
  if (next.accessGranted && next.hasSmsPermission) {
    return { nextStep: 4, banner: null };
  }
  if (next.runtime === 'expo-go') {
    return { nextStep: 1, banner: null };
  }
  if (next.accessGranted) {
    return {
      nextStep: 3,
      banner: {
        tone: 'success',
        text: 'Notification access is active. Complete the checks below to finish setup.',
      },
    };
  }
  if (initialReturnedRestricted) {
    return {
      nextStep: 2,
      banner: {
        tone: 'info',
        text: 'Unlock "Allow restricted settings" in App info so Android enables the switch.',
      },
    };
  }
  return { nextStep: restrictedSettingsPossible ? 1 : 3, banner: null };
}

/** Resolves wizard step, feedback banner, and haptic cue after returning from Android settings. */
export function resolveReturnCaptureTransition(
  action: PendingCaptureAction,
  next: BackgroundSyncStatus
): CaptureTransitionResult {
  const requiredDone = next.accessGranted && next.hasSmsPermission;
  if (requiredDone && action === 'none') {
    return {};
  }
  if (requiredDone && (action === 'battery' || action === 'notif-post')) {
    return {
      clearPending: true,
      banner: {
        tone: 'success',
        text:
          next.ignoringBatteryOptimizations === false
            ? 'Settings refreshed. Battery optimization is still on, so Doze may delay closed-app sync.'
            : 'Settings verified. Background capture status updated.',
      },
    };
  }

  switch (action) {
    case 'try-access':
      return next.accessGranted
        ? {
            clearPending: true,
            haptic: 'success',
            nextStep: next.hasSmsPermission ? 4 : 3,
            banner: {
              tone: 'success',
              text: 'Notification access verified. Finish the remaining checks below.',
            },
          }
        : {
            clearPending: true,
            haptic: 'light',
            nextStep: 2,
            banner: {
              tone: 'info',
              text: 'Notification access is still off. If Android showed "Restricted setting", follow Step 2 to unlock it; otherwise jump to Step 3.',
            },
          };

    case 'app-info':
      return {
        clearPending: true,
        nextStep: 3,
        banner: {
          tone: 'info',
          text: 'Back from App info. Now tap Enable on UPI notification access below.',
        },
      };

    case 'enable-access':
      return next.accessGranted
        ? {
            clearPending: true,
            haptic: 'success',
            nextStep: next.hasSmsPermission ? 4 : 3,
            banner: {
              tone: 'success',
              text: next.hasSmsPermission
                ? 'Required permissions are verified.'
                : 'Notification access verified. Allow Bank SMS below to complete setup.',
            },
          }
        : {
            clearPending: true,
            haptic: 'warning',
            banner: {
              tone: 'warning',
              text: 'Notification access is still off. If the switch was greyed out, go back to Step 2.',
            },
          };

    case 'battery':
      return {
        clearPending: true,
        banner: {
          tone: next.ignoringBatteryOptimizations ? 'success' : 'warning',
          text: next.ignoringBatteryOptimizations
            ? 'Unrestricted battery enabled. Android Doze will not pause background sync.'
            : 'Battery optimization is still enabled. Android may delay closed-app sync until the phone wakes.',
        },
      };

    case 'notif-post':
      return {
        clearPending: true,
        banner: {
          tone: next.canPostNotifications ? 'success' : 'warning',
          text: next.canPostNotifications
            ? 'Confirmation alerts enabled.'
            : 'Confirmation alerts are off. Transactions will still record silently.',
        },
      };

    default:
      return { clearPending: true };
  }
}
