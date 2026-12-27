/**
 * Automatic capture of bank / UPI transaction notifications (Android only).
 *
 * The native service (modules/notification-capture) queues only notifications that look like a money
 * transaction. This file drains that queue while the app is open and records each one through the same
 * pipeline as pasted messages. Nothing leaves the device except the expense / income the user's own
 * account records. When the Android Keystore session mirror is active, the native worker also records
 * transactions while the app is closed; otherwise queued items sync on the next open.
 */
import { AppState, AppStateStatus, DeviceEventEmitter, Platform } from 'react-native';
import native from '../../../modules/notification-capture';
import { getSession, invalidateApiCache } from '../../api';
import {
  fetchNotificationCategories,
  getInstantDebitAlertsEnabled,
  getNotificationSoundEnabled,
} from '../alerts/notifications';
import { processCapturedNotificationBatch } from './notificationCaptureBatch';

export {
  CAPTURE_STATUS_EVENT,
  canPostNotifications,
  getBackgroundSyncStatus,
  getCaptureDiagnostics,
  getCaptureRuntime,
  getCaptureState,
  hasSmsPermission,
  isBackgroundSyncSupported,
  isNotificationAccessGranted,
  openAppNotificationSettings,
  openBatteryOptimizationSettings,
  openCaptureAccessSettings,
  openCaptureAppInfo,
  requestPostNotificationsPermission,
  requestSmsPermission,
  requestSmsPermissionWithStatus,
  setCapturePaused,
  type BackgroundSyncStatus,
  type CaptureRuntime,
  type CaptureState,
  type SmsPermissionStatus,
} from './notificationCapturePermissions';

export const CAPTURED_TRANSACTIONS_EVENT = 'expenseTracker:capturedTransactions';

const POLL_MS = 20_000;
let running = false;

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
  if (!uid) return 0;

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
  try {
    return await processCapturedNotificationBatch(uid, {
      capturedEventName: CAPTURED_TRANSACTIONS_EVENT,
      syncCategoriesToNative,
    });
  } catch (err) {
    console.warn('[NotificationCapture] Processing failed:', err);
    return 0;
  } finally {
    running = false;
  }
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
