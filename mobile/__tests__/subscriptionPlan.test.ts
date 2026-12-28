/**
 * @file subscriptionPlan.test.ts
 * @description Unit tests for upcoming subscription charge calculation across all cadences,
 * month-end expense forecasting, and recurring/auto-created expense classification.
 */

import {
  forecastMonth,
  isSubscriptionExpense,
  upcomingSubscriptionCharges,
} from '../utils/reminders/subscriptionPlan';

// 10 Nov 2026 (30-day month, 20 days left after today)
const TODAY = new Date(2026, 10, 10);

describe('upcomingSubscriptionCharges', () => {
  it('counts a monthly charge due later this month and defaults missing frequency', () => {
    expect(
      upcomingSubscriptionCharges([{ amount: 499, frequency: 'MONTHLY', nextDueDate: '2026-11-25' }], TODAY)
    ).toEqual({ total: 499, count: 1 });
    expect(
      upcomingSubscriptionCharges([{ amount: '100', nextDueDate: '2026-11-20' }], TODAY)
    ).toEqual({ total: 100, count: 1 });
    expect(upcomingSubscriptionCharges([])).toEqual({ total: 0, count: 0 });
  });

  it('ignores due today/earlier, next month, invalid dates, and non-positive amounts', () => {
    const r = upcomingSubscriptionCharges(
      [
        { amount: 100, frequency: 'MONTHLY', nextDueDate: '2026-11-10' },
        { amount: 200, frequency: 'MONTHLY', nextDueDate: '2026-11-01' },
        { amount: 300, frequency: 'MONTHLY', nextDueDate: '2026-12-02' },
        { amount: 100, frequency: 'MONTHLY', nextDueDate: 'bad-date' },
        { amount: -50, frequency: 'MONTHLY', nextDueDate: '2026-11-20' },
        { amount: 'NaN', frequency: 'MONTHLY', nextDueDate: '2026-11-20' },
      ],
      TODAY
    );
    expect(r).toEqual({ total: 0, count: 0 });
  });

  it('counts every DAILY, WEEKLY, BI_WEEKLY/BIWEEKLY, QUARTERLY, SEMI_ANNUALLY aliases, YEARLY, and CUSTOM occurrence', () => {
    expect(upcomingSubscriptionCharges([{ amount: 10, frequency: 'DAILY', nextDueDate: '2026-11-28' }], TODAY))
      .toEqual({ total: 30, count: 3 });
    expect(upcomingSubscriptionCharges([{ amount: 50, frequency: 'WEEKLY', nextDueDate: '2026-11-12' }], TODAY))
      .toEqual({ total: 150, count: 3 });
    expect(upcomingSubscriptionCharges([{ amount: 100, frequency: 'BI_WEEKLY', nextDueDate: '2026-11-11' }], TODAY))
      .toEqual({ total: 200, count: 2 });
    expect(upcomingSubscriptionCharges([{ amount: 100, frequency: 'BIWEEKLY', nextDueDate: '2026-11-11' }], TODAY))
      .toEqual({ total: 200, count: 2 });
    expect(upcomingSubscriptionCharges([{ amount: 300, frequency: 'QUARTERLY', nextDueDate: '2026-11-15' }], TODAY))
      .toEqual({ total: 300, count: 1 });
    expect(upcomingSubscriptionCharges([{ amount: 600, frequency: 'SEMI_ANNUALLY', nextDueDate: '2026-11-15' }], TODAY))
      .toEqual({ total: 600, count: 1 });
    expect(upcomingSubscriptionCharges([{ amount: 600, frequency: 'SEMIANNUAL', nextDueDate: '2026-11-15' }], TODAY))
      .toEqual({ total: 600, count: 1 });
    expect(upcomingSubscriptionCharges([{ amount: 600, frequency: 'HALF_YEARLY', nextDueDate: '2026-11-15' }], TODAY))
      .toEqual({ total: 600, count: 1 });
    expect(upcomingSubscriptionCharges([{ amount: 1200, frequency: 'YEARLY', nextDueDate: '2026-11-15' }], TODAY))
      .toEqual({ total: 1200, count: 1 });
    expect(upcomingSubscriptionCharges([{ amount: 25, frequency: 'CUSTOM', nextDueDate: '2026-11-15' }], TODAY))
      .toEqual({ total: 25, count: 1 });
    expect(upcomingSubscriptionCharges([{ amount: 10, frequency: 'CUSTOM', intervalDays: 10, nextDueDate: '2026-11-11' }], TODAY))
      .toEqual({ total: 20, count: 2 });
  });
});

describe('forecastMonth', () => {
  it('adds upcoming subscriptions without extrapolating the ones already paid', () => {
    const monthExpenses = [
      { amount: 900, description: 'Groceries' },
      { amount: 500, description: 'Netflix (Auto)' },
    ];
    const r = forecastMonth(
      monthExpenses,
      1400,
      [{ amount: 300, frequency: 'MONTHLY', nextDueDate: '2026-11-20' }],
      TODAY
    );
    expect(r.everydayPace).toBe(90);
    expect(r.forecast).toBe(1400 + 90 * 20 + 300);
    expect(r.upcomingSubscriptions).toBe(300);
  });

  it('with no subscriptions it is spent so far plus the daily pace and handles defaults', () => {
    const r = forecastMonth([{ amount: 1000, description: 'Rent' }], 1000, [], TODAY);
    expect(r.forecast).toBe(1000 + 100 * 20);
    expect(forecastMonth([], 0, []).upcomingCount).toBe(0);
  });
});

describe('isSubscriptionExpense', () => {
  it('recognises flagged and auto-created expenses and handles missing descriptions', () => {
    expect(isSubscriptionExpense({ description: 'Gym (Auto)' })).toBe(true);
    expect(isSubscriptionExpense({ description: 'Gym', recurring: true })).toBe(true);
    expect(isSubscriptionExpense({ description: 'Gym', isRecurring: true })).toBe(true);
    expect(isSubscriptionExpense({ description: 'Coffee' })).toBe(false);
    expect(isSubscriptionExpense({})).toBe(false);
  });
});
