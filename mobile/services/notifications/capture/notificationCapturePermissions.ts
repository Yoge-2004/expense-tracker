/**
 * @file notificationCapturePermissions.ts
 * @description Android notification-listener / SMS permission checks, system settings
 * navigation, setup diagnostics, and background sync status reporting for transaction capture.
 */
import { DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import native, { SetupDiagnostics } from '../../../modules/notification-capture';
import {
  BackgroundSyncStatus,
  CaptureRuntime,
  getCaptureRuntime,
  isBackgroundSyncSupported,
  readBackgroundSyncStatus,
} from './notificationCaptureSyncStatus';

export type { BackgroundSyncStatus, CaptureRuntime };
export { getCaptureRuntime, isBackgroundSyncSupported };

export type CaptureState = 'unsupported' | 'needs-access' | 'paused' | 'active';
export type SmsPermissionStatus = 'granted' | 'denied' | 'blocked';

export const CAPTURE_STATUS_EVENT = 'expenseTracker:captureStatusChanged';

/** Checks whether Android notification-listener access is currently enabled for transaction capture. */
export function isNotificationAccessGranted(): boolean {
  if (!native || Platform.OS !== 'android') return false;
  try {
    return native.isAccessGranted();
  } catch {
    return false;
  }
}

/** Checks whether Android runtime SMS read permission is granted. */
export async function hasSmsPermission(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const hasReceive = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECEIVE_SMS);
    const hasRead = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
    return hasReceive || hasRead;
  } catch {
    return false;
  }
}

/** Requests Android SMS permission and returns a detailed grant/denial status. */
export async function requestSmsPermissionWithStatus(): Promise<SmsPermissionStatus> {
  if (Platform.OS !== 'android') return 'denied';
  try {
    const results = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
      PermissionsAndroid.PERMISSIONS.READ_SMS,
    ]);
    const receive = results[PermissionsAndroid.PERMISSIONS.RECEIVE_SMS];
    const read = results[PermissionsAndroid.PERMISSIONS.READ_SMS];
    if (
      receive === PermissionsAndroid.RESULTS.GRANTED ||
      read === PermissionsAndroid.RESULTS.GRANTED
    ) {
      return 'granted';
    }
    if (
      receive === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN &&
      read === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN
    ) {
      return 'blocked';
    }
    return 'denied';
  } catch {
    return 'denied';
  }
}

/** Requests Android SMS permission and resolves to a boolean grant flag. */
export async function requestSmsPermission(): Promise<boolean> {
  return (await requestSmsPermissionWithStatus()) === 'granted';
}

/** Reads the current native transaction-capture queue and permission state. */
export function getCaptureState(): CaptureState {
  if (!native || Platform.OS !== 'android') return 'unsupported';
  try {
    if (!native.isAccessGranted()) return 'needs-access';
    return native.isPaused() ? 'paused' : 'active';
  } catch {
    return 'unsupported';
  }
}

/** Opens Android's Notification access screen. Returns which screen opened, or null when unsupported. */
export function openCaptureAccessSettings(): 'detail' | 'list' | 'app' | null {
  if (!native || Platform.OS !== 'android') return null;
  try {
    return native.openAccessSettings();
  } catch {
    return null;
  }
}

/** Opens this app's App info page (for "Allow restricted settings" on sideloaded builds). */
export function openCaptureAppInfo(): boolean {
  if (!native || Platform.OS !== 'android') return false;
  try {
    return native.openAppInfo();
  } catch {
    return false;
  }
}

/** Reports Android SDK level and whether restricted-settings unlock is likely needed for sideloaded APKs. */
export function getCaptureDiagnostics(): SetupDiagnostics {
  const androidVersion = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version) || 0;
  if (!native || Platform.OS !== 'android') {
    return { sdkInt: androidVersion, installerPackage: '', restrictedSettingsPossible: false };
  }
  try {
    const diag = native.getSetupDiagnostics?.();
    if (diag && typeof diag.sdkInt === 'number') {
      return diag;
    }
  } catch {
    /* fallback below for older native builds */
  }
  return {
    sdkInt: androidVersion,
    installerPackage: '',
    restrictedSettingsPossible: androidVersion >= 33,
  };
}

/** Pauses or resumes automatic background transaction capture. */
export function setCapturePaused(paused: boolean): void {
  if (!native || Platform.OS !== 'android') return;
  try {
    native.setPaused(paused);
    DeviceEventEmitter.emit(CAPTURE_STATUS_EVENT, { paused });
  } catch {
    /* best effort */
  }
}

/** Checks whether the app is permitted to post local notifications on Android. */
export async function canPostNotifications(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (native && typeof native.canPostNotifications === 'function') {
    try {
      return native.canPostNotifications();
    } catch {
      /* fallback below */
    }
  }
  const sdk = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version) || 0;
  if (sdk < 33) return true;
  try {
    return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  } catch {
    return false;
  }
}

/** Requests Android 13+ POST_NOTIFICATIONS runtime permission. */
export async function requestPostNotificationsPermission(): Promise<SmsPermissionStatus> {
  if (Platform.OS !== 'android') return 'granted';
  const sdk = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version) || 0;
  if (sdk < 33) return 'granted';
  try {
    const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    if (result === PermissionsAndroid.RESULTS.GRANTED) return 'granted';
    if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) return 'blocked';
    return 'denied';
  } catch {
    return 'denied';
  }
}

/** Opens the system notification settings page for this app, falling back to App Info. */
export function openAppNotificationSettings(): boolean {
  if (!native || Platform.OS !== 'android') return false;
  try {
    if (typeof native.openAppNotificationSettings === 'function') {
      return native.openAppNotificationSettings();
    }
  } catch {
    /* fallback below */
  }
  return openCaptureAppInfo();
}

/** Opens Android battery optimization settings for this app, falling back to App Info. */
export function openBatteryOptimizationSettings(): boolean {
  if (!native || Platform.OS !== 'android') return false;
  try {
    if (typeof native.openBatteryOptimizationSettings === 'function') {
      return native.openBatteryOptimizationSettings();
    }
  } catch {
    /* fallback below */
  }
  return openCaptureAppInfo();
}

/** Returns consolidated background-sync and permission diagnostics for transaction capture. */
export async function getBackgroundSyncStatus(): Promise<BackgroundSyncStatus> {
  return readBackgroundSyncStatus({ hasSmsPermission, canPostNotifications });
}
