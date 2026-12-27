/**
 * Batch processor for captured bank/UPI transaction notifications.
 * Handles peek-then-ack queue draining, duplicate suppression, ML circuit breaking,
 * and backlog summary emission.
 */
import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import native from '../../../modules/notification-capture';
import { parseFinancialMessage } from '../../receipts/debitParser';
import { invalidateApiCache } from '../../api';
import {
  fetchNotificationCategories,
  notifyCapturedBatchSummary,
  processIncomingFinancialMessage,
} from '../alerts/notifications';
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
} from '../../../utils/ledger/captureQueue';

const SEEN_KEY = 'notifCapture.seen.v1';
const RETRY_KEY = 'notifCapture.retry.v1';
const ML_CIRCUIT_COOLDOWN_MS = 2 * 60_000;
let mlCircuitOpenUntil = 0;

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

export interface BatchProcessDeps {
  capturedEventName: string;
  syncCategoriesToNative: (
    userId: string | null | undefined,
    categories: Array<{ id: number; name: string }> | undefined
  ) => void;
}

export async function processCapturedNotificationBatch(
  uid: string,
  deps: BatchProcessDeps
): Promise<number> {
  if (!native) return 0;
  let recorded = 0;
  let expensesRecorded = 0;
  let incomesRecorded = 0;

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
  deps.syncCategoriesToNative(uid, cachedCategories);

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
        if (nativeKey) ackedKeys.push(nativeKey);
        return 'ignored';
      }
      if (res.failureKind === 'auth') {
        abortBatch = true;
      } else if (res.failureKind === 'network' || res.failureKind === 'server') {
        consecutiveTransientFailures++;
        if (consecutiveTransientFailures >= 2) abortBatch = true;
      }
      if (!canPeekAck) stillFailing.push({ text, at: at || now });
      return 'failed';
    } catch {
      consecutiveTransientFailures++;
      if (consecutiveTransientFailures >= 2) abortBatch = true;
      if (!canPeekAck) stillFailing.push({ text, at: at || now });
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
    if (outcome === 'failed' && canPeekAck) stillFailing.push(entry);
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
      try { native.markQueueItemSeen?.(item.key, fp, item.pkg, item.at || now); } catch { /* non-fatal */ }
      continue;
    }
    const outcome = await attempt(item.text, item.at, item.key);
    if (outcome !== 'failed') {
      seen = addSeen(seen, item, fp, now);
      if (outcome === 'recorded' || outcome === 'duplicate') {
        try { native.markQueueItemSeen?.(item.key, fp, item.pkg, item.at || now); } catch { /* non-fatal */ }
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
    DeviceEventEmitter.emit(deps.capturedEventName, { count: recorded });
  }
  return recorded;
}
