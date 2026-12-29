/**
 * @file debitHelpersCoverage.test.ts
 * @description Unit tests for notificationDebitHelpers covering dedupe, failure classification, and category resolution.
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

const sampleParsed: ParsedTransaction = {
  amount: 250,
  currency: 'INR',
  merchant: 'Swiggy',
  direction: 'debit',
  accountTail: '1234',
  referenceNumber: 'REF-1',
};

describe('notificationDebitHelpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));
    jest.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('builds transaction descriptions for merchants, fallback categories, and defaults', () => {
    expect(buildTransactionDescription(sampleParsed, 'Food', false)).toBe('Swiggy');
    expect(buildTransactionDescription(sampleParsed, 'Food', true)).toBe('Credit from Swiggy');
    expect(buildTransactionDescription({ ...sampleParsed, merchant: '' }, 'Food', false)).toBe('Food');
    expect(buildTransactionDescription({ ...sampleParsed, merchant: '' }, '', false)).toBe('Bank Debit');
    expect(buildTransactionDescription({ ...sampleParsed, merchant: '' }, '', true)).toBe('Bank Credit');
  });

  it('fetches global and user categories and tolerates partial/full rejections', async () => {
    mockApiRequest
      .mockResolvedValueOnce([{ id: 1, name: 'Food' }])
      .mockResolvedValueOnce([{ id: 2, name: 'Travel' }]);
    expect(await fetchNotificationCategories('u1')).toEqual([
      { id: 1, name: 'Food' },
      { id: 2, name: 'Travel' },
    ]);

    mockApiRequest.mockRejectedValueOnce(new Error('fail')).mockResolvedValueOnce('not-array');
    expect(await fetchNotificationCategories('u1')).toEqual([]);
  });

  it('classifies API failures and formats local date strings', () => {
    expect(classifyApiFailure({ status: 401 })).toBe('auth');
    expect(classifyApiFailure({ code: 'FORBIDDEN' })).toBe('auth');
    expect(classifyApiFailure({ status: 503 })).toBe('server');
    expect(classifyApiFailure({ code: 'DATABASE_WARMUP' })).toBe('server');
    expect(classifyApiFailure({ status: 0 })).toBe('network');
    expect(classifyApiFailure({ code: 'TIMEOUT' })).toBe('network');
    expect(classifyApiFailure({ status: 400 })).toBe('client');
    expect(classifyApiFailure(null)).toBe('network');

    expect(localDateString(Date.UTC(2026, 11, 28, 12, 0, 0))).toMatch(/^2026-12-28$/);
    expect(localDateString(0)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('deduplicates processed debits inside the 5-minute window and prunes expired cache entries', () => {
    const tx: ParsedTransaction = { ...sampleParsed, referenceNumber: 'DEDUP-1' };
    expect(isDebitDuplicate(tx)).toBe(false);
    markDebitProcessed(tx);
    expect(isDebitDuplicate(tx)).toBe(true);

    // Advance 2m -> still fresh
    jest.advanceTimersByTime(2 * 60 * 1000);
    markDebitProcessed(tx);
    // Advance 4m -> first entry expired (partial prune), second still fresh
    jest.advanceTimersByTime(4 * 60 * 1000);
    expect(isDebitDuplicate(tx)).toBe(true);

    // Advance past 5m -> all entries pruned
    jest.advanceTimersByTime(6 * 60 * 1000);
    expect(isDebitDuplicate(tx)).toBe(false);
  });

  it('resolves expense categories via ML exact/partial match, failure, keyword heuristic, and fallbacks', async () => {
    const cats = [
      { id: 10, name: 'Food & Dining' },
      { id: 20, name: 'Travel' },
      { id: 30, name: 'Other Expenses' },
    ];

    // 1. ML exact/partial match
    mockApiRequest.mockResolvedValueOnce({ category: 'food dining', confidence: 0.9 });
    expect(await resolveExpenseCategory(sampleParsed, 'Swiggy', 'u1', { cachedCategories: cats })).toEqual({
      categoryId: 10,
      categoryName: 'Food & Dining',
      mlFailed: false,
    });

    // 2. ML throws -> mlFailed: true, falls back to keyword heuristic ("travel")
    mockApiRequest.mockRejectedValueOnce(new Error('ml down'));
    expect(
      await resolveExpenseCategory({ ...sampleParsed, merchant: '' }, 'Paid for travel cab', 'u1', {
        cachedCategories: cats,
      })
    ).toEqual({
      categoryId: 20,
      categoryName: 'Travel',
      mlFailed: true,
    });

    // 3. skipMlClassify -> falls back to "Other/Misc" category
    expect(
      await resolveExpenseCategory({ ...sampleParsed, merchant: 'UnknownShop' }, 'UnknownShop', 'u1', {
        cachedCategories: cats,
        skipMlClassify: true,
      })
    ).toEqual({
      categoryId: 30,
      categoryName: 'Other Expenses',
      mlFailed: false,
    });

    // 4. No "Other" category -> falls back to first valid category ID
    expect(
      await resolveExpenseCategory({ ...sampleParsed, merchant: 'Mystery' }, 'Mystery', 'u1', {
        cachedCategories: [{ id: 99, name: 'Groceries' }],
        skipMlClassify: true,
      })
    ).toEqual({
      categoryId: 99,
      categoryName: 'Groceries',
      mlFailed: false,
    });
  });
});
