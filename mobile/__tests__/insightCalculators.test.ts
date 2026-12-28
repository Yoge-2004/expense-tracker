/**
 * @file insightCalculators.test.ts
 * @description Unit tests for I1-I4 statistical insight detectors: month-over-month,
 * category trends, category anomalies, and recurring charge detection.
 */

import {
  anomalies,
  categoryTrends,
  detectRecurring,
  monthOverMonth,
} from '../utils/insights/insightCalculators';
import type { ExpenseLike } from '../utils/insights/insightEngineCore';

const NOW = new Date(2026, 4, 15); // May 15, 2026

describe('monthOverMonth', () => {
  it('returns null with fewer than 2 completed months or zero baseline', () => {
    expect(monthOverMonth([{ amount: 100, expenseDate: '2026-04-10' }], NOW)).toBeNull();
    expect(
      monthOverMonth(
        [
          { amount: 0, expenseDate: '2026-03-10' },
          { amount: 0, expenseDate: '2026-04-10' },
        ],
        NOW
      )
    ).toBeNull();
  });

  it('reports caution when above baseline and positive when below or in line', () => {
    const above = monthOverMonth(
      [
        { amount: 1000, expenseDate: '2026-03-10' },
        { amount: 1000, expenseDate: '2026-04-10' },
        { amount: 900, expenseDate: '2026-05-05' },
      ],
      NOW
    );
    expect(above?.kind).toBe('caution');
    expect(above?.confidence).toBe('moderate');
    expect(above?.summary).toContain('above');

    const below = monthOverMonth(
      [
        { amount: 1000, expenseDate: '2026-03-10' },
        { amount: 1000, expenseDate: '2026-04-10' },
      ],
      NOW
    );
    expect(below?.kind).toBe('positive');
    expect(below?.summary).toContain('below');

    const inline = monthOverMonth(
      [
        { amount: 1000, expenseDate: '2026-02-10' },
        { amount: 1000, expenseDate: '2026-03-10' },
        { amount: 1000, expenseDate: '2026-04-10' },
        { amount: 485, expenseDate: '2026-05-05' },
      ],
      NOW
    );
    expect(inline?.kind).toBe('positive');
    expect(inline?.confidence).toBe('high');
    expect(inline?.summary).toContain('tracking in line');
  });
});

describe('categoryTrends', () => {
  it('skips categories with fewer than 3 completed months, zero average, or flat slope', () => {
    const flat: ExpenseLike[] = [
      { amount: 100, expenseDate: '2026-02-10', categoryName: 'Flat' },
      { amount: 100, expenseDate: '2026-03-10', categoryName: 'Flat' },
      { amount: 100, expenseDate: '2026-04-10', categoryName: 'Flat' },
      { amount: 0, expenseDate: '2026-02-10', categoryName: 'Zero' },
      { amount: 0, expenseDate: '2026-03-10', categoryName: 'Zero' },
      { amount: 0, expenseDate: '2026-04-10', categoryName: 'Zero' },
      { amount: 50, expenseDate: '2026-04-10', categoryName: 'Short' },
    ];
    expect(categoryTrends(flat, NOW)).toEqual([]);
  });

  it('detects rising, falling, and uncategorized trends with moderate/high confidence', () => {
    const data: ExpenseLike[] = [
      { amount: 100, expenseDate: '2025-12-10', categoryName: 'Food' },
      { amount: 150, expenseDate: '2026-01-10', categoryName: 'Food' },
      { amount: 200, expenseDate: '2026-02-10', categoryName: 'Food' },
      { amount: 250, expenseDate: '2026-03-10', categoryName: 'Food' },
      { amount: 300, expenseDate: '2026-04-10', categoryName: 'Food' },
      { amount: 300, expenseDate: '2026-02-10', categoryName: 'Travel' },
      { amount: 200, expenseDate: '2026-03-10', categoryName: 'Travel' },
      { amount: 100, expenseDate: '2026-04-10', categoryName: 'Travel' },
      { amount: 100, expenseDate: '2026-02-10' },
      { amount: 200, expenseDate: '2026-03-10' },
      { amount: 300, expenseDate: '2026-04-10' },
    ];
    const res = categoryTrends(data, NOW);
    expect(res).toHaveLength(3);
    expect(res.find((i) => i.category === 'Travel')?.confidence).toBe('moderate');
    expect(res.find((i) => i.category === 'Food')?.confidence).toBe('high');
    expect(res.find((i) => i.category === 'Uncategorized')).toBeDefined();
  });
});

describe('anomalies', () => {
  it('flags recent charges >= 2 standard deviations above mean and ignores old/uncategorized low charges', () => {
    const base: ExpenseLike[] = [
      { amount: 100, expenseDate: '2026-03-01', categoryName: 'Dining' },
      { amount: 110, expenseDate: '2026-03-05', categoryName: 'Dining' },
      { amount: 95, expenseDate: '2026-03-10', categoryName: 'Dining' },
      { amount: 105, expenseDate: '2026-03-15', categoryName: 'Dining' },
      { amount: 100, expenseDate: '2026-03-20', categoryName: 'Dining' },
      { amount: 100, expenseDate: '2026-03-25', categoryName: 'Dining' },
      { amount: 800, expenseDate: '2026-05-10', categoryName: 'Dining' },
      { amount: 800, expenseDate: '2026-05-25', categoryName: 'Dining' },
    ];
    expect(anomalies(base, NOW)).toHaveLength(1);
    expect(anomalies(base, NOW)[0].confidence).toBe('moderate');

    const twelve: ExpenseLike[] = [
      ...base,
      { amount: 100, expenseDate: '2026-02-01', categoryName: 'Dining' },
      { amount: 102, expenseDate: '2026-02-05', categoryName: 'Dining' },
      { amount: 98, expenseDate: '2026-02-10', categoryName: 'Dining' },
      { amount: 101, expenseDate: '2026-02-15', categoryName: 'Dining' },
      { amount: 99, expenseDate: '2026-02-20', categoryName: 'Dining' },
      { amount: 50, expenseDate: '2026-05-01' },
    ];
    expect(anomalies(twelve, NOW)[0].confidence).toBe('high');
  });

  it('ignores categories with fewer than 6 samples or low dispersion', () => {
    const uniform: ExpenseLike[] = Array.from({ length: 6 }, (_, i) => ({
      amount: 100,
      expenseDate: `2026-05-0${i + 1}`,
      categoryName: 'Rent',
    }));
    expect(anomalies(uniform, NOW)).toEqual([]);
  });
});

describe('detectRecurring', () => {
  it('detects weekly, fortnightly, monthly, and quarterly unflagged recurring charges', () => {
    const data: ExpenseLike[] = [
      { amount: 499, expenseDate: '2026-02-01', description: 'Netflix #1' },
      { amount: 499, expenseDate: '2026-03-01', description: 'Netflix #2' },
      { amount: 499, expenseDate: '2026-04-01', description: 'Netflix #3' },
      { amount: 100, expenseDate: '2026-04-01', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-08', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-15', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-22', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-29', description: 'Coffee Pass' },
      { amount: 300, expenseDate: '2026-03-01', description: 'Laundry Run' },
      { amount: 300, expenseDate: '2026-03-15', description: 'Laundry Run' },
      { amount: 300, expenseDate: '2026-03-29', description: 'Laundry Run' },
      { amount: 1200, expenseDate: '2025-10-01', description: 'Domain Fee' },
      { amount: 1200, expenseDate: '2026-01-01', description: 'Domain Fee' },
      { amount: 1200, expenseDate: '2026-04-01', description: 'Domain Fee' },
    ];
    const res = detectRecurring(data, NOW, 5);
    expect(res.map((r) => r.cadence).sort()).toEqual(['fortnightly', 'monthly', 'quarterly', 'weekly']);
  });

  it('ignores recurring-flagged, short, too-frequent, too-rare, volatile, zero, and invalid-date groups', () => {
    const data: ExpenseLike[] = [
      { amount: 50, expenseDate: '2026-01-01', description: 'ab' },
      { amount: 50, expenseDate: '2026-01-08', description: 'ab' },
      { amount: 50, expenseDate: '2026-01-15', description: 'ab' },
      { amount: 50, expenseDate: '2026-01-01' },
      { amount: 50, expenseDate: '2026-01-08', description: 'Only Twice' },
      { amount: 50, expenseDate: '2026-01-15', description: 'Only Twice' },
      { amount: 200, expenseDate: '2026-01-01', description: 'Gym Plan', isRecurring: true },
      { amount: 200, expenseDate: '2026-02-01', description: 'Gym Plan' },
      { amount: 200, expenseDate: '2026-03-01', description: 'Gym Plan' },
      { amount: 200, expenseDate: '2026-01-01', description: 'Water Plan', recurring: true },
      { amount: 200, expenseDate: '2026-02-01', description: 'Water Plan' },
      { amount: 200, expenseDate: '2026-03-01', description: 'Water Plan' },
      { amount: 20, expenseDate: '2026-01-01', description: 'Daily Bus' },
      { amount: 20, expenseDate: '2026-01-03', description: 'Daily Bus' },
      { amount: 20, expenseDate: '2026-01-05', description: 'Daily Bus' },
      { amount: 500, expenseDate: '2025-01-01', description: 'Annual Tax' },
      { amount: 500, expenseDate: '2025-05-01', description: 'Annual Tax' },
      { amount: 500, expenseDate: '2025-09-01', description: 'Annual Tax' },
      { amount: 50, expenseDate: '2026-01-01', description: 'Random Shop' },
      { amount: 50, expenseDate: '2026-01-05', description: 'Random Shop' },
      { amount: 50, expenseDate: '2026-04-20', description: 'Random Shop' },
      { amount: 100, expenseDate: '2026-02-01', description: 'Volatile Bill' },
      { amount: 250, expenseDate: '2026-03-01', description: 'Volatile Bill' },
      { amount: 90, expenseDate: '2026-04-01', description: 'Volatile Bill' },
      { amount: 0, expenseDate: '2026-02-01', description: 'Zero Charge' },
      { amount: 0, expenseDate: '2026-03-01', description: 'Zero Charge' },
      { amount: 0, expenseDate: '2026-04-01', description: 'Zero Charge' },
      { amount: 100, expenseDate: 'bad-date', description: 'Broken Dates' },
      { amount: 100, expenseDate: '2026-03-01', description: 'Broken Dates' },
      { amount: 100, expenseDate: '2026-04-01', description: 'Broken Dates' },
    ];
    expect(detectRecurring(data, NOW)).toEqual([]);
  });
});
