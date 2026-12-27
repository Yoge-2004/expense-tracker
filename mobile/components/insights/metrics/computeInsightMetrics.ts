/**
 * @file computeInsightMetrics.ts
 * @description Pure financial analytics computation for InsightCards (SRP / unit-testable without React).
 */
import { effectiveMonth, earnedTotal, netSpent, monthKey, kindOf } from '../../../utils/insights/moneyFlow';
import { BudgetStatus, ExpenseItem, IncomeItem, SavingsGoalItem } from './types';
import {
  computeBudgetHealthMetrics,
  computeWeekendSurgeMetrics,
} from './computeBudgetAndCadenceMetrics';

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

interface GoalRecurringCandidate {
  isRecurring?: boolean;
  recurringAmount?: number | string | null;
}

export function computeInsightMetrics(input: InsightMetricsInput) {
  const { safeExpenses, safeBudgets, safeIncomes, safeGoals, currentDay, daysInMonth, thisMonthKey, now } = input;

  const currentMonthExpenses = safeExpenses.filter(
    (e) => Boolean(e.expenseDate) && monthKey(e.expenseDate) === thisMonthKey
  );
  const currentMonthIncomes = safeIncomes.filter((i) => effectiveMonth(i) === thisMonthKey);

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

  const weekendMetrics = computeWeekendSurgeMetrics(currentMonthExpenses, currentDay, now);
  const budgetHealth = computeBudgetHealthMetrics(currentMonthExpenses, safeBudgets, currentDay);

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
  const activeInflow = earnedTotal(currentMonthIncomes);
  const netCashFlow = activeInflow - currentMonthSpent;
  const savingsRate = activeInflow > 0 ? Math.round((netCashFlow / activeInflow) * 100) : 0;

  // Savings Goals Funding Velocity
  const totalGoalsTarget = safeGoals.reduce((s, g) => s + Math.max(0, Number(g.targetAmount || 0)), 0);
  const totalGoalsCurrent = safeGoals.reduce((s, g) => s + Math.max(0, Number(g.currentAmount || 0)), 0);
  const totalGoalsRemaining = Math.max(0, totalGoalsTarget - totalGoalsCurrent);
  const goalsFundingPct = totalGoalsTarget > 0 ? Math.round((totalGoalsCurrent / totalGoalsTarget) * 100) : 0;
  const monthsToFundGoals =
    netCashFlow > 0 && totalGoalsRemaining > 0
      ? Math.max(1, Math.ceil(totalGoalsRemaining / netCashFlow))
      : null;

  // Recurring Commitment Drag (Autonomy Index)
  const recurringChitTotal = (safeGoals as GoalRecurringCandidate[])
    .filter((g) => g.isRecurring || (g.recurringAmount != null && Number(g.recurringAmount) > 0))
    .reduce((s: number, g) => s + Math.max(0, Number(g.recurringAmount || 0)), 0);
  const totalCommittedOverhead = recurringTotal + recurringChitTotal;
  const commitmentAutonomyRatio =
    activeInflow > 0 ? Math.round((totalCommittedOverhead / activeInflow) * 100) : 0;

  // Income Stream Composition & Salary Coverage
  const salaryInflow = currentMonthIncomes
    .filter((i) => kindOf(i) === 'SALARY' || /salary/i.test(i.source || ''))
    .reduce((s, i) => s + Math.max(0, Number(i.amount || 0)), 0);
  const otherInflow = Math.max(0, activeInflow - salaryInflow);
  const salarySharePct = activeInflow > 0 ? Math.round((salaryInflow / activeInflow) * 100) : 0;
  const salaryCoverageRatio =
    currentMonthSpent > 0
      ? Math.round((salaryInflow / currentMonthSpent) * 100)
      : salaryInflow > 0
        ? 100
        : 0;

  // Emergency Savings Runway
  const allTimeSpent = safeExpenses.reduce((s, e) => s + Math.max(0, Number(e.amount || 0)), 0);
  const monthlyBurnBaseline = currentMonthSpent > 0 ? currentMonthSpent : allTimeSpent;
  const emergencyRunwayMonths =
    monthlyBurnBaseline > 0 && totalGoalsCurrent > 0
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
    ...weekendMetrics,
    ...budgetHealth,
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
