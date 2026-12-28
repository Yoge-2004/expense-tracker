/**
 * @file insightEngine.test.ts
 * @description Unit tests for weekday-weighted projections, temporal patterns,
 * goal feasibility forecasts, and combined insight generation/ranking.
 */

import {
  generateInsights,
  goalFeasibility,
  projection,
  temporalPattern,
} from '../utils/insights/insightEngine';
import type { ExpenseLike, GoalLike, IncomeLike } from '../utils/insights/insightEngine';

const NOW = new Date(2026, 4, 15); // May 15, 2026 (31 days in May)

describe('projection', () => {
  it('returns low-confidence linear fallback when no completed history exists', () => {
    const expenses: ExpenseLike[] = [{ amount: 150, expenseDate: '2026-05-10' }];
    const res = projection(expenses, NOW);
    expect(res.confidence).toBe('low');
    expect(res.projected).toBeCloseTo((150 / 15) * 31, 4);
  });

  it('returns fallback when historical months contain only zero amounts', () => {
    const expenses: ExpenseLike[] = [
      { amount: 0, expenseDate: '2026-04-10' },
      { amount: 100, expenseDate: '2026-05-05' },
    ];
    const res = projection(expenses, NOW);
    expect(res.confidence).toBe('low');
  });

  it('uses weekday weights with moderate confidence for 1-2 months and high for 3+ months', () => {
    const twoMonths: ExpenseLike[] = [
      { amount: 100, expenseDate: '2026-04-04' }, // Saturday
      { amount: 50, expenseDate: '2026-04-06' },  // Monday
      { amount: 120, expenseDate: '2026-03-07' },
      { amount: 90, expenseDate: 'bad-date' },
      { amount: 80, expenseDate: '2026-05-02' },
    ];
    const mod = projection(twoMonths, NOW);
    expect(mod.confidence).toBe('moderate');
    expect(mod.projected).toBeGreaterThan(0);

    const threeMonths: ExpenseLike[] = [
      ...twoMonths,
      { amount: 90, expenseDate: '2026-02-07' },
    ];
    const high = projection(threeMonths, NOW);
    expect(high.confidence).toBe('high');
    expect(high.projected).toBeGreaterThan(0);
  });
});

describe('temporalPattern', () => {
  it('returns null for fewer than 20 dated positive transactions', () => {
    const few: ExpenseLike[] = [
      { amount: 0, expenseDate: '2026-04-01' },
      { amount: 100, expenseDate: 'invalid' },
      ...Array.from({ length: 10 }, (_, i) => ({
        amount: 100,
        expenseDate: `2026-04-${String(i + 1).padStart(2, '0')}`,
      })),
    ];
    expect(temporalPattern(few)).toBeNull();
  });

  it('detects weekend concentration when weekend share is at least 40%', () => {
    const weekendHeavy: ExpenseLike[] = [
      ...Array.from({ length: 10 }, () => ({ amount: 100, expenseDate: '2026-04-04' })), // Sat
      ...Array.from({ length: 10 }, () => ({ amount: 50, expenseDate: '2026-04-06' })),  // Mon
    ];
    const res = temporalPattern(weekendHeavy);
    expect(res).not.toBeNull();
    expect(res?.confidence).toBe('moderate');
    expect(res?.summary).toContain('Weekends account for');
  });

  it('detects weekday peak concentration and assigns high confidence at 60+ items', () => {
    const weekdayHeavy: ExpenseLike[] = [
      ...Array.from({ length: 30 }, () => ({ amount: 100, expenseDate: '2026-04-08' })), // Wed
      ...Array.from({ length: 6 }, () => ({ amount: 20, expenseDate: '2026-04-06' })),   // Mon
      ...Array.from({ length: 6 }, () => ({ amount: 20, expenseDate: '2026-04-07' })),   // Tue
      ...Array.from({ length: 6 }, () => ({ amount: 20, expenseDate: '2026-04-09' })),   // Thu
      ...Array.from({ length: 6 }, () => ({ amount: 20, expenseDate: '2026-04-10' })),   // Fri
      ...Array.from({ length: 6 }, () => ({ amount: 20, expenseDate: '2026-04-11' })),   // Sat
    ];
    const res = temporalPattern(weekdayHeavy);
    expect(res).not.toBeNull();
    expect(res?.confidence).toBe('high');
    expect(res?.summary).toContain('Wednesday');
  });

  it('returns null when spending is evenly spread across the week', () => {
    const spread: ExpenseLike[] = Array.from({ length: 21 }, (_, i) => ({
      amount: 10,
      expenseDate: `2026-04-${String((i % 7) + 1).padStart(2, '0')}`,
    }));
    expect(temporalPattern(spread)).toBeNull();
  });
});

describe('goalFeasibility', () => {
  it('returns empty when goals are missing or fewer than 2 matched months exist', () => {
    expect(goalFeasibility([], [], [], NOW)).toEqual([]);
    const goals: GoalLike[] = [{ name: 'Trip', targetAmount: 1000, currentAmount: 0 }];
    expect(
      goalFeasibility(
        goals,
        [{ amount: 200, expenseDate: '2026-04-10' }],
        [{ amount: 500, incomeDate: '2026-04-01', category: 'Salary' }],
        NOW
      )
    ).toEqual([]);
  });

  it('emits caution insight when recent average surplus is non-positive (moderate and high confidence)', () => {
    const goals: GoalLike[] = [
      { name: 'Emergency', targetAmount: 1000, currentAmount: 200 },
      { name: 'Done', targetAmount: 500, currentAmount: 500 },
      { name: 'Zero', targetAmount: 0, currentAmount: 0 },
    ];
    const exp: ExpenseLike[] = [
      { amount: 1000, expenseDate: '2026-03-10' },
      { amount: 1200, expenseDate: '2026-04-10' },
    ];
    const inc: IncomeLike[] = [
      { amount: 900, incomeDate: '2026-03-01', category: 'Salary' },
      { amount: 1000, incomeDate: '2026-04-01', category: 'Salary' },
    ];
    const res = goalFeasibility(goals, exp, inc, NOW);
    expect(res).toHaveLength(1);
    expect(res[0].kind).toBe('caution');
    expect(res[0].monthsToGoal).toBeNull();
    expect(res[0].confidence).toBe('moderate');

    const resHigh = goalFeasibility(
      goals,
      [...exp, { amount: 1000, expenseDate: '2026-02-10' }],
      [...inc, { amount: 800, incomeDate: '2026-02-01', category: 'Salary' }],
      NOW
    );
    expect(resHigh[0].confidence).toBe('high');
  });

  it('computes positive and informational goal timelines and honors limit', () => {
    const goals: GoalLike[] = [
      { name: 'Phone', targetAmount: 1000, currentAmount: 0 },
      { name: 'House', targetAmount: 20000, currentAmount: 0 },
      { name: 'Laptop', targetAmount: 2000, currentAmount: 0 },
    ];
    const exp: ExpenseLike[] = [
      { amount: 1000, expenseDate: '2026-02-10' },
      { amount: 1000, expenseDate: '2026-03-10' },
      { amount: 1000, expenseDate: '2026-04-10' },
    ];
    const inc: IncomeLike[] = [
      { amount: 2000, incomeDate: '2026-02-01', category: 'Salary' },
      { amount: 2000, incomeDate: '2026-03-01', category: 'Salary' },
      { amount: 2000, incomeDate: '2026-04-01', category: 'Salary' },
    ];
    const res = goalFeasibility(goals, exp, inc, NOW, 3);
    expect(res).toHaveLength(3);
    expect(res[0].goal).toBe('Phone');
    expect(res[0].kind).toBe('positive');
    expect(res[0].confidence).toBe('high');
    expect(res[0].summary).toContain('1 month away');
    expect(res[1].summary).toContain('2 months away');
    expect(res[2].goal).toBe('House');
    expect(res[2].kind).toBe('informational');

    const resMod = goalFeasibility(goals, exp.slice(1), inc.slice(1), NOW, 2);
    expect(resMod[0].confidence).toBe('moderate');
  });
});

describe('generateInsights', () => {
  it('composes insights and sorts caution before positive before informational', () => {
    const res = generateInsights(
      {
        expenses: [
          { amount: 500, expenseDate: '2026-03-10', categoryName: 'Food' },
          { amount: 1500, expenseDate: '2026-04-10', categoryName: 'Food' },
          { amount: 1200, expenseDate: '2026-05-05', categoryName: 'Food' },
        ],
        incomes: [
          { amount: 2000, incomeDate: '2026-03-01', category: 'Salary' },
          { amount: 2000, incomeDate: '2026-04-01', category: 'Salary' },
        ],
        goals: [
          { name: 'Reserve', targetAmount: 5000, currentAmount: 0 },
          { name: 'Tablet', targetAmount: 1000, currentAmount: 0 },
        ],
      },
      NOW
    );
    expect(res.length).toBeGreaterThanOrEqual(3);
    expect(res.some((i) => i.id === 'projection')).toBe(true);
    const kindRank = { caution: 0, positive: 1, informational: 2 };
    for (let i = 1; i < res.length; i++) {
      expect(kindRank[res[i].kind]).toBeGreaterThanOrEqual(kindRank[res[i - 1].kind]);
    }
  });

  it('includes temporal patterns, breaks same-kind ties, and supports default now arguments', () => {
    const expenses: ExpenseLike[] = [
      ...Array.from({ length: 12 }, () => ({ amount: 100, expenseDate: '2026-04-04' })),
      ...Array.from({ length: 10 }, () => ({ amount: 40, expenseDate: '2026-04-06' })),
    ];
    const res = generateInsights({ expenses }, NOW);
    expect(res.some((i) => i.id === 'temporal-pattern')).toBe(true);
    expect(projection([]).id).toBe('projection');
    expect(goalFeasibility([], [], [])).toEqual([]);
    expect(generateInsights({})).toHaveLength(1);
  });
});
