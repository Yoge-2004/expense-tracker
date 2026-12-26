/**
 * @file computeInsightMetrics.ts
 * @description Pure financial analytics computation for InsightCards (SRP / unit-testable without React).
 */
import { effectiveMonth, earnedTotal, netSpent, monthKey, kindOf } from '../../utils/moneyFlow';
import { parseLocalDate } from '../../utils/date';
import { BudgetStatus, BurnoutCandidate, ExpenseItem, IncomeItem, SavingsGoalItem } from './types';

const ESSENTIAL_CATEGORIES = [
  'groceries',
  'grocery',
  'supermarket',
  'utilities',
  'utility',
  'electricity',
  'water',
  'health',
  'medical',
  'doctor',
  'pharmacy',
  'transport',
  'transportation',
  'fuel',
  'petrol',
  'bills',
  'rent',
  'housing',
  'education',
  'school',
  'tuition',
];

export interface InsightMetricsInput {
  safeExpenses: ExpenseItem[];
  safeBudgets: BudgetStatus[];
  safeIncomes: IncomeItem[];
  safeGoals: SavingsGoalItem[];
  currentDay: number;
  daysInMonth: number;
  thisMonthKey: string;
  now: Date;
}

export function computeInsightMetrics(input: InsightMetricsInput) {
  const { safeExpenses, safeBudgets, safeIncomes, safeGoals, currentDay, daysInMonth, thisMonthKey, now } = input;
  // Current month spend
  const currentMonthExpenses = safeExpenses.filter((e) => {
    if (!e.expenseDate) return false;
    return monthKey(e.expenseDate) === thisMonthKey;
  });

  const currentMonthIncomes = safeIncomes.filter((i) => {
    return effectiveMonth(i) === thisMonthKey;
  });

  const currentMonthSpent = netSpent(currentMonthExpenses, currentMonthIncomes);
  const dailyBurn = currentMonthSpent / currentDay;
  const projectedSpent = dailyBurn * daysInMonth;

  // Discretionary vs Essentials
  let essentialSpent = 0;
  let discretionarySpent = 0;
  currentMonthExpenses.forEach((e) => {
    const amt = Math.max(0, Number(e.amount || 0));
    const cat = (e.categoryName || '').toLowerCase();
    if (ESSENTIAL_CATEGORIES.some((k) => cat.includes(k))) {
      essentialSpent += amt;
    } else {
      discretionarySpent += amt;
    }
  });

  const discretionaryPct =
    currentMonthSpent > 0 ? Math.round((discretionarySpent / currentMonthSpent) * 100) : 0;
  const potentialSavings = discretionarySpent * 0.15;

  // Weekend vs Weekday Surge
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

  // Budget Governance Score (0 - 100%)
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

  // Category Depletion Early Warning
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
    const catSpent = (b.categoryId ? monthCatSpentById.get(b.categoryId) : undefined)
      ?? (b.categoryName ? monthCatSpentByName.get(b.categoryName.toLowerCase()) : undefined)
      ?? 0;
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

  // Transaction Cadence & Ticket Size
  const txCount = currentMonthExpenses.length;
  const avgTicketSize = txCount > 0 ? currentMonthSpent / txCount : 0;
  const txPerDay = (txCount / currentDay).toFixed(1);

  // Peak Expense Outlier
  let peakExpense: ExpenseItem | null = null;
  currentMonthExpenses.forEach((e) => {
    const amt = Number(e.amount || 0);
    if (!peakExpense || amt > Number(peakExpense.amount || 0)) {
      peakExpense = e;
    }
  });

  // Subscriptions Overhead
  const recurringTotal = currentMonthExpenses
    .filter((e) => e.isRecurring || e.recurring || e.frequency)
    .reduce((s, e) => s + Math.max(0, Number(e.amount || 0)), 0);
  const recurringRatio =
    currentMonthSpent > 0 ? Math.round((recurringTotal / currentMonthSpent) * 100) : 0;

  // Cross-Domain Cash Flow & Savings Rate
  const totalMonthlyInflow = earnedTotal(currentMonthIncomes);
  const activeInflow = totalMonthlyInflow;
  const netCashFlow = activeInflow - currentMonthSpent;
  const savingsRate = activeInflow > 0 ? Math.round((netCashFlow / activeInflow) * 100) : 0;

  // Savings Goals Funding Velocity
  const totalGoalsTarget = safeGoals.reduce((s, g) => s + Math.max(0, Number(g.targetAmount || 0)), 0);
  const totalGoalsCurrent = safeGoals.reduce((s, g) => s + Math.max(0, Number(g.currentAmount || 0)), 0);
  const totalGoalsRemaining = Math.max(0, totalGoalsTarget - totalGoalsCurrent);
  const goalsFundingPct = totalGoalsTarget > 0 ? Math.round((totalGoalsCurrent / totalGoalsTarget) * 100) : 0;
  const monthsToFundGoals = (netCashFlow > 0 && totalGoalsRemaining > 0)
    ? Math.max(1, Math.ceil(totalGoalsRemaining / netCashFlow))
    : null;

  // Recurring Commitment Drag (Autonomy Index)
  interface GoalRecurringCandidate {
    isRecurring?: boolean;
    recurringAmount?: number | string | null;
  }
  const recurringChitTotal = (safeGoals as GoalRecurringCandidate[])
    .filter((g) => g.isRecurring || (g.recurringAmount != null && Number(g.recurringAmount) > 0))
    .reduce((s: number, g) => s + Math.max(0, Number(g.recurringAmount || 0)), 0);
  const totalCommittedOverhead = recurringTotal + recurringChitTotal;
  const commitmentAutonomyRatio = activeInflow > 0 ? Math.round((totalCommittedOverhead / activeInflow) * 100) : 0;

  // Income Stream Composition & Salary Coverage
  const salaryInflow = currentMonthIncomes
    .filter((i) => kindOf(i) === 'SALARY' || /salary/i.test(i.source || ''))
    .reduce((s, i) => s + Math.max(0, Number(i.amount || 0)), 0);
  const otherInflow = Math.max(0, activeInflow - salaryInflow);
  const salarySharePct = activeInflow > 0 ? Math.round((salaryInflow / activeInflow) * 100) : 0;
  const salaryCoverageRatio = currentMonthSpent > 0
    ? Math.round((salaryInflow / currentMonthSpent) * 100)
    : (salaryInflow > 0 ? 100 : 0);

  // Emergency Savings Runway
  const allTimeSpent = safeExpenses.reduce((s, e) => s + Math.max(0, Number(e.amount || 0)), 0);
  const monthlyBurnBaseline = currentMonthSpent > 0 ? currentMonthSpent : allTimeSpent;
  const emergencyRunwayMonths = (monthlyBurnBaseline > 0 && totalGoalsCurrent > 0)
    ? (totalGoalsCurrent / monthlyBurnBaseline).toFixed(1)
    : '0';

  return {
    currentMonthSpent,
    dailyBurn,
    projectedSpent,
    essentialSpent,
    discretionarySpent,
    discretionaryPct,
    potentialSavings,
    weekendSpent,
    weekdaySpent,
    avgWeekendTx,
    avgWeekdayTx,
    weekendMultiplier,
    governanceScore,
    breachedBudgetsCount,
    warningBudgetsCount,
    burnout: earliestBurnout as BurnoutCandidate | null,
    txCount,
    avgTicketSize,
    txPerDay,
    peak: peakExpense as ExpenseItem | null,
    recurringTotal,
    recurringRatio,
    activeInflow,
    netCashFlow,
    savingsRate,
    totalGoalsTarget,
    totalGoalsCurrent,
    totalGoalsRemaining,
    goalsFundingPct,
    monthsToFundGoals,
    recurringChitTotal,
    totalCommittedOverhead,
    commitmentAutonomyRatio,
    salaryInflow,
    otherInflow,
    salarySharePct,
    salaryCoverageRatio,
    emergencyRunwayMonths,
  };
}
