/**
 * Automatic capture of bank / UPI transaction notifications (Android only).
 *
 * The native service (modules/notification-capture) queues only notifications that look like a money
 * transaction. This file drains that queue while the app is open and records each one through the same
 * pipeline as pasted messages. Nothing leaves the device except the expense / income the user's own
 * account records. When the Android Keystore session mirror is active, the native worker also records
 * transactions while the app is closed; otherwise queued items sync on the next open.
 */
import { AppState, AppStateStatus, DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import native, { SetupDiagnostics } from '../modules/notification-capture';
import { parseFinancialMessage } from './debitParser';
import { getSession, invalidateApiCache } from './api';
import {
  fetchNotificationCategories,
  getInstantDebitAlertsEnabled,
  getNotificationSoundEnabled,
  notifyCapturedBatchSummary,
  processIncomingFinancialMessage,
} from './notifications';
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

export const CAPTURED_TRANSACTIONS_EVENT = 'expenseTracker:capturedTransactions';
export const CAPTURE_STATUS_EVENT = 'expenseTracker:captureStatusChanged';

const SEEN_KEY = 'notifCapture.seen.v1';
const RETRY_KEY = 'notifCapture.retry.v1';
const POLL_MS = 20_000;
const ML_CIRCUIT_COOLDOWN_MS = 2 * 60_000;
let mlCircuitOpenUntil = 0;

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

export function syncCategoriesToNative(
  userId: string | null | undefined,
  categories: Array<{ id: number; name: string }> | undefined
): void {
  if (!native || Platform.OS !== 'android' || !userId || !categories?.length) return;
  if (typeof native.syncCachedCategories !== 'function') return;
  try {
    const slim = categories
      .filter((item) => item && typeof item.id === 'number' && item.id > 0 && typeof item.name === 'string' && item.name.trim())
      .map((item) => ({ id: item.id, name: item.name.trim() }));
    if (slim.length > 0) {
      native.syncCachedCategories(userId, JSON.stringify(slim));
    }
  } catch {
    /* best effort */
  }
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
 * Processes the native captured queue safely using peek-then-ack (so killing/closing the app
 * mid-sync never loses transactions), fetches categories once per batch, trips an ML circuit
 * breaker on timeout/failure, aborts cleanly on auth or repeated network failures, and emits a
 * single summary notification instead of flooding the shade on backlog catch-up.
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

  let uid = userId || null;
  if (!uid) {
    try {
      const session = await getSession?.();
      uid = session?.userId || null;
    } catch {
      uid = null;
    }
  }
  if (!uid) {
    // Do not drain or notify when signed out; keep items queued for next authenticated open.
    return 0;
  }

  // When the native Android Keystore session is active, let the single native sync worker own the queue
  // so native and JS never race on the same SMS/notification while the app is open or resuming.
  if (typeof native.triggerBackgroundSync === 'function') {
    try {
      if (native.triggerBackgroundSync()) {
        return 0;
      }
    } catch {
      // Fall through to JS sync on older/partial native bridges.
    }
  }

  running = true;
  let recorded = 0;
  let expensesRecorded = 0;
  let incomesRecorded = 0;
  try {
    const now = Date.now();
    let seen = pruneSeen(await readList<SeenEntry>(SEEN_KEY), now);
    const retries = pruneRetry(await readList<RetryEntry>(RETRY_KEY), now);

    const canPeekAck =
      typeof native.peekQueue === 'function' && typeof native.removeQueueKeys === 'function';
    const rawQueue = canPeekAck ? native.peekQueue!() : native.drainQueue();
    const fresh = parseQueue(rawQueue);
    if (fresh.length === 0 && retries.length === 0) return 0;

    const totalPending = retries.length + fresh.length;
    const isBacklog =
      totalPending > 2 ||
      retries.some((r) => r.at > 0 && now - r.at > 2 * 60_000) ||
      fresh.some((item) => item.at > 0 && now - item.at > 2 * 60_000);

    const cachedCategories =
      typeof fetchNotificationCategories === 'function'
        ? await fetchNotificationCategories(uid)
        : undefined;
    syncCategoriesToNative(uid, cachedCategories);

    const stillFailing: RetryEntry[] = [];
    const ackedKeys: string[] = [];
    let mlCircuitOpen = Date.now() < mlCircuitOpenUntil;
    let consecutiveTransientFailures = 0;
    let abortBatch = false;

    const attempt = async (
      text: string,
      at: number,
      nativeKey?: string
    ): Promise<'recorded' | 'duplicate' | 'ignored' | 'failed'> => {
      try {
        const res = await processIncomingFinancialMessage(text, uid, {
          capturedAt: at || undefined,
          cachedCategories,
          skipMlClassify: mlCircuitOpen,
          deferCacheInvalidation: true,
          suppressNotification: isBacklog,
          notifyOnFailure: false,
        });
        if (!res) {
          if (nativeKey) ackedKeys.push(nativeKey);
          return 'ignored';
        }
        if (res.mlFailed) {
          mlCircuitOpen = true;
          mlCircuitOpenUntil = Date.now() + ML_CIRCUIT_COOLDOWN_MS;
        }
        if (res.addedToExpense || res.addedToIncome) {
          recorded++;
          if (res.addedToExpense) expensesRecorded++;
          if (res.addedToIncome) incomesRecorded++;
          consecutiveTransientFailures = 0;
          if (nativeKey) ackedKeys.push(nativeKey);
          return 'recorded';
        }
        if (res.duplicate) {
          if (nativeKey) ackedKeys.push(nativeKey);
          return 'duplicate';
        }
        if (res.failureKind === 'client') {
          // Permanent 4xx validation rejection: drop so a malformed item never poisons the queue.
          if (nativeKey) ackedKeys.push(nativeKey);
          return 'ignored';
        }
        if (res.failureKind === 'auth') {
          abortBatch = true;
        } else if (res.failureKind === 'network' || res.failureKind === 'server') {
          consecutiveTransientFailures++;
          if (consecutiveTransientFailures >= 2) {
            abortBatch = true;
          }
        }
        if (!canPeekAck) {
          stillFailing.push({ text, at: at || now });
        }
        return 'failed';
      } catch {
        consecutiveTransientFailures++;
        if (consecutiveTransientFailures >= 2) {
          abortBatch = true;
        }
        if (!canPeekAck) {
          stillFailing.push({ text, at: at || now });
        }
        return 'failed';
      }
    };

    for (let i = 0; i < retries.length; i++) {
      const entry = retries[i];
      if (abortBatch) {
        stillFailing.push(entry);
        continue;
      }
      const outcome = await attempt(entry.text, entry.at);
      if (outcome === 'failed' && canPeekAck) {
        stillFailing.push(entry);
      }
    }

    for (const item of fresh as CapturedItem[]) {
      if (abortBatch) {
        if (!canPeekAck) stillFailing.push({ text: item.text, at: item.at || now });
        continue;
      }
      const parsed = parseFinancialMessage(item.text);
      const fp = fingerprint(parsed.direction, parsed.amount ?? undefined);
      if (isDuplicate(seen, item, fp)) {
        ackedKeys.push(item.key);
        try {
          native.markQueueItemSeen?.(item.key, fp, item.pkg, item.at || now);
        } catch {
          // non-fatal outside native build
        }
        continue;
      }
      const outcome = await attempt(item.text, item.at, item.key);
      if (outcome !== 'failed') {
        seen = addSeen(seen, item, fp, now);
        if (outcome === 'recorded' || outcome === 'duplicate') {
          try {
            native.markQueueItemSeen?.(item.key, fp, item.pkg, item.at || now);
          } catch {
            // non-fatal outside native build
          }
        }
      }
    }

    if (canPeekAck && ackedKeys.length > 0) {
      native.removeQueueKeys!(JSON.stringify(ackedKeys));
    }

    await writeList(SEEN_KEY, seen);
    await writeList(RETRY_KEY, pruneRetry(stillFailing, now));
    if (recorded > 0) {
      invalidateApiCache?.();
      if (isBacklog && typeof notifyCapturedBatchSummary === 'function') {
        await notifyCapturedBatchSummary(expensesRecorded, incomesRecorded);
      }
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
  let disposed = false;
  const syncPrefs = async (): Promise<void> => {
    try {
      const [instant, sound] = await Promise.all([
        getInstantDebitAlertsEnabled(),
        typeof getNotificationSoundEnabled === 'function' ? getNotificationSoundEnabled() : Promise.resolve(true),
      ]);
      native?.setCapturePreferences?.(instant, sound);
      if (userId && typeof fetchNotificationCategories === 'function' && typeof native?.syncCachedCategories === 'function') {
        const categories = await fetchNotificationCategories(userId).catch(() => undefined);
        syncCategoriesToNative(userId, categories);
      }
    } catch {
      // non-fatal outside native build
    }
  };
  const start = () => {
    void syncPrefs().then(() => {
      if (!disposed) run();
    });
    if (!timer) timer = setInterval(run, POLL_MS);
  };
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') {
    start();
  }
  const nativeSub =
    typeof native.addListener === 'function'
      ? native.addListener('onTransactionCaptured', run)
      : null;
  const nativeSyncedSub =
    typeof native.addListener === 'function'
      ? native.addListener('onTransactionSynced', (ev) => {
          const count = Number(ev?.count || 0);
          if (count > 0) {
            invalidateApiCache?.();
            DeviceEventEmitter.emit(CAPTURED_TRANSACTIONS_EVENT, { count });
          }
        })
      : null;
  const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
    if (next === 'active') start();
    else stop();
  });
  return () => {
    disposed = true;
    stop();
    nativeSub?.remove?.();
    nativeSyncedSub?.remove?.();
    sub.remove();
  };
}
