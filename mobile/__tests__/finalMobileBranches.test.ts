/**
 * @file finalMobileBranches.test.ts
 * @description Targeted tests closing the final uncovered lines in markdownConstants,
 * serverConfig, notificationDebitHelpers, and notifications.
 */

const mockAsyncStorage = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
};
const mockApiRequest = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: unknown[]) => mockAsyncStorage.getItem(...args),
    setItem: (...args: unknown[]) => mockAsyncStorage.setItem(...args),
    removeItem: (...args: unknown[]) => mockAsyncStorage.removeItem(...args),
  },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    setCaptureBaseUrl: jest.fn(),
    setCapturePreferences: jest.fn(),
  },
}));
jest.mock('../services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));

import { findClosingTicks, matchFenceOpen } from '../utils/markdown/markdownConstants';
import { resolveAvatarUrl } from '../services/api/serverConfig';
import {
  fetchNotificationCategories,
  resolveExpenseCategory,
} from '../services/notifications/debit/notificationDebitHelpers';
import type { ParsedTransaction } from '../services/receipts/debitParser';

describe('final mobile branch closures', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'debug').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('covers empty/whitespace input in matchFenceOpen', () => {
    expect(matchFenceOpen('')).toBeNull();
    expect(matchFenceOpen('   ')).toBeNull();
    expect(matchFenceOpen('```ts')).toEqual({ char: '`', len: 3, language: 'ts' });
    expect(findClosingTicks('a``', 0, 1)).toBe(-1);
  });

  it('covers malformed http URL catch in resolveAvatarUrl', () => {
    expect(resolveAvatarUrl('http://[invalid')).toBeNull();
  });

  it('covers ML substring match, fetch outer catch, and resolve outer catch in notificationDebitHelpers', async () => {
    const parsed: ParsedTransaction = {
      amount: 100,
      currency: 'INR',
      merchant: 'Cafe',
      direction: 'debit',
    };
    const cats = [{ id: 10, name: 'Food & Dining' }];

    // Line 165: partial substring match (both >= 3 chars)
    mockApiRequest.mockResolvedValueOnce({ category: 'food', confidence: 0.85 });
    const res = await resolveExpenseCategory(parsed, 'Cafe', 'u1', { cachedCategories: cats });
    expect(res).toEqual({ categoryId: 10, categoryName: 'Food & Dining', mlFailed: false });

    // Line 53-54: Promise.allSettled throws synchronously
    const origAllSettled = Promise.allSettled;
    Promise.allSettled = () => {
      throw new Error('boom');
    };
    try {
      expect(await fetchNotificationCategories('u1')).toEqual([]);
    } finally {
      Promise.allSettled = origAllSettled;
    }

    // Line 204: outer catch inside resolveExpenseCategory when cachedCategories throws on access
    const evilOptions = {
      get cachedCategories(): never {
        throw new Error('getter fail');
      },
    };
    expect(await resolveExpenseCategory(parsed, 'Cafe', 'u1', evilOptions)).toEqual({
      categoryId: null,
      categoryName: null,
      mlFailed: false,
    });
  });
});
