/**
 * Automatic capture of bank / UPI transaction notifications (Android only).
 *
 * The native service (modules/notification-capture) queues only notifications that look like a money
 * transaction. This file drains that queue while the app is open and records each one through the same
 * pipeline as pasted messages. Nothing leaves the device except the expense / income the user's own
 * account records. While the app is closed the service only queues; recording happens at the next open.
 */
import { AppState, AppStateStatus, DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import native, { SetupDiagnostics } from '../modules/notification-capture';
import { parseFinancialMessage } from './debitParser';
import { getInstantDebitAlertsEnabled, processIncomingFinancialMessage } from './notifications';
import {
  CapturedItem,
  RetryEntry,
  SeenEntry,
  addSeen,
  fingerprint,
  isDuplicate,
  parseQueue,
  pruneRetry,
  pruneSeen,
} from '../utils/captureQueue';

export type CaptureState = 'unsupported' | 'needs-access' | 'paused' | 'active';
export type SmsPermissionStatus = 'granted' | 'denied' | 'blocked';

export const CAPTURED_TRANSACTIONS_EVENT = 'expenseTracker:capturedTransactions';
export const CAPTURE_STATUS_EVENT = 'expenseTracker:captureStatusChanged';

const SEEN_KEY = 'notifCapture.seen.v1';
const RETRY_KEY = 'notifCapture.retry.v1';
const POLL_MS = 20_000;

export function isNotificationAccessGranted(): boolean {
  if (!native || Platform.OS !== 'android') return false;
  try {
    return native.isAccessGranted();
  } catch {
    return false;
  }
}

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

export async function requestSmsPermission(): Promise<boolean> {
  return (await requestSmsPermissionWithStatus()) === 'granted';
}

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
  try {
    return native ? native.openAccessSettings() : null;
  } catch {
    return null;
  }
}

/** Opens this app's App info page (for "Allow restricted settings" on sideloaded builds). */
export function openCaptureAppInfo(): boolean {
  try {
    return native ? native.openAppInfo() : false;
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

export function setCapturePaused(paused: boolean): void {
  try {
    native?.setPaused(paused);
    DeviceEventEmitter.emit(CAPTURE_STATUS_EVENT, { paused });
  } catch {
    /* best effort */
  }
}

async function readList<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function writeList(key: string, list: unknown[]): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(list));
  } catch {
    /* best effort */
  }
}

let running = false;

/**
 * Drains the queue and records each captured transaction. Returns how many were recorded.
 * A transaction that could not be recorded (offline, server error) is kept and retried later.
 */
export async function processCapturedNotifications(userId?: string | null): Promise<number> {
  if (running || !native) return 0;
  try {
    if (native.isPaused()) return 0;
  } catch {
    return 0;
  }
  // Keep queued items safely on-device if instant debit alerts are toggled off.
  if (!(await getInstantDebitAlertsEnabled())) {
    return 0;
  }
  running = true;
  let recorded = 0;
  try {
    const now = Date.now();
    let seen = pruneSeen(await readList<SeenEntry>(SEEN_KEY), now);
    const retries = pruneRetry(await readList<RetryEntry>(RETRY_KEY), now);
    const fresh = parseQueue(native.drainQueue());
    if (fresh.length === 0 && retries.length === 0) return 0;

    const stillFailing: RetryEntry[] = [];
    const attempt = async (text: string, at: number) => {
      try {
        const res = await processIncomingFinancialMessage(text, userId, { capturedAt: at || undefined });
        if (!res) return; // not a recognizable transaction
        if (res.addedToExpense || res.addedToIncome) recorded++;
        else if (!res.duplicate) stillFailing.push({ text, at: at || now });
      } catch {
        stillFailing.push({ text, at: at || now });
      }
    };

    for (const entry of retries) await attempt(entry.text, entry.at);

    for (const item of fresh as CapturedItem[]) {
      const parsed = parseFinancialMessage(item.text);
      const fp = fingerprint(parsed.direction, parsed.amount ?? undefined);
      if (isDuplicate(seen, item, fp)) continue;
      seen = addSeen(seen, item, fp, now);
      await attempt(item.text, item.at);
    }

    await writeList(SEEN_KEY, seen);
    await writeList(RETRY_KEY, pruneRetry(stillFailing, now));
    if (recorded > 0) {
      DeviceEventEmitter.emit(CAPTURED_TRANSACTIONS_EVENT, { count: recorded });
    }
  } catch (err) {
    console.warn('[NotificationCapture] Processing failed:', err);
  } finally {
    running = false;
  }
  return recorded;
}

/** Processes the queue now, immediately when native capture emits while alive, on foreground, and every 20 s while active. */
export function startCapturePolling(userId?: string | null): () => void {
  if (!native) return () => {};
  const run = () => {
    void processCapturedNotifications(userId).catch(() => {});
  };
  let timer: ReturnType<typeof setInterval> | null = null;
  const start = () => {
    run();
    if (!timer) timer = setInterval(run, POLL_MS);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  start();
  const nativeSub =
    typeof native.addListener === 'function'
      ? native.addListener('onTransactionCaptured', run)
      : null;
  const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
    if (next === 'active') start();
    else stop();
  });
  return () => {
    stop();
    nativeSub?.remove?.();
    sub.remove();
  };
}
