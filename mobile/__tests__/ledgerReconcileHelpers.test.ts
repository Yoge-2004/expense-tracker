/**
 * @file ledgerReconcileHelpers.test.ts
 * @description Unit tests for ledger reconciliation DTO builders, recurrence date-shifting math,
 * field normalizers, and suspicious-drop detection guards.
 */

import { bodies, clean, recurringStartDate, shiftPeriod } from '../utils/ledger/ledgerReconcileBodies';
import {
  asList,
  isSuspiciousDrop,
  isoDate,
  ledgerRichness,
  money,
  norm,
} from '../utils/ledger/ledgerReconcileTypes';

describe('ledgerReconcileTypes', () => {
  it('normalizes lists, text, money, and ISO/Jackson dates', () => {
    expect(asList([1, 2])).toEqual([1, 2]);
    expect(asList('not-a-list')).toEqual([]);
    expect(norm('  Food   &  Dining ')).toBe('food & dining');
    expect(norm(null)).toBe('');
    expect(money('12.5')).toBe('12.50');
    expect(money('abc')).toBe('0.00');
    expect(isoDate('2026-05-12T10:20:30Z')).toBe('2026-05-12');
    expect(isoDate([2026, 5, 2])).toBe('2026-05-02');
    expect(isoDate(null)).toBe('');
  });

  it('computes ledger richness and detects suspicious drops', () => {
    expect(ledgerRichness(null)).toBe(0);
    const full = {
      expenses: [{}, {}, {}],
      incomes: [{}],
      savingsGoals: [{}],
      loans: [{}],
      subscriptions: [],
      budgets: [],
    };
    expect(ledgerRichness(full)).toBe(6);
    expect(isSuspiciousDrop(full, { expenses: [{}, {}] })).toBe(true);
    expect(isSuspiciousDrop(full, { expenses: [{}, {}, {}, {}, {}] })).toBe(false);
    expect(isSuspiciousDrop({ expenses: [{}, {}] }, {})).toBe(false);
  });
});

describe('ledgerReconcileBodies', () => {
  const cats = new Map<string, number>([['food', 11]]);

  it('drops null, undefined, and NaN fields cleanly', () => {
    expect(clean({ a: 1, b: null, c: undefined, d: Number.NaN, e: false, f: '' })).toEqual({
      a: 1,
      e: false,
      f: '',
    });
  });

  it('shifts dates across all recurrence frequencies and clamps month ends', () => {
    expect(shiftPeriod('2026-01-31', 'MONTHLY', null, 1)).toBe('2026-02-28');
    expect(shiftPeriod('2024-01-31', 'MONTHLY', null, 1)).toBe('2024-02-29');
    expect(shiftPeriod('2026-01-10', 'DAILY', null, 1)).toBe('2026-01-11');
    expect(shiftPeriod('2026-01-10', 'WEEKLY', null, -1)).toBe('2026-01-03');
    expect(shiftPeriod('2024-02-29', 'YEARLY', null, 1)).toBe('2025-02-28');
    expect(shiftPeriod('2026-01-10', 'CUSTOM', 10, 1)).toBe('2026-01-20');
    expect(shiftPeriod('2026-01-10', 'CUSTOM', 0, 1)).toBe('2026-01-11');
    expect(recurringStartDate('2026-03-31', 'MONTHLY', null)).toBe('2026-02-28');
    expect(recurringStartDate('2026-02-28', 'MONTHLY', null)).toBe('2026-01-28');
  });

  it('builds upload DTOs and skips unmapped category records', () => {
    expect(bodies.expense({ categoryName: 'Missing', amount: 10 }, cats)).toBeNull();
    expect(
      bodies.expense({ categoryName: 'Food', amount: '42', expenseDate: [2026, 4, 1], description: 'Lunch' }, cats)
    ).toEqual({ amount: 42, description: 'Lunch', expenseDate: '2026-04-01', categoryId: 11 });

    expect(bodies.income({ amount: '100', source: ' ', incomeDate: '2026-04-02', isRecurring: true })).toMatchObject({
      amount: 100,
      source: 'Other',
      incomeDate: '2026-04-02',
      isRecurring: true,
    });
    expect(bodies.goal({ name: 'Trip', targetAmount: 500, targetDate: '2026-12-01', nextDueDate: '2026-05-01' })).toMatchObject({
      name: 'Trip',
      targetAmount: 500,
      currentAmount: 0,
      targetDate: '2026-12-01',
      nextDueDate: '2026-05-01',
    });
    expect(bodies.loan({ counterparty: 'Sam', type: 'LENT', amount: 20, adjustmentDate: '2026-04-01', dueDate: '2026-05-01', reminderDate: '2026-04-28' })).toMatchObject({
      counterparty: 'Sam',
      amount: 20,
      isSettled: false,
      dueDate: '2026-05-01',
      reminderDate: '2026-04-28',
    });
    expect(bodies.budget({ categoryName: 'Unknown', limit: 100 }, cats)).toBeNull();
    expect(bodies.budget({ categoryName: 'Food', limitAmount: 300, startDate: '2026-04-01' }, cats)).toMatchObject({
      categoryId: 11,
      limitAmount: 300,
      startDate: '2026-04-01',
    });
    expect(bodies.subscription({ categoryName: 'Unknown', amount: 15 }, cats)).toBeNull();
    expect(bodies.subscription({ categoryName: 'Food', amount: 15, nextDueDate: '2026-05-10', frequency: 'monthly' }, cats)).toMatchObject({
      categoryId: 11,
      amount: 15,
      expenseDate: '2026-04-10',
      frequency: 'MONTHLY',
    });
    expect(bodies.subscription({ categoryName: 'Food', amount: 15 }, cats)?.expenseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
