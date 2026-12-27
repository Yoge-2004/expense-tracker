/**
 * @file computeBudgetAndCadenceMetrics.ts
 * @description Pure weekend/weekday surge, budget governance score, and category depletion early-warning
 * calculators extracted from computeInsightMetrics.ts (SRP).
 */
import { parseLocalDate } from '../../../utils/date';
import type { BudgetStatus, BurnoutCandidate, ExpenseItem } from './types';

/** Computes weekend vs. weekday average daily spend and surge multiplier for the current month. */
export function computeWeekendSurgeMetrics(
  currentMonthExpenses: ExpenseItem[],
  currentDay: number,
  now: Date
) {
  let weekendSpent = 0;
  let weekdaySpent = 0;
  currentMonthExpenses.forEach((e) => {
    if (!e.expenseDate) return;
    const localDt = parseLocalDate(e.expenseDate);
    const day = localDt
      ? localDt.getDay()
      : (() => {
          const parsed = new Date(e.expenseDate);
          return Number.isNaN(parsed.getTime()) ? -1 : parsed.getDay();
        })();
    const amt = Math.max(0, Number(e.amount || 0));
    if (day === 0 || day === 6) {
      weekendSpent += amt;
    } else if (day >= 1 && day <= 5) {
      weekdaySpent += amt;
    }
  });

  let weekendDaysCount = 0;
  let weekdayDaysCount = 0;
  for (let d = 1; d <= currentDay; d++) {
    const dow = new Date(now.getFullYear(), now.getMonth(), d).getDay();
    if (dow === 0 || dow === 6) weekendDaysCount++;
    else weekdayDaysCount++;
  }

  const avgWeekendTx = weekendDaysCount > 0 ? weekendSpent / weekendDaysCount : 0;
  const avgWeekdayTx = weekdayDaysCount > 0 ? weekdaySpent / weekdayDaysCount : 0;
  const weekendMultiplier =
    avgWeekdayTx > 0 ? (avgWeekendTx / avgWeekdayTx).toFixed(1) : '1.0';

  return {
    weekendSpent,
    weekdaySpent,
    avgWeekendTx,
    avgWeekdayTx,
    weekendMultiplier,
  };
}

/** Computes budget governance score (0-100%) and earliest category budget burnout candidate. */
export function computeBudgetHealthMetrics(
  currentMonthExpenses: ExpenseItem[],
  safeBudgets: BudgetStatus[],
  currentDay: number
) {
  let governanceScore = 100;
  let breachedBudgetsCount = 0;
  let warningBudgetsCount = 0;

  if (safeBudgets.length > 0) {
    safeBudgets.forEach((b) => {
      const limit = Math.max(1, Number(b.limit || 0));
      const spent = Math.max(0, Number(b.spent || 0));
      const pct = (spent / limit) * 100;
      if (pct >= 100) {
        breachedBudgetsCount++;
        governanceScore -= 25;
      } else if (pct >= 80) {
        warningBudgetsCount++;
        governanceScore -= 10;
      }
    });
    governanceScore = Math.max(0, Math.min(100, governanceScore));
  } else {
    governanceScore = 85;
  }

  let earliestBurnout: BurnoutCandidate | null = null;
  const monthCatSpentById = new Map<number, number>();
  const monthCatSpentByName = new Map<string, number>();

  for (let i = 0; i < currentMonthExpenses.length; i++) {
    const e = currentMonthExpenses[i];
    const amt = Math.max(0, Number(e.amount || 0));
    if (e.categoryId) {
      monthCatSpentById.set(e.categoryId, (monthCatSpentById.get(e.categoryId) || 0) + amt);
    }
    if (e.categoryName) {
      const lower = e.categoryName.toLowerCase();
      monthCatSpentByName.set(lower, (monthCatSpentByName.get(lower) || 0) + amt);
    }
  }

  safeBudgets.forEach((b) => {
    const limit = Math.max(1, Number(b.limit || 0));
    const spent = Math.max(0, Number(b.spent || 0));
    const remaining = limit - spent;
    const catSpent =
      (b.categoryId ? monthCatSpentById.get(b.categoryId) : undefined) ??
      (b.categoryName ? monthCatSpentByName.get(b.categoryName.toLowerCase()) : undefined) ??
      0;
    const dailyRate = catSpent / currentDay;

    if (remaining > 0 && dailyRate > 0) {
      const daysToExhaust = Math.round(remaining / dailyRate);
      if (!earliestBurnout || daysToExhaust < earliestBurnout.daysRemainingUntilDepletion) {
        earliestBurnout = {
          categoryName: b.categoryName,
          spent,
          limit,
          daysRemainingUntilDepletion: daysToExhaust,
          dailyCategoryRate: dailyRate,
        };
      }
    }
  });

  return {
    governanceScore,
    breachedBudgetsCount,
    warningBudgetsCount,
    burnout: earliestBurnout as BurnoutCandidate | null,
  };
}
