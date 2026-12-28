/**
 * @file captureQueue.test.ts
 * @description Unit tests for notification capture queue parsing, deduplication windows,
 * pruning, fingerprinting, and deep-link/Apple Shortcuts URL/param conversion.
 */
import {
  CROSS_SOURCE_WINDOW_MS,
  RETRY_MAX_AGE_MS,
  SAME_KEY_WINDOW_MS,
  SEEN_TTL_MS,
  addSeen,
  buildCaptureMessageFromParams,
  buildCaptureMessageFromUrl,
  fingerprint,
  isDuplicate,
  parseQueue,
  pruneRetry,
  pruneSeen,
} from '../utils/ledger/captureQueue';

const NOW = 1_800_000_000_000;
const item = (over: Partial<{ key: string; text: string; pkg: string; at: number }> = {}) => ({
  key: 'k1',
  text: 'Rs 450 debited',
  pkg: 'com.sms',
  at: NOW,
  ...over,
});

describe('parseQueue', () => {
  it('parses items and sorts oldest first', () => {
    const json = JSON.stringify([
      { k: 'b', t: 'second', p: 'x', at: 20 },
      { k: 'a', t: 'first', p: 'y', at: 10 },
    ]);
    expect(parseQueue(json).map((i) => i.text)).toEqual(['first', 'second']);
  });

  it('survives bad input', () => {
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue('')).toEqual([]);
    expect(parseQueue('not json')).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
    expect(parseQueue(JSON.stringify([{ t: '  ' }, { x: 1 }, null]))).toEqual([]);
  });
});

describe('duplicates', () => {
  it('drops an identical key', () => {
    const seen = addSeen([], item(), fingerprint('DEBIT', 450), NOW);
    expect(isDuplicate(seen, item(), fingerprint('DEBIT', 450))).toBe(true);
  });

  it('treats the same amount from a different app within the window as one transaction', () => {
    const seen = addSeen([], item(), fingerprint('DEBIT', 450), NOW);
    const upi = item({ key: 'k2', pkg: 'com.gpay', at: NOW + 60_000 });
    expect(isDuplicate(seen, upi, fingerprint('DEBIT', 450))).toBe(true);
  });

  it('keeps two purchases of the same amount from the same app', () => {
    const seen = addSeen([], item(), fingerprint('DEBIT', 20), NOW);
    const second = item({ key: 'k2', at: NOW + 60_000 });
    expect(isDuplicate(seen, second, fingerprint('DEBIT', 20))).toBe(false);
  });

  it('keeps the same amount from another app once the window has passed', () => {
    const seen = addSeen([], item(), fingerprint('DEBIT', 450), NOW);
    const later = item({ key: 'k2', pkg: 'com.gpay', at: NOW + CROSS_SOURCE_WINDOW_MS + 1 });
    expect(isDuplicate(seen, later, fingerprint('DEBIT', 450))).toBe(false);
  });

  it('never matches on an empty fingerprint', () => {
    const seen = addSeen([], item(), '', NOW);
    expect(isDuplicate(seen, item({ key: 'k2', pkg: 'com.gpay' }), '')).toBe(false);
  });

  it('drops identical key re-delivered within SAME_KEY_WINDOW_MS but keeps legitimate repeat same-text purchases later', () => {
    const seen = addSeen([], item({ key: 'gpay|paid 50', pkg: 'com.gpay', at: NOW }), fingerprint('DEBIT', 50), NOW);
    expect(
      isDuplicate(seen, item({ key: 'gpay|paid 50', pkg: 'com.gpay', at: NOW + 45_000 }), fingerprint('DEBIT', 50))
    ).toBe(true);
    expect(
      isDuplicate(
        seen,
        item({ key: 'gpay|paid 50', pkg: 'com.gpay', at: NOW + SAME_KEY_WINDOW_MS + 60_000 }),
        fingerprint('DEBIT', 50)
      )
    ).toBe(false);
    expect(
      isDuplicate(
        seen,
        item({ key: `gpay|paid 50:${NOW + 30_000}`, pkg: 'com.gpay', at: NOW + 30_000 }),
        fingerprint('DEBIT', 50)
      )
    ).toBe(true);
    expect(
      isDuplicate(
        seen,
        item({ key: `gpay|paid 50:${NOW + SAME_KEY_WINDOW_MS + 10_000}`, pkg: 'com.gpay', at: NOW + SAME_KEY_WINDOW_MS + 10_000 }),
        fingerprint('DEBIT', 50)
      )
    ).toBe(false);
  });
});

describe('pruning & fingerprint', () => {
  it('forgets old seen entries and retries older than a day', () => {
    const seen = [
      { key: 'old', fp: '', pkg: '', at: NOW - SEEN_TTL_MS - 1 },
      { key: 'new', fp: '', pkg: '', at: NOW },
    ];
    expect(pruneSeen(seen, NOW).map((s) => s.key)).toEqual(['new']);

    const list = [
      { text: 'old', at: NOW - RETRY_MAX_AGE_MS - 1 },
      { text: 'fresh', at: NOW },
    ];
    expect(pruneRetry(list, NOW).map((r) => r.text)).toEqual(['fresh']);
  });

  it('combines direction and amount', () => {
    expect(fingerprint('DEBIT', 450)).toBe('DEBIT|450');
    expect(fingerprint(undefined, 450)).toBe('');
    expect(fingerprint('DEBIT', 0)).toBe('');
  });
});

describe('deep-link capture helpers', () => {
  it('handles array params, direct text, credit/debit defaults, and invalid amounts', () => {
    expect(buildCaptureMessageFromParams({ text: ['Rs 200 debited', 'ignored'] }))
      .toEqual({ text: 'Rs 200 debited' });
    expect(buildCaptureMessageFromParams({ amount: '0' })).toBeNull();
    expect(buildCaptureMessageFromParams({ amount: 'abc' })).toBeNull();
    expect(buildCaptureMessageFromParams({ amount: '150', direction: 'INCOME' })).toEqual({
      text: 'INR 150 credited from Bank Transfer',
      direction: 'CREDIT',
      amount: 150,
      merchant: undefined,
      accountTail: undefined,
    });
    expect(buildCaptureMessageFromParams({ amount: '75', card: '123456' })).toEqual({
      text: 'INR 75 spent at Card Transaction using Card xx3456',
      direction: 'DEBIT',
      amount: 75,
      merchant: undefined,
      accountTail: '3456',
    });
  });

  it('handles invalid, non-capture, and path-based deep-link URLs', () => {
    expect(buildCaptureMessageFromUrl(null)).toBeNull();
    expect(buildCaptureMessageFromUrl('not a valid url')).toBeNull();
    expect(buildCaptureMessageFromUrl('expensetracker://settings?amount=10')).toBeNull();
    expect(buildCaptureMessageFromUrl('https://app.example/capture/?amount=250&merchant=Cafe&currency=USD'))
      .toEqual({
        text: 'USD 250 spent at Cafe',
        direction: 'DEBIT',
        amount: 250,
        merchant: 'Cafe',
        accountTail: undefined,
      });
  });
});
