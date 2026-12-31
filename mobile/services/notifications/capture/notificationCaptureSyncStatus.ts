/**
 * @file notificationCaptureSyncStatus.ts
 * @description Runtime detection and background-sync diagnostics snapshot builder for Android
 * transaction capture. Uses dependency injection for permission checks to keep modules acyclic.
 */
import { Platform } from 'react-native';
import native from '../../../modules/notification-capture';
import { getInstantDebitAlertsEnabled } from '../alerts/notifications';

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

export interface BackgroundSyncPermissionChecks {
  hasSmsPermission: () => Promise<boolean>;
  canPostNotifications: () => Promise<boolean>;
}

/** Returns true when the native module exposes background-sync trigger support on Android. */
export function isBackgroundSyncSupported(): boolean {
  if (!native || Platform.OS !== 'android') return false;
  return typeof native.triggerBackgroundSync === 'function';
}

/** Classifies the active capture runtime environment on this device. */
export function getCaptureRuntime(): CaptureRuntime {
  if (Platform.OS !== 'android') return 'unsupported';
  if (!native) {
    return 'expo-go';
  }
  return isBackgroundSyncSupported() ? 'native-v2' : 'native-legacy';
}

/** Collects a consolidated snapshot of native background-sync and permission diagnostics. */
export async function readBackgroundSyncStatus(
  checks: BackgroundSyncPermissionChecks,
): Promise<BackgroundSyncStatus> {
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
      canPostNotifications: await checks.canPostNotifications(),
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
        const smsOk = s.hasSmsPermission || (await checks.hasSmsPermission());
        const postNotifOk = Boolean(s.canPostNotifications) || (await checks.canPostNotifications());
        return {
          runtime: 'native-v2',
          hasNativeBackgroundSync: Boolean(s.hasNativeBackgroundSync),
          hasSession: Boolean(s.hasSession),
          sessionExpired: Boolean(s.sessionExpired),
          queueSize: Number(s.queueSize || 0),
          accessGranted: Boolean(s.accessGranted),
          hasSmsPermission: smsOk,
          canPostNotifications: postNotifOk,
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
    checks.hasSmsPermission(),
    checks.canPostNotifications(),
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
