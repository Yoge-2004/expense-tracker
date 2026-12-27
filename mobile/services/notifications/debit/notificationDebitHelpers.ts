/**
 * @file notificationDebitHelpers.ts
 * @description Pure helpers, deduplication cache, and ML/heuristic category resolver
 * for the real-time bank debit/credit capture pipeline.
 */
import { apiRequest } from '../../api';
import type { ParsedTransaction } from '../../receipts/debitParser';
import type { NotificationCategory } from '../alerts/notifications';

export type CaptureFailureKind = 'auth' | 'network' | 'server' | 'client';

interface DebitCacheEntry {
  eventTs: number;
  seenAt: number;
}

const PROCESSED_DEBITS_CACHE = new Map<string, DebitCacheEntry[]>();
const DEDUPLICATION_WINDOW_MS = 5 * 60 * 1000; // 5-minute sliding window

/** Builds a clean, human-readable transaction description without account tails or amounts. */
export function buildTransactionDescription(
  parsed: ParsedTransaction,
  fallbackCategoryName?: string | null,
  isCredit = false
): string {
  const merchant = (parsed.merchant || '').trim();
  if (merchant) {
    return isCredit ? `Credit from ${merchant}` : merchant;
  }
  const cat = (fallbackCategoryName || '').trim();
  if (cat) {
    return cat;
  }
  return isCredit ? 'Bank Credit' : 'Bank Debit';
}

/** Fetches global and user categories once so batch SMS syncing stays fast. */
export async function fetchNotificationCategories(uid: string): Promise<NotificationCategory[]> {
  try {
    const [globalCats, userCats] = await Promise.allSettled([
      apiRequest('/categories/global'),
      apiRequest(`/categories/user/${uid}`),
    ]);
    return [
      ...(globalCats.status === 'fulfilled' && Array.isArray(globalCats.value)
        ? (globalCats.value as NotificationCategory[])
        : []),
      ...(userCats.status === 'fulfilled' && Array.isArray(userCats.value)
        ? (userCats.value as NotificationCategory[])
        : []),
    ];
  } catch (e) {
    console.debug('[Notifications] Category fetch failed:', e);
    return [];
  }
}

export function classifyApiFailure(err: unknown): CaptureFailureKind {
  const status = typeof (err as { status?: unknown })?.status === 'number'
    ? (err as { status: number }).status
    : 0;
  const code = typeof (err as { code?: unknown })?.code === 'string'
    ? (err as { code: string }).code
    : '';
  if (status === 401 || status === 403 || code === 'UNAUTHORIZED' || code === 'FORBIDDEN') return 'auth';
  if (status === 429 || status >= 500 || code === 'DATABASE_WARMUP' || code === 'SERVER_ERROR') return 'server';
  if (status === 0 || code === 'TIMEOUT' || code === 'NETWORK_OFFLINE') return 'network';
  return 'client';
}

/** "YYYY-MM-DD" in the phone's local time (toISOString would use UTC and be a day off around midnight). */
export function localDateString(ms?: number): string {
  const d = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? new Date(ms) : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function debitFingerprint(parsed: ParsedTransaction): string {
  return [
    parsed.direction,
    parsed.amount,
    parsed.currency,
    (parsed.merchant || '').toLowerCase(),
    parsed.accountTail || '',
    parsed.referenceNumber || '',
  ].join(':');
}

function pruneProcessedCache(now: number): void {
  for (const [key, entries] of PROCESSED_DEBITS_CACHE.entries()) {
    const fresh = entries.filter((entry) => now - entry.seenAt <= DEDUPLICATION_WINDOW_MS);
    if (fresh.length === 0) {
      PROCESSED_DEBITS_CACHE.delete(key);
    } else if (fresh.length !== entries.length) {
      PROCESSED_DEBITS_CACHE.set(key, fresh);
    }
  }
}

export function isDebitDuplicate(parsed: ParsedTransaction, capturedAt?: number): boolean {
  const now = Date.now();
  pruneProcessedCache(now);
  const key = debitFingerprint(parsed);
  const entries = PROCESSED_DEBITS_CACHE.get(key);
  if (!entries || entries.length === 0) return false;

  const eventTs = typeof capturedAt === 'number' && Number.isFinite(capturedAt) && capturedAt > 0
    ? capturedAt
    : now;

  // Match only if another recorded copy occurred within the same 5-minute event window
  return entries.some((entry) => Math.abs(eventTs - entry.eventTs) <= DEDUPLICATION_WINDOW_MS);
}

export function markDebitProcessed(parsed: ParsedTransaction, capturedAt?: number): void {
  const now = Date.now();
  pruneProcessedCache(now);
  const key = debitFingerprint(parsed);
  const eventTs = typeof capturedAt === 'number' && Number.isFinite(capturedAt) && capturedAt > 0
    ? capturedAt
    : now;
  const existing = PROCESSED_DEBITS_CACHE.get(key) || [];
  existing.push({ eventTs, seenAt: now });
  PROCESSED_DEBITS_CACHE.set(key, existing.slice(-10));
}

export interface CategoryResolutionResult {
  categoryId: number | null;
  categoryName: string | null;
  mlFailed: boolean;
}

/** Resolves an expense category via ML classification, keyword heuristics, and fallback category selection. */
export async function resolveExpenseCategory(
  parsed: ParsedTransaction,
  rawText: string,
  uid: string,
  options?: { cachedCategories?: NotificationCategory[]; skipMlClassify?: boolean }
): Promise<CategoryResolutionResult> {
  let categoryId: number | null = null;
  let categoryName: string | null = null;
  let mlFailed = false;

  try {
    const allCats = options?.cachedCategories ?? (await fetchNotificationCategories(uid));
    const merchantLower = (parsed.merchant || '').toLowerCase();
    const queryText = parsed.merchant || rawText;

    // 1. Intelligent classification via ML Inference Engine (fast timeout so batch sync never stalls)
    if (!options?.skipMlClassify && allCats.length > 0) {
      const mlController = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const mlTimer = setTimeout(() => mlController?.abort(), 3500);
      try {
        const mlRes = await apiRequest<{ category?: string; confidence?: number }>('/ml/classify', {
          method: 'POST',
          body: JSON.stringify({ description: queryText, top_n: 3 }),
          signal: mlController?.signal,
        });
        if (mlRes?.category && (typeof mlRes.confidence !== 'number' || mlRes.confidence >= 0.40)) {
          const mlCatNormalized = String(mlRes.category).toLowerCase().replace(/[_&-]+/g, ' ').replace(/\s+/g, ' ').trim();
          const matched = mlCatNormalized.length > 0
            ? allCats.find((c: NotificationCategory) => {
                const name = (c.name || '').toLowerCase().replace(/[_&-]+/g, ' ').replace(/\s+/g, ' ').trim();
                if (!name) return false;
                if (name === mlCatNormalized) return true;
                return name.length >= 3 && mlCatNormalized.length >= 3 &&
                  (name.includes(mlCatNormalized) || mlCatNormalized.includes(name));
              })
            : undefined;
          if (matched?.id) {
            categoryId = matched.id;
            categoryName = matched.name || null;
          }
        }
      } catch {
        mlFailed = true;
      } finally {
        clearTimeout(mlTimer);
      }
    }

    // 2. Keyword heuristic fallback
    if (!categoryId && allCats.length > 0) {
      const searchTarget = merchantLower || rawText.toLowerCase();
      const matched = allCats.find((c: NotificationCategory) => {
        const name = (c.name || '').toLowerCase().trim();
        return name.length >= 3 && (searchTarget.includes(name) || (merchantLower && name.includes(merchantLower)));
      });
      if (matched?.id) {
        categoryId = matched.id;
        categoryName = matched.name || null;
      }
    }

    // 3. Default "Other/Misc" or first valid category fallback
    if (!categoryId && allCats.length > 0) {
      const other = allCats.find((c) => /other|misc|general/i.test(c.name || ''));
      const fallbackCat = other?.id ? other : allCats.find((c) => typeof c.id === 'number' && c.id > 0);
      if (fallbackCat?.id) {
        categoryId = fallbackCat.id;
        categoryName = fallbackCat.name || null;
      }
    }
  } catch (e) {
    console.debug('[Notifications] Category matching failed:', e);
  }

  return { categoryId, categoryName, mlFailed };
}
