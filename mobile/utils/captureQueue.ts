/**
 * Pure helpers for the notification-capture queue: parsing what the native service queued and
 * keeping the same transaction from being recorded twice. No React, no native calls.
 *
 * A transaction often reaches the phone twice (the bank's SMS and the UPI app's notification), so
 * besides dropping identical texts we treat the same direction + amount from a DIFFERENT app within a
 * few minutes as one transaction. Two real purchases of the same amount from the same app are kept.
 */

export interface CapturedItem {
  key: string;
  text: string;
  pkg: string;
  at: number;
}

export interface SeenEntry {
  key: string;
  fp: string;
  pkg: string;
  at: number;
}

export interface RetryEntry {
  text: string;
  at: number;
}

export const SEEN_TTL_MS = 3 * 24 * 60 * 60 * 1000;
export const SEEN_MAX = 300;
export const SAME_KEY_WINDOW_MS = 2 * 60 * 1000;
export const CROSS_SOURCE_WINDOW_MS = 10 * 60 * 1000;
export const RETRY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const RETRY_MAX = 50;

/** Parses the JSON the native module returns; malformed input gives an empty list, never a throw. */
export function parseQueue(json: string | null | undefined): CapturedItem[] {
  if (!json) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const items: CapturedItem[] = [];
  for (const entry of raw) {
    const e = entry as { k?: unknown; t?: unknown; p?: unknown; at?: unknown };
    if (!e || typeof e.t !== 'string' || !e.t.trim()) continue;
    const at = Number(e.at);
    items.push({
      key: typeof e.k === 'string' && e.k ? e.k : e.t.toLowerCase(),
      text: e.t,
      pkg: typeof e.p === 'string' ? e.p : '',
      at: Number.isFinite(at) && at > 0 ? at : 0,
    });
  }
  return items.sort((a, b) => a.at - b.at);
}

/** Direction + amount, the fingerprint used to spot the same transaction from two apps. */
export function fingerprint(direction: string | undefined, amount: number | undefined): string {
  if (!direction || !amount || !Number.isFinite(amount)) return '';
  return `${direction}|${amount}`;
}

export function pruneSeen(seen: SeenEntry[], now: number): SeenEntry[] {
  return seen.filter((s) => now - s.at <= SEEN_TTL_MS).slice(-SEEN_MAX);
}

function baseDedupeKey(key: string): string {
  const sep = key.lastIndexOf(':');
  if (sep > 0 && /^\d{10,}$/.test(key.slice(sep + 1))) {
    return key.slice(0, sep);
  }
  return key;
}

/** Checks whether a captured notification/SMS event matches a previously processed fingerprint. */
export function isDuplicate(seen: SeenEntry[], item: CapturedItem, fp: string): boolean {
  const itemBaseKey = baseDedupeKey(item.key);
  return seen.some((s) => {
    if (s.key === item.key || baseDedupeKey(s.key) === itemBaseKey) {
      // Drop exact re-deliveries within 2 minutes (or untimestamped legacy entries),
      // while keeping legitimate repeat purchases of identical amount/text later in the day.
      if (!s.at || !item.at || Math.abs(s.at - item.at) <= SAME_KEY_WINDOW_MS) {
        return true;
      }
    }
    return (
      fp !== '' &&
      s.fp === fp &&
      s.pkg !== item.pkg &&
      Math.abs(s.at - item.at) <= CROSS_SOURCE_WINDOW_MS
    );
  });
}

/** Records a transaction capture fingerprint into the bounded deduplication cache. */
export function addSeen(seen: SeenEntry[], item: CapturedItem, fp: string, now: number): SeenEntry[] {
  return pruneSeen([...seen, { key: item.key, fp, pkg: item.pkg, at: item.at || now }], now);
}

/** Removes expired or max-attempted entries from the local capture retry queue. */
export function pruneRetry(list: RetryEntry[], now: number): RetryEntry[] {
  return list.filter((r) => now - r.at <= RETRY_MAX_AGE_MS).slice(-RETRY_MAX);
}

export interface DeepLinkCapturePayload {
  text: string;
  direction?: 'DEBIT' | 'CREDIT';
  amount?: number;
  merchant?: string;
  accountTail?: string;
}

export interface DeepLinkCaptureParams {
  text?: string | string[];
  message?: string | string[];
  amount?: string | string[];
  direction?: string | string[];
  type?: string | string[];
  merchant?: string | string[];
  payee?: string | string[];
  currency?: string | string[];
  account?: string | string[];
  card?: string | string[];
}

function firstParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return (val[0] ?? '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Builds a transaction payload from structured deep-link or Apple Shortcuts query parameters.
 */
export function buildCaptureMessageFromParams(params: DeepLinkCaptureParams): DeepLinkCapturePayload | null {
  const directText = firstParam(params.text) || firstParam(params.message);
  if (directText.length >= 6) {
    return { text: directText };
  }

  const amountStr = firstParam(params.amount).replace(/[^\d.]/g, '');
  const amount = Number(amountStr);
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const rawDir = (firstParam(params.direction) || firstParam(params.type) || 'DEBIT').toUpperCase();
  const direction: 'DEBIT' | 'CREDIT' = rawDir === 'CREDIT' || rawDir === 'INCOME' ? 'CREDIT' : 'DEBIT';
  const merchant = firstParam(params.merchant) || firstParam(params.payee);
  const currency = (firstParam(params.currency) || 'INR').toUpperCase();
  const accountTail = (firstParam(params.account) || firstParam(params.card)).replace(/\D/g, '').slice(-4);

  const verb = direction === 'CREDIT' ? 'credited from' : 'spent at';
  const target = merchant || (direction === 'CREDIT' ? 'Bank Transfer' : 'Card Transaction');
  const acctPart = accountTail ? ` using Card xx${accountTail}` : '';
  return {
    text: `${currency} ${amount} ${verb} ${target}${acctPart}`,
    direction,
    amount,
    merchant: merchant || undefined,
    accountTail: accountTail || undefined,
  };
}

/**
 * Converts an incoming `expensetracker://capture?...` deep link (for example from an Apple
 * Shortcuts Transaction / SMS Automation) into a financial message suitable for auto-recording.
 */
export function buildCaptureMessageFromUrl(rawUrl: string | null | undefined): DeepLinkCapturePayload | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  let pathStart = 0;
  let pathEnd = parsed.pathname.length;
  while (pathStart < pathEnd && parsed.pathname[pathStart] === '/') pathStart++;
  while (pathEnd > pathStart && parsed.pathname[pathEnd - 1] === '/') pathEnd--;
  const path = parsed.pathname.slice(pathStart, pathEnd).toLowerCase();
  if (host !== 'capture' && path !== 'capture') {
    return null;
  }

  return buildCaptureMessageFromParams({
    text: parsed.searchParams.get('text') ?? undefined,
    message: parsed.searchParams.get('message') ?? undefined,
    amount: parsed.searchParams.get('amount') ?? undefined,
    direction: parsed.searchParams.get('direction') ?? undefined,
    type: parsed.searchParams.get('type') ?? undefined,
    merchant: parsed.searchParams.get('merchant') ?? undefined,
    payee: parsed.searchParams.get('payee') ?? undefined,
    currency: parsed.searchParams.get('currency') ?? undefined,
    account: parsed.searchParams.get('account') ?? undefined,
    card: parsed.searchParams.get('card') ?? undefined,
  });
}
