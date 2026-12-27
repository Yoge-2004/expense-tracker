/**
 * @file dashboardAndFormValidation.test.ts
 * @description Focused Jest unit tests for pure dashboard KPI/sorting helpers,
 * expense/budget form validators, and ML category/merchant/duplicate helpers.
 */

jest.mock('../services/api', () => ({
  ApiError: class ApiError extends Error {
    constructor(message: string) {
      super(message);
    }
  },
  apiRequest: jest.fn(() => Promise.resolve({})),
}));

import {
  buildUnifiedTransactions,
  computeDashboardKpis,
} from '../hooks/dashboard/dashboardMetricsCompute';
import {
  mapExpenseValidationErrors,
  validateExpenseFormDraft,
} from '../hooks/expense/expenseFormValidation';
import {
  findDuplicateCandidateDescriptions,
  matchCategoryFromCanonical,
  normalizeMerchantMatches,
  toCanonicalCategory,
} from '../hooks/expense/expenseMlHelpers';
import {
  mapBudgetApiValidationErrors,
  validateBudgetForm,
} from '../hooks/forms/budgetFormValidation';

describe('validateExpenseFormDraft & mapExpenseValidationErrors', () => {
  it('accepts a valid recurring custom expense and rejects invalid boundaries', () => {
    expect(
      validateExpenseFormDraft({
        description: 'Cloud Hosting',
        amount: '1500.50',
        categoryId: 3,
        expenseDate: '2026-12-20',
        isRecurring: true,
        frequency: 'CUSTOM',
        intervalDays: '30',
      })
    ).toEqual({});

    const errors = validateExpenseFormDraft({
      description: ' ',
      amount: '-10',
      categoryId: null,
      expenseDate: '2026-02-31',
      isRecurring: true,
      frequency: 'CUSTOM',
      intervalDays: '400',
    });
    expect(errors.description).toBeDefined();
    expect(errors.amount).toBeDefined();
    expect(errors.category).toBeDefined();
    expect(errors.date).toBeDefined();
    expect(errors.intervalDays).toBeDefined();
  });

  it('maps backend validation keys onto form field keys', () => {
    const mapped = mapExpenseValidationErrors({
      description: 'Too long',
      amount: 'Invalid',
      categoryId: 'Missing',
      expenseDate: 'Bad date',
      intervalDays: 'Out of range',
    });
    expect(mapped).toEqual({
      description: 'Too long',
      amount: 'Invalid',
      category: 'Missing',
      date: 'Bad date',
      intervalDays: 'Out of range',
    });
  });
});

describe('expenseMlHelpers', () => {
  it('maps category aliases canonically and resolves matching category options', () => {
    expect(toCanonicalCategory('Groceries & Dining')).toBe('food_dining');
    expect(toCanonicalCategory('Cab / Fuel')).toBe('transportation');
    expect(toCanonicalCategory('Medical Pharmacy')).toBe('healthcare_medical');
    expect(toCanonicalCategory('Salary')).toBe('income');
    expect(toCanonicalCategory('Unrecognized Thing')).toBe('shopping_retail');

    const matched = matchCategoryFromCanonical('food_dining', [
      { id: 1, name: 'Bills' },
      { id: 2, name: 'Food & Dining' },
    ]);
    expect(matched?.id).toBe(2);
  });

  it('filters low-similarity merchants and strips banking noise tokens', () => {
    const suggestions = normalizeMerchantMatches([
      { merchant: 'parse this banking sms and extract entities hdfc upi swiggy instamart', similarity: 0.88 },
      { merchant: 'noise', similarity: 0.12 },
    ]);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].merchant).toBe('Swiggy instamart');
  });

  it('finds duplicate candidate descriptions within tolerance from stored cache JSON', () => {
    const stored = JSON.stringify({
      expenses: [
        { amount: 250, description: 'Uber Ride' },
        { amount: 252, description: 'Metro Pass' },
        { amount: 900, description: 'Rent' },
      ],
    });
    expect(findDuplicateCandidateDescriptions(stored, 250)).toEqual(['Uber Ride', 'Metro Pass']);
  });
});

describe('validateBudgetForm & mapBudgetApiValidationErrors', () => {
  it('validates positive caps and custom interval ranges', () => {
    const ok = validateBudgetForm({
      budgetCategoryId: 4,
      budgetLimit: '10000',
      budgetPeriod: 'CUSTOM',
      budgetIntervalDays: '14',
    });
    expect(ok.fieldErrors).toEqual({});
    expect(ok.parsedLimit).toBe(10000);
    expect(ok.parsedIntervalDays).toBe(14);

    const bad = validateBudgetForm({
      budgetCategoryId: null,
      budgetLimit: '100000001',
      budgetPeriod: 'CUSTOM',
      budgetIntervalDays: '0',
    });
    expect(bad.fieldErrors.budgetCategory).toBeDefined();
    expect(bad.fieldErrors.budgetLimit).toBeDefined();
    expect(bad.fieldErrors.budgetIntervalDays).toBeDefined();
  });

  it('maps backend budget error keys', () => {
    expect(
      mapBudgetApiValidationErrors({
        categoryId: 'Required',
        limitAmount: 'Must be positive',
        intervalDays: 'Invalid',
      })
    ).toEqual({
      budgetCategory: 'Required',
      budgetLimit: 'Must be positive',
      budgetIntervalDays: 'Invalid',
    });
  });
});

describe('dashboardMetricsCompute', () => {
  it('computes net cash flow, savings rate, top category, and sorts unified ledger', () => {
    const today = new Date();
    const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
      today.getDate()
    ).padStart(2, '0')}`;
    const expenses = [
      { id: 1, description: 'Lunch', amount: 300, expenseDate: ymd, categoryName: 'Food' },
      { id: 2, description: 'Cab', amount: 100, expenseDate: ymd, categoryName: 'Transport' },
    ];
    const incomes = [{ id: 10, description: 'Salary', amount: 1000, incomeDate: ymd, source: 'Work' }];

    const kpis = computeDashboardKpis({
      dashboardExpenses: expenses,
      dashboardIncomes: incomes,
      expenses,
      incomes,
      budgets: [{ id: 1, categoryId: 1, categoryName: 'Food', limit: 2000, spent: 300, percentage: 15 }],
      subscriptions: [],
    });

    expect(kpis.totalSpent).toBe(400);
    expect(kpis.totalIncome).toBe(1000);
    expect(kpis.netCashFlow).toBe(600);
    expect(kpis.savingsRate).toBe('60.0');
    expect(kpis.highestCatName).toBe('Food');
    expect(kpis.highestCatAmt).toBe(300);
    expect(kpis.noSpendStreak).toBe(0);

    const sortedAmtDesc = buildUnifiedTransactions('all', expenses, incomes, 'amount-desc');
    expect(sortedAmtDesc.map((tx) => tx.uniqueKey)).toEqual(['inc-10', 'exp-1', 'exp-2']);
  });
});
