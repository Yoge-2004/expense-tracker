/**
 * @file notificationCapturePermissions.ts
 * @description Android notification-listener / SMS permission checks, system settings
 * navigation, setup diagnostics, and background sync status reporting for transaction capture.
 */
import { DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import native, { SetupDiagnostics } from '../modules/notification-capture';
import { getInstantDebitAlertsEnabled } from './notifications';

export type CaptureState = 'unsupported' | 'needs-access' | 'paused' | 'active';
export type SmsPermissionStatus = 'granted' | 'denied' | 'blocked';
export type CaptureRuntime = 'native-v2' | 'native-legacy' | 'expo-go' | 'unsupported';

export interface BackgroundSyncStatus {
  runtime: CaptureRuntime;
  hasNativeBackgroundSync: boolean;
  hasSession: boolean | null;
  sessionExpired: boolean;
  queueSize: number;
  accessGranted: boolean;
  hasSmsPermission: boolean;
  canPostNotifications: boolean;
  ignoringBatteryOptimizations: boolean | null;
  instantAlertsEnabled: boolean;
  isPaused: boolean;
  lastSyncAtMs: number;
  lastRecordedAtMs: number;
  lastSyncError: string;
}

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

export function isBackgroundSyncSupported(): boolean {
  if (!native || Platform.OS !== 'android') return false;
  return typeof native.triggerBackgroundSync === 'function';
}

/** Computes or performs `get capture runtime`. */
export function getCaptureRuntime(): CaptureRuntime {
  if (Platform.OS !== 'android') return 'unsupported';
  if (!native) {
    return 'expo-go';
  }
  return isBackgroundSyncSupported() ? 'native-v2' : 'native-legacy';
}

/** Computes or performs `can post notifications`. */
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

/** Computes or performs `request post notifications permission`. */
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

/** Computes or performs `open app notification settings`. */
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

export async function getBackgroundSyncStatus(): Promise<BackgroundSyncStatus> {
  const runtime = getCaptureRuntime();
  if (Platform.OS !== 'android' || !native) {
    return {
      runtime,
      hasNativeBackgroundSync: false,
      hasSession: null,
      sessionExpired: false,
      queueSize: 0,
      accessGranted: false,
      hasSmsPermission: false,
      canPostNotifications: await canPostNotifications(),
      ignoringBatteryOptimizations: null,
      instantAlertsEnabled: await getInstantDebitAlertsEnabled(),
      isPaused: false,
      lastSyncAtMs: 0,
      lastRecordedAtMs: 0,
      lastSyncError: '',
    };
  }

  try {
    if (typeof native.getBackgroundSyncStatus === 'function') {
      const s = native.getBackgroundSyncStatus();
      if (s && typeof s === 'object') {
        const smsOk = s.hasSmsPermission || (await hasSmsPermission());
        return {
          runtime: 'native-v2',
          hasNativeBackgroundSync: Boolean(s.hasNativeBackgroundSync),
          hasSession: Boolean(s.hasSession),
          sessionExpired: Boolean(s.sessionExpired),
          queueSize: Number(s.queueSize || 0),
          accessGranted: Boolean(s.accessGranted),
          hasSmsPermission: smsOk,
          canPostNotifications: Boolean(s.canPostNotifications),
          ignoringBatteryOptimizations: Boolean(s.ignoringBatteryOptimizations),
          instantAlertsEnabled: Boolean(s.instantAlertsEnabled),
          isPaused: Boolean(s.isPaused),
          lastSyncAtMs: Number(s.lastSyncAtMs || 0),
          lastRecordedAtMs: Number(s.lastRecordedAtMs || 0),
          lastSyncError: typeof s.lastSyncError === 'string' ? s.lastSyncError : '',
        };
      }
    }
  } catch {
    /* fall through to legacy diagnostics */
  }

  const [smsOk, notifPostOk, instantEnabled] = await Promise.all([
    hasSmsPermission(),
    canPostNotifications(),
    getInstantDebitAlertsEnabled(),
  ]);
  let accessGranted = false;
  let isPaused = false;
  let queueSize = 0;
  try { accessGranted = native.isAccessGranted(); } catch { /* noop */ }
  try { isPaused = native.isPaused(); } catch { /* noop */ }
  try { queueSize = native.queueSize(); } catch { /* noop */ }

  return {
    runtime,
    hasNativeBackgroundSync: runtime === 'native-v2',
    hasSession: null,
    sessionExpired: false,
    queueSize,
    accessGranted,
    hasSmsPermission: smsOk,
    canPostNotifications: notifPostOk,
    ignoringBatteryOptimizations: null,
    instantAlertsEnabled: instantEnabled,
    isPaused,
    lastSyncAtMs: 0,
    lastRecordedAtMs: 0,
    lastSyncError: '',
  };
}
