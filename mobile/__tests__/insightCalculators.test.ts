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
  it('skips categories with fewer than 3 completed months or flat slope', () => {
    const flat: ExpenseLike[] = [
      { amount: 100, expenseDate: '2026-02-10', categoryName: 'Flat' },
      { amount: 100, expenseDate: '2026-03-10', categoryName: 'Flat' },
      { amount: 100, expenseDate: '2026-04-10', categoryName: 'Flat' },
      { amount: 50, expenseDate: '2026-04-10', categoryName: 'Short' },
    ];
    expect(categoryTrends(flat, NOW)).toEqual([]);
  });

  it('detects rising and falling trends with moderate/high confidence', () => {
    const data: ExpenseLike[] = [
      { amount: 100, expenseDate: '2025-12-10', categoryName: 'Food' },
      { amount: 150, expenseDate: '2026-01-10', categoryName: 'Food' },
      { amount: 200, expenseDate: '2026-02-10', categoryName: 'Food' },
      { amount: 250, expenseDate: '2026-03-10', categoryName: 'Food' },
      { amount: 300, expenseDate: '2026-04-10', categoryName: 'Food' },
      { amount: 300, expenseDate: '2026-02-10', categoryName: 'Travel' },
      { amount: 200, expenseDate: '2026-03-10', categoryName: 'Travel' },
      { amount: 100, expenseDate: '2026-04-10', categoryName: 'Travel' },
    ];
    const res = categoryTrends(data, NOW);
    expect(res).toHaveLength(2);
    const travel = res.find((i) => i.category === 'Travel');
    const food = res.find((i) => i.category === 'Food');
    expect(travel?.kind).toBe('positive');
    expect(travel?.confidence).toBe('moderate');
    expect(food?.kind).toBe('caution');
    expect(food?.confidence).toBe('high');
  });
});

describe('anomalies', () => {
  it('flags recent charges >= 2 standard deviations above category mean', () => {
    const data: ExpenseLike[] = [
      { amount: 100, expenseDate: '2026-03-01', categoryName: 'Dining' },
      { amount: 110, expenseDate: '2026-03-05', categoryName: 'Dining' },
      { amount: 95, expenseDate: '2026-03-10', categoryName: 'Dining' },
      { amount: 105, expenseDate: '2026-03-15', categoryName: 'Dining' },
      { amount: 100, expenseDate: '2026-03-20', categoryName: 'Dining' },
      { amount: 100, expenseDate: '2026-03-25', categoryName: 'Dining' },
      { amount: 800, expenseDate: '2026-05-10', categoryName: 'Dining' },
    ];
    const res = anomalies(data, NOW);
    expect(res).toHaveLength(1);
    expect(res[0].kind).toBe('caution');
    expect(res[0].amount).toBe(800);
    expect(res[0].confidence).toBe('moderate');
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
  it('detects monthly and weekly unflagged recurring charges', () => {
    const data: ExpenseLike[] = [
      { amount: 499, expenseDate: '2026-02-01', description: 'Netflix #1' },
      { amount: 499, expenseDate: '2026-03-01', description: 'Netflix #2' },
      { amount: 499, expenseDate: '2026-04-01', description: 'Netflix #3' },
      { amount: 100, expenseDate: '2026-04-01', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-08', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-15', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-22', description: 'Coffee Pass' },
      { amount: 100, expenseDate: '2026-04-29', description: 'Coffee Pass' },
    ];
    const res = detectRecurring(data, NOW);
    expect(res).toHaveLength(2);
    const netflix = res.find((i) => i.cadence === 'monthly');
    const coffee = res.find((i) => i.cadence === 'weekly');
    expect(netflix?.confidence).toBe('moderate');
    expect(coffee?.confidence).toBe('high');
  });

  it('ignores already-recurring items, short descriptions, and irregular gaps', () => {
    const data: ExpenseLike[] = [
      { amount: 50, expenseDate: '2026-01-01', description: 'ab' },
      { amount: 50, expenseDate: '2026-01-08', description: 'ab' },
      { amount: 50, expenseDate: '2026-01-15', description: 'ab' },
      { amount: 200, expenseDate: '2026-01-01', description: 'Gym Plan', isRecurring: true },
      { amount: 200, expenseDate: '2026-02-01', description: 'Gym Plan' },
      { amount: 200, expenseDate: '2026-03-01', description: 'Gym Plan' },
      { amount: 50, expenseDate: '2026-01-01', description: 'Random Shop' },
      { amount: 50, expenseDate: '2026-01-05', description: 'Random Shop' },
      { amount: 50, expenseDate: '2026-04-20', description: 'Random Shop' },
    ];
    expect(detectRecurring(data, NOW)).toEqual([]);
  });
});
