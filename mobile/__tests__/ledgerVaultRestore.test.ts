/**
 * @file ledgerVaultRestore.test.ts
 * @description Unit tests for server ledger fetching, restore plan computation,
 * idempotent replay, backoff/error capture, unmapped category handling, and verify-pass failure.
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
    mockApi.mockResolvedValueOnce([]).mockResolvedValueOnce([]); // category id refresh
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

  it('captures ApiError, string errors, unmapped budgets/subscriptions, includeConflicts, and verify failure', async () => {
    const device: LedgerData = {
      expenses: [],
      budgets: [{ categoryName: 'UnmappedBudget', limitAmount: 500 }],
      categories: [],
      subscriptions: [{ description: 'UnmappedSub', amount: 199, frequency: 'MONTHLY', categoryName: 'NoCat' }],
      incomes: [{ source: 'FailInc', amount: 100, incomeDate: '2026-12-01' }],
      savingsGoals: [{ name: 'FailGoal', targetAmount: 1000, currentAmount: 0 }],
      loans: [],
    };
    mockServerRead(emptyLedger()); // initial plan
    mockApi.mockResolvedValueOnce([]).mockResolvedValueOnce([]); // category id refresh
    mockServerRead(emptyLedger()); // post-sub plan
    mockApi.mockRejectedValueOnce(new ApiError('bad income', 400)); // POST income fails
    mockApi.mockRejectedValueOnce('raw goal failure'); // POST goal fails
    mockApi.mockRejectedValueOnce(new Error('verify down')); // verify pass fails

    const res = await applyRestoreWith(
      async () => ({ data: device, source: 'vault' }),
      1,
      undefined,
      { includeConflicts: true }
    );
    expect(res.created).toBe(0);
    expect(res.failures).toHaveLength(4);
    expect(res.failures.some((f) => f.error === 'bad income')).toBe(true);
    expect(res.failures.some((f) => f.error === 'raw goal failure')).toBe(true);
    expect(res.remainingAfterVerify).toBe(0);
    expect(res.verified).toBe(false);
  });
});
