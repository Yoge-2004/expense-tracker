/**
 * @file notificationDebitHelpers.test.ts
 * @description Unit tests for notification debit helper utilities: description formatting,
 * API failure classification, local dates, deduplication window, and 3-tier category resolution.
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
    expect(classifyApiFailure({ code: 'FORBIDDEN' })).toBe('auth');
    expect(classifyApiFailure({ status: 0 })).toBe('network');
    expect(classifyApiFailure({ code: 'TIMEOUT' })).toBe('network');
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

  it('deduplicates repeated debits only inside the 5-minute event window', () => {
    const tx = baseTx({ referenceNumber: 'UTR-DEDUP-1', amount: '99.00' });
    const t0 = Date.now();
    expect(isDebitDuplicate(tx, t0)).toBe(false);
    markDebitProcessed(tx, t0);
    expect(isDebitDuplicate(tx, t0 + 60_000)).toBe(true);
    expect(isDebitDuplicate(tx, t0 + 10 * 60_000)).toBe(false);
  });

  it('fetches global and user categories via allSettled tolerating partial failures', async () => {
    mockApiRequest
      .mockResolvedValueOnce([{ id: 1, name: 'Food' }])
      .mockRejectedValueOnce(new Error('user cats down'));
    const cats = await fetchNotificationCategories('42');
    expect(cats).toEqual([{ id: 1, name: 'Food' }]);
  });

  it('resolves category via ML inference, keyword heuristic, and Other/Misc fallback', async () => {
    const cats = [
      { id: 1, name: 'Food & Dining' },
      { id: 2, name: 'Transport' },
      { id: 3, name: 'Other' },
    ];

    // 1. ML inference match
    mockApiRequest.mockResolvedValueOnce({ category: 'food_dining', confidence: 0.91 });
    const mlMatch = await resolveExpenseCategory(baseTx({ merchant: 'Swiggy' }), 'paid', '1', {
      cachedCategories: cats,
    });
    expect(mlMatch).toEqual({ categoryId: 1, categoryName: 'Food & Dining', mlFailed: false });

    // 2. ML failure -> keyword heuristic match
    mockApiRequest.mockRejectedValueOnce(new Error('ml down'));
    const kwMatch = await resolveExpenseCategory(
      baseTx({ merchant: 'Metro Transport' }),
      'debit metro transport',
      '1',
      { cachedCategories: cats }
    );
    expect(kwMatch).toEqual({ categoryId: 2, categoryName: 'Transport', mlFailed: true });

    // 3. skipMlClassify + no keyword -> Other fallback
    const fallback = await resolveExpenseCategory(baseTx({ merchant: 'Mystery Shop' }), 'paid', '1', {
      cachedCategories: cats,
      skipMlClassify: true,
    });
    expect(fallback).toEqual({ categoryId: 3, categoryName: 'Other', mlFailed: false });
  });
});
