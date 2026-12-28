/**
 * @file subscriptionPlan.test.ts
 * @description Unit tests for recurring subscription charge projections across all frequencies
 * and month-end everyday spending forecasts.
 */

import {
  forecastMonth,
  isSubscriptionExpense,
  upcomingSubscriptionCharges,
} from '../utils/reminders/subscriptionPlan';

describe('upcomingSubscriptionCharges', () => {
  it('counts remaining charges across daily, bi-weekly, quarterly, semi-annual, yearly, and custom frequencies', () => {
    const today = new Date(2026, 11, 20);
    const res = upcomingSubscriptionCharges(
      [
        { amount: 10, nextDueDate: '2026-12-29', frequency: 'DAILY' },
        { amount: 100, nextDueDate: '2026-12-21', frequency: 'BI_WEEKLY' },
        { amount: 200, nextDueDate: '2026-12-22', frequency: 'QUARTERLY' },
        { amount: 300, nextDueDate: '2026-12-23', frequency: 'SEMI_ANNUALLY' },
        { amount: 400, nextDueDate: '2026-12-24', frequency: 'YEARLY' },
        { amount: 50, nextDueDate: '2026-12-25', frequency: 'CUSTOM', intervalDays: 5 },
      ],
      today
    );
    expect(res.count).toBe(10);
    expect(res.total).toBe(1130);
  });
});

describe('isSubscriptionExpense & forecastMonth', () => {
  it('detects auto/recurring expenses and excludes them from everyday pace', () => {
    expect(isSubscriptionExpense({ description: 'Netflix (Auto)' })).toBe(true);
    expect(isSubscriptionExpense({ recurring: true })).toBe(true);
    expect(isSubscriptionExpense({ description: 'Coffee' })).toBe(false);

    const today = new Date(2026, 11, 10);
    const forecast = forecastMonth(
      [
        { amount: 500, description: 'Netflix (Auto)' },
        { amount: 1000, description: 'Groceries' },
      ],
      1500,
      [{ amount: 200, nextDueDate: '2026-12-25', frequency: 'MONTHLY' }],
      today
    );
    expect(forecast.everydayPace).toBe(100);
    expect(forecast.upcomingSubscriptions).toBe(200);
    expect(forecast.forecast).toBe(1500 + 100 * 21 + 200);
  });
});
