/**
 * @file restoreDebitInsightBranches.test.ts
 * @description Targeted edge-branch unit tests closing remaining reachable branches across
 * `debitParser`, `insightEngine`, and `ledgerVaultRestore`.
 */

import { parseFinancialMessage } from '../services/receipts/debitParser';
import { generateInsights, goalFeasibility, projection } from '../utils/insights/insightEngine';
import { applyRestoreWith } from '../services/ledgerVaultRestore';

jest.mock('../services/api', () => ({
  apiRequest: jest.fn(),
  invalidateApiCache: jest.fn(),
}));

jest.mock('../services/loans', () => ({
  getLoans: jest.fn(),
}));

import { apiRequest } from '../services/api';
import { getLoans } from '../services/loans';

const mockApi = apiRequest as jest.Mock;
const mockLoans = getLoans as jest.Mock;

describe('debitParser edge branches', () => {
  it('picks the non-balance tagged amount closest to the keyword and handles suffix currency', () => {
    const msg = 'Paid Rs 1,200 at Cafe. Earlier Rs 500 cashback. Avl Bal Rs 9,800.';
    const parsed = parseFinancialMessage(msg);
    expect(parsed.isFinancial).toBe(true);
    expect(parsed.amount).toBe(1200);

    const suffix = parseFinancialMessage('Debited 250.50 INR towards Metro card');
    expect(suffix.isFinancial).toBe(true);
    expect(suffix.amount).toBe(250.5);
  });

  it('ignores excluded/balance bare numbers and zero tagged amounts cleanly', () => {
    const zeroTagged = parseFinancialMessage('Debited Rs 0.00 fee; actual charge 149.00 at Store');
    expect(zeroTagged.amount).toBeNull();

    const excludedBare = parseFinancialMessage('Debited from card 4321 ref 987654 amount 320.00');
    expect(excludedBare.amount).toBe(320);

    const noAmt = parseFinancialMessage('Amount of Rs 0 spent today');
    expect(noAmt.amount).toBeNull();
  });
});

describe('insightEngine edge branches', () => {
  it('skips invalid dates in completed history during weekday projection', () => {
    const expenses = [
      { amount: 100, expenseDate: '2026-09-10' },
      { amount: 250, expenseDate: 'not-a-date' },
      { amount: 50, expenseDate: '2026-10-02' },
    ];
    const insight = projection(expenses, new Date(2026, 9, 5));
    expect(insight.id).toBe('projection');
    expect(insight.confidence).toBe('moderate');
  });

  it('ignores non-positive/funded goals, uses singular month label, and handles empty data', () => {
    const expenses = [
      { amount: 100, expenseDate: '2026-08-05' },
      { amount: 100, expenseDate: '2026-09-05' },
    ];
    const incomes = [
      { amount: 300, incomeDate: '2026-08-01', kind: 'EARNED' },
      { amount: 300, incomeDate: '2026-09-01', kind: 'EARNED' },
    ];
    const goals = [
      { name: 'Zero', targetAmount: 0, currentAmount: 0 },
      { name: 'Done', targetAmount: 100, currentAmount: 120 },
      { name: 'Soon', targetAmount: 150, currentAmount: 50 },
      { name: 'Later', targetAmount: 5000, currentAmount: 0 },
    ];
    const out = goalFeasibility(goals, expenses, incomes, new Date(2026, 9, 10), 5);
    expect(out).toHaveLength(2);
    expect(out[0].summary).toContain('1 month away');
    expect(out[1].kind).toBe('informational');

    const empty = generateInsights({});
    expect(empty.length).toBeGreaterThanOrEqual(1);
    expect(empty.some((i) => i.id === 'projection')).toBe(true);
  });
});

describe('ledgerVaultRestore edge branches', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('records unmapped labels cleanly when description/source/name/categoryName are nullish', async () => {
    const device = {
      source: 'local' as const,
      data: {
        expenses: [{ amount: 10, description: null, categoryName: 'Ghost', expenseDate: '2026-05-01' }],
        subscriptions: [{ amount: 20, description: null, categoryName: 'Ghost', frequency: 'MONTHLY', expenseDate: '2026-05-01' }],
        budgets: [{ limit: 100, categoryName: 'Ghost', period: 'MONTHLY' }],
        incomes: [{ amount: 50, source: null, incomeDate: '2026-05-01' }],
        savingsGoals: [{ name: null, targetAmount: 100, currentAmount: 0 }],
        loans: [{ counterparty: null, type: 'LENT', amount: 30, adjustmentDate: '2026-05-01' }],
        categories: [],
      },
    };
    const emptyServer = [];
    mockLoans.mockResolvedValue(emptyServer);
    mockApi.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (opts?.method === 'POST') return { id: 99 };
      if (path.includes('/categories/')) return [];
      return emptyServer;
    });

    const result = await applyRestoreWith(async () => device, 7);
    expect(result.failures).toHaveLength(3);
    expect(result.created).toBe(3);
    expect(result.failures.every((f) => f.error === 'category not found on server')).toBe(true);
  });
});
