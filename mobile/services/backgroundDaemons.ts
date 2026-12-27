/**
 * @file backgroundDaemons.ts
 * @description Lifecycle-aware background task & daemon coordinator for ExpenseTracker.
 *
 * Follows Open-Closed Principle (OCP): any feature can register a named non-overlapping task
 * with a cadence. Automatically pauses all JS intervals when the app enters background/inactive
 * state (zero battery drain), resumes cleanly on active return, prevents concurrent duplicate
 * executions, and surfaces live runtime diagnostics via getDaemonStatus().
 *
 * Note: For closed-app Android execution (when JS is suspended), native OS-managed workers
 * live in TransactionSyncJobService (JobScheduler) and ApkUpdaterHelper (daemon threads).
 */

import { AppState, AppStateStatus, DeviceEventEmitter, Platform } from 'react-native';
import native from '../modules/notification-capture';
import { startCapturePolling } from './notifications/capture/notificationCapture';
import { getExchangeRate } from './currency';

export const BACKGROUND_LEDGER_SYNC_EVENT = 'expenseTracker:backgroundLedgerSync';

export interface DaemonTaskConfig {
  name: string;
  intervalMs: number;
  runImmediately?: boolean;
  task: () => Promise<void> | void;
}

export interface DaemonTaskSnapshot {
  name: string;
  intervalMs: number;
  running: boolean;
  lastRunAtMs: number;
  lastSuccessAtMs: number;
  lastError: string | null;
  runCount: number;
}

interface InternalDaemon extends DaemonTaskConfig {
  timer: ReturnType<typeof setInterval> | null;
  running: boolean;
  lastRunAtMs: number;
  lastSuccessAtMs: number;
  lastError: string | null;
  runCount: number;
}

const registry = new Map<string, InternalDaemon>();

function executeDaemon(entry: InternalDaemon): void {
  if (entry.running) return;
  entry.running = true;
  entry.lastRunAtMs = Date.now();
  entry.runCount += 1;
  Promise.resolve()
    .then(() => entry.task())
    .then(() => {
      entry.lastSuccessAtMs = Date.now();
      entry.lastError = null;
    })
    .catch((err: unknown) => {
      entry.lastError = err instanceof Error ? err.message : 'Background task failed';
    })
    .finally(() => {
      entry.running = false;
    });
}

function startEntryTimer(entry: InternalDaemon, triggerNow: boolean): void {
  if (triggerNow) executeDaemon(entry);
  if (!entry.timer && entry.intervalMs > 0) {
    entry.timer = setInterval(() => executeDaemon(entry), entry.intervalMs);
  }
}

function stopEntryTimer(entry: InternalDaemon): void {
  if (entry.timer) {
    clearInterval(entry.timer);
    entry.timer = null;
  }
}

/**
 * Registers a periodic non-overlapping background task in the app coordinator.
 * Re-registering the same name replaces the previous timer cleanly.
 */
export function registerDaemon(config: DaemonTaskConfig): () => void {
  const existing = registry.get(config.name);
  if (existing) stopEntryTimer(existing);

  const entry: InternalDaemon = {
    ...config,
    timer: null,
    running: false,
    lastRunAtMs: 0,
    lastSuccessAtMs: 0,
    lastError: null,
    runCount: 0,
  };
  registry.set(config.name, entry);

  if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') {
    startEntryTimer(entry, Boolean(config.runImmediately));
  }

  return () => {
    stopEntryTimer(entry);
    if (registry.get(config.name) === entry) {
      registry.delete(config.name);
    }
  };
}

/**
 * Manually kicks a registered daemon (e.g. on foreground return) without overlapping.
 */
export function triggerDaemon(name: string): boolean {
  const entry = registry.get(name);
  if (!entry) return false;
  executeDaemon(entry);
  return true;
}

/**
 * Returns live diagnostics for every registered in-app background daemon.
 */
export function getDaemonStatus(): DaemonTaskSnapshot[] {
  return Array.from(registry.values()).map((entry) => ({
    name: entry.name,
    intervalMs: entry.intervalMs,
    running: entry.running,
    lastRunAtMs: entry.lastRunAtMs,
    lastSuccessAtMs: entry.lastSuccessAtMs,
    lastError: entry.lastError,
    runCount: entry.runCount,
  }));
}

export const LEDGER_SYNC_INTERVAL_MS = 90_000;
export const FX_WARMUP_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Starts the unified set of foreground-aware daemons for an authenticated session:
 * 1. Android notification/SMS capture poller + category pre-seed
 * 2. Silent ledger refresh pulse (90s while active — zero manual pull needed)
 * 3. FX exchange rate cache warmer (pre-loads USD/EUR/GBP -> INR quietly)
 * 4. Native Android periodic catch-up nudge when resuming
 */
export function startAppBackgroundDaemons(userId: string): () => void {
  const stopCapture = startCapturePolling(userId);

  const stopLedgerPulse = registerDaemon({
    name: 'ledger-sync-pulse',
    intervalMs: LEDGER_SYNC_INTERVAL_MS,
    runImmediately: false,
    task: () => {
      DeviceEventEmitter.emit(BACKGROUND_LEDGER_SYNC_EVENT, {
        userId,
        at: Date.now(),
      });
    },
  });

  const stopFxWarmer = registerDaemon({
    name: 'fx-rates-warmer',
    intervalMs: FX_WARMUP_INTERVAL_MS,
    runImmediately: true,
    task: async () => {
      await Promise.allSettled([
        getExchangeRate('USD', 'INR'),
        getExchangeRate('EUR', 'INR'),
        getExchangeRate('GBP', 'INR'),
      ]);
    },
  });

  // Pause all registered timers while backgrounded to save battery; resume cleanly on return.
  const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
    if (next === 'active') {
      registry.forEach((entry) => startEntryTimer(entry, entry.name === 'ledger-sync-pulse'));
      if (Platform.OS === 'android' && typeof native?.triggerBackgroundSync === 'function') {
        try {
          native.triggerBackgroundSync();
        } catch {
          // non-fatal outside native build
        }
      }
    } else {
      registry.forEach((entry) => stopEntryTimer(entry));
    }
  });

  return () => {
    sub.remove();
    stopCapture();
    stopLedgerPulse();
    stopFxWarmer();
  };
}
