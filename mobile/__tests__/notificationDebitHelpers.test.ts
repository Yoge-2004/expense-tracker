/**
 * @file notificationDebitHelpers.test.ts
 * @description Unit tests for notification debit helper utilities: description formatting,
 * API failure classification, local dates, deduplication pruning, and 3-tier category resolution.
 */

const mockApiRequest = jest.fn();

jest.mock('../services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

import type { ParsedTransaction } from '../services/receipts/debitParser';
import {
  buildTransactionDescription,
  classifyApiFailure,
  fetchNotificationCategories,
  isDebitDuplicate,
  localDateString,
  markDebitProcessed,
  resolveExpenseCategory,
} from '../services/notifications/debit/notificationDebitHelpers';

const baseTx = (over: Partial<ParsedTransaction> = {}): ParsedTransaction => ({
  isFinancial: true,
  direction: 'DEBIT',
  amount: '420.00',
  currency: 'INR',
  merchant: 'Swiggy',
  accountTail: '1234',
  referenceNumber: 'UTR999',
  ...over,
} as ParsedTransaction);

describe('notificationDebitHelpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('builds clean transaction descriptions across merchant, category fallback, and defaults', () => {
    expect(buildTransactionDescription(baseTx({ merchant: 'Zomato' }), 'Food', false)).toBe('Zomato');
    expect(buildTransactionDescription(baseTx({ merchant: 'Acme Corp' }), 'Income', true)).toBe('Credit from Acme Corp');
    expect(buildTransactionDescription(baseTx({ merchant: '  ' }), 'Groceries', false)).toBe('Groceries');
    expect(buildTransactionDescription(baseTx({ merchant: '' }), '', false)).toBe('Bank Debit');
    expect(buildTransactionDescription(baseTx({ merchant: '' }), null, true)).toBe('Bank Credit');
  });

  it('classifies API failures into auth, network, server, and client buckets', () => {
    expect(classifyApiFailure({ status: 401 })).toBe('auth');
    expect(classifyApiFailure({ status: 403 })).toBe('auth');
    expect(classifyApiFailure({ code: 'UNAUTHORIZED' })).toBe('auth');
    expect(classifyApiFailure({ code: 'FORBIDDEN' })).toBe('auth');
    expect(classifyApiFailure({ status: 0 })).toBe('network');
    expect(classifyApiFailure({ code: 'TIMEOUT' })).toBe('network');
    expect(classifyApiFailure({ code: 'NETWORK_OFFLINE' })).toBe('network');
    expect(classifyApiFailure({ status: 429 })).toBe('server');
    expect(classifyApiFailure({ status: 503 })).toBe('server');
    expect(classifyApiFailure({ code: 'DATABASE_WARMUP' })).toBe('server');
    expect(classifyApiFailure({ status: 400 })).toBe('client');
  });

  it('formats local YYYY-MM-DD dates from explicit timestamps', () => {
    const ms = new Date(2026, 11, 7, 23, 55, 0).getTime();
    expect(localDateString(ms)).toBe('2026-12-07');
    expect(localDateString(undefined)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('deduplicates within 5 minutes and prunes expired/partial cache entries', () => {
    const nowSpy = jest.spyOn(Date, 'now');
    const tx = baseTx({ referenceNumber: 'UTR-DEDUP-PRUNE', amount: '99.00' });
    const t0 = 1_700_000_000_000;
    nowSpy.mockReturnValue(t0);
    expect(isDebitDuplicate(tx, t0)).toBe(false);
    markDebitProcessed(tx, t0);
    expect(isDebitDuplicate(tx, t0 + 60_000)).toBe(true);
    expect(isDebitDuplicate(tx, t0 + 10 * 60_000)).toBe(false);

    // Add a newer copy, then advance past t0's TTL so partial pruning runs
    nowSpy.mockReturnValue(t0 + 4 * 60_000);
    markDebitProcessed(tx, t0 + 4 * 60_000);
    nowSpy.mockReturnValue(t0 + 6 * 60_000);
    expect(isDebitDuplicate(tx, t0 + 4 * 60_000)).toBe(true);

    // Advance past all entries' TTL so full delete runs
    nowSpy.mockReturnValue(t0 + 20 * 60_000);
    expect(isDebitDuplicate(tx, t0 + 20 * 60_000)).toBe(false);
    nowSpy.mockRestore();
  });

  it('fetches global and user categories via allSettled tolerating partial failures and non-arrays', async () => {
    mockApiRequest
      .mockResolvedValueOnce([{ id: 1, name: 'Food' }])
      .mockRejectedValueOnce(new Error('user cats down'));
    expect(await fetchNotificationCategories('42')).toEqual([{ id: 1, name: 'Food' }]);

    mockApiRequest.mockResolvedValueOnce({ bad: true }).mockResolvedValueOnce([{ id: 2, name: 'Pets' }]);
    expect(await fetchNotificationCategories('42')).toEqual([{ id: 2, name: 'Pets' }]);
  });

  it('resolves category via ML exact/substring match, keyword heuristic, fallback, and catches outer errors', async () => {
    const cats = [
      { id: 1, name: 'Food & Dining' },
      { id: 2, name: 'Transport' },
      { id: 3, name: 'Other' },
    ];

    mockApiRequest.mockResolvedValueOnce({ category: 'food_dining', confidence: 0.91 });
    expect(await resolveExpenseCategory(baseTx({ merchant: 'Swiggy' }), 'paid', '1', { cachedCategories: cats }))
      .toEqual({ categoryId: 1, categoryName: 'Food & Dining', mlFailed: false });

    // Substring ML match (without confidence field)
    mockApiRequest.mockResolvedValueOnce({ category: 'dining' });
    expect(await resolveExpenseCategory(baseTx({ merchant: 'Cafe' }), 'paid', '1', { cachedCategories: cats }))
      .toEqual({ categoryId: 1, categoryName: 'Food & Dining', mlFailed: false });

    // ML failure -> keyword heuristic match
    mockApiRequest.mockRejectedValueOnce(new Error('ml down'));
    expect(await resolveExpenseCategory(baseTx({ merchant: 'Metro Transport' }), 'debit metro transport', '1', { cachedCategories: cats }))
      .toEqual({ categoryId: 2, categoryName: 'Transport', mlFailed: true });

    // No keyword / no Other -> first valid category fallback
    expect(await resolveExpenseCategory(baseTx({ merchant: 'Mystery' }), 'paid', '1', {
      cachedCategories: [{ id: 9, name: 'Utilities' }],
      skipMlClassify: true,
    })).toEqual({ categoryId: 9, categoryName: 'Utilities', mlFailed: false });

    // Outer catch guard
    const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});
    const badCats = { get length(): number { throw new Error('boom'); } } as unknown as Array<{ id: number; name: string }>;
    expect(await resolveExpenseCategory(baseTx(), 'paid', '1', { cachedCategories: badCats }))
      .toEqual({ categoryId: null, categoryName: null, mlFailed: false });
    expect(debugSpy).toHaveBeenCalled();
    debugSpy.mockRestore();
  });
});
