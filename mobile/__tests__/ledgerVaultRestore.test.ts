/**
 * @file ledgerVaultRestore.test.ts
 * @description Unit tests for server ledger fetching, restore plan computation,
 * idempotent replay, mapped/unmapped categories, backoff retries, concurrency, and failure reporting.
 */

jest.mock('../services/api', () => {
  class MockApiError extends Error {
    status: number;
    constructor(msg: string, status = 500) {
      super(msg);
      this.status = status;
    }
  }
  return {
    apiRequest: jest.fn(),
    ApiError: MockApiError,
    invalidateApiCache: jest.fn(),
  };
});
jest.mock('../services/loans', () => ({
  getLoans: jest.fn(),
}));

import { ApiError, apiRequest } from '../services/api';
import { getLoans } from '../services/loans';
import {
  applyRestoreWith,
  computeRestorePlanWith,
  fetchServerLedger,
} from '../services/ledgerVaultRestore';
import type { LedgerData } from '../utils/ledger/ledgerReconcile';

const mockApi = apiRequest as unknown as jest.Mock;
const mockGetLoans = getLoans as unknown as jest.Mock;

function emptyLedger(): LedgerData {
  return {
    expenses: [],
    budgets: [],
    categories: [],
    subscriptions: [],
    incomes: [],
    savingsGoals: [],
    loans: [],
  };
}

function mockServerRead(ledger: LedgerData = emptyLedger()) {
  mockApi
    .mockResolvedValueOnce(ledger.expenses)
    .mockResolvedValueOnce(ledger.budgets)
    .mockResolvedValueOnce(ledger.categories)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(ledger.subscriptions)
    .mockResolvedValueOnce(ledger.incomes)
    .mockResolvedValueOnce(ledger.savingsGoals);
  mockGetLoans.mockResolvedValueOnce(ledger.loans);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('fetchServerLedger & computeRestorePlanWith', () => {
  it('throws if any server list is not an array', async () => {
    mockApi
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    mockGetLoans.mockResolvedValueOnce([]);
    await expect(fetchServerLedger(1)).rejects.toThrow(/valid expenses list/i);
  });

  it('returns null when device has no ledger snapshot', async () => {
    expect(await computeRestorePlanWith(async () => null, 1)).toBeNull();
  });

  it('computes restore plan when device holds newer records', async () => {
    const device = {
      ...emptyLedger(),
      incomes: [{ id: 1, source: 'Salary', amount: 5000, incomeDate: '2026-12-01' }],
    };
    mockServerRead(emptyLedger());
    const plan = await computeRestorePlanWith(async () => ({ data: device, source: 'vault' }), 1);
    expect(plan).not.toBeNull();
    expect(plan!.total).toBe(1);
    expect(plan!.source).toBe('vault');
  });
});

describe('applyRestoreWith', () => {
  it('returns unverified empty result when device snapshot is null', async () => {
    const res = await applyRestoreWith(async () => null, 1);
    expect(res).toEqual({
      attempted: 0,
      created: 0,
      failures: [],
      remainingAfterVerify: 0,
      conflicts: 0,
      verified: false,
    });
  });

  it('returns early when nothing needs restoring', async () => {
    mockServerRead(emptyLedger());
    const res = await applyRestoreWith(async () => ({ data: emptyLedger(), source: 'vault' }), 1);
    expect(res).toEqual({
      attempted: 0,
      created: 0,
      failures: [],
      remainingAfterVerify: 0,
      conflicts: 0,
      verified: true,
    });
  });

  it('replays missing categories, incomes, goals, loans, and reports unmapped expenses', async () => {
    const device: LedgerData = {
      expenses: [{ description: 'Tea', amount: 20, expenseDate: '2026-12-01', categoryName: 'MissingCat' }],
      budgets: [],
      categories: [{ name: 'Pets' }],
      subscriptions: [],
      incomes: [{ source: 'Bonus', amount: 1000, incomeDate: '2026-12-01' }],
      savingsGoals: [{ name: 'Trip', targetAmount: 5000, currentAmount: 500 }],
      loans: [{ counterparty: 'Sam', amount: 300, direction: 'LENT' }],
    };
    const onProgress = jest.fn();
    mockServerRead(emptyLedger()); // initial plan
    mockApi.mockResolvedValueOnce({}); // POST category
    mockApi.mockResolvedValueOnce(null).mockResolvedValueOnce(null); // non-array category id refresh
    mockServerRead(emptyLedger()); // post-sub plan
    mockApi.mockResolvedValueOnce({}); // POST income
    mockApi.mockResolvedValueOnce({}); // POST goal
    mockApi.mockResolvedValueOnce({}); // POST loan
    mockServerRead(emptyLedger()); // verify pass

    const res = await applyRestoreWith(
      async () => ({ data: device, source: 'cache' }),
      1,
      onProgress
    );
    expect(res.attempted).toBe(5);
    expect(res.created).toBe(4);
    expect(res.failures).toEqual([
      { kind: 'expense', label: 'Tea', error: 'category not found on server' },
    ]);
    expect(res.verified).toBe(false);
    expect(onProgress).toHaveBeenCalledTimes(5);
  });

  it('replays mapped subscriptions, expenses, and budgets and handles null verify snapshot', async () => {
    const device: LedgerData = {
      ...emptyLedger(),
      subscriptions: [{ description: 'Music', amount: 99, categoryName: 'Food', frequency: 'MONTHLY' }],
      expenses: [{ description: 'Lunch', amount: 150, expenseDate: '2026-12-01', categoryName: 'Food' }],
      budgets: [{ categoryName: 'Food', limit: 2000 }],
    };
    mockServerRead(emptyLedger()); // initial plan
    mockApi.mockResolvedValueOnce([{ id: 7, name: 'Food' }]).mockResolvedValueOnce([{ name: 'NoId' }]); // cat map
    mockApi.mockResolvedValueOnce({}); // POST subscription
    mockServerRead(emptyLedger()); // post-sub plan
    mockApi.mockResolvedValueOnce({}); // POST expense
    mockApi.mockResolvedValueOnce({}); // POST budget
    const reader = jest.fn()
      .mockResolvedValueOnce({ data: device, source: 'vault' })
      .mockResolvedValueOnce(null);
    const res = await applyRestoreWith(reader, 1);
    expect(res.created).toBe(3);
    expect(res.failures).toEqual([]);
    expect(res.verified).toBe(true);
  });

  it('records non-retryable Error and non-Error failures and deduplicates concurrent runs', async () => {
    const device: LedgerData = {
      ...emptyLedger(),
      incomes: [{ source: 'Salary', amount: 1000, incomeDate: '2026-12-01' }],
      loans: [{ counterparty: 'Alex', amount: 100, direction: 'BORROWED' }],
    };
    mockServerRead(emptyLedger()); // initial plan
    mockServerRead(emptyLedger()); // post-sub plan
    mockApi.mockRejectedValueOnce(new ApiError('bad income payload', 400)); // POST income
    mockApi.mockRejectedValueOnce('raw string loan failure'); // POST loan
    mockServerRead(emptyLedger()); // verify pass

    const p1 = applyRestoreWith(async () => ({ data: device, source: 'vault' }), 1);
    const p2 = applyRestoreWith(async () => ({ data: device, source: 'vault' }), 1);
    expect(p2).toBe(p1);
    const res = await p1;
    expect(res.created).toBe(0);
    expect(res.failures).toEqual([
      { kind: 'income', label: 'Salary', error: 'bad income payload' },
      { kind: 'loan', label: 'Alex', error: 'raw string loan failure' },
    ]);
  });

  it('retries 429 with backoff, handles includeConflicts, unmapped sub/budget, and verify errors', async () => {
    jest.useFakeTimers();
    try {
      const device: LedgerData = {
        ...emptyLedger(),
        subscriptions: [{ description: 'SubX', amount: 99, categoryName: 'NoCat', frequency: 'MONTHLY' }],
        budgets: [{ categoryName: 'NoCat', limit: 500 }],
        incomes: [{ source: 'Gift', amount: 200, incomeDate: '2026-12-01' }],
      };
      mockServerRead(emptyLedger()); // initial plan
      mockApi.mockResolvedValueOnce([]).mockResolvedValueOnce([]); // category id refresh
      mockServerRead(emptyLedger()); // post-sub plan
      mockApi.mockRejectedValueOnce(new ApiError('rate limited', 429)); // first POST income fails
      mockApi.mockResolvedValueOnce({}); // retry POST income succeeds
      mockApi.mockRejectedValueOnce(new Error('verify boom')); // verify pass fails

      const promise = applyRestoreWith(
        async () => ({ data: device, source: 'vault' }),
        1,
        undefined,
        { includeConflicts: true }
      );
      await jest.advanceTimersByTimeAsync(2000);
      const res = await promise;
      expect(res.created).toBe(1);
      expect(res.failures).toHaveLength(2);
      expect(res.verified).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});
