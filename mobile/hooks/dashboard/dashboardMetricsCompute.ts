/**
 * @file dashboardMetricsCompute.ts
 * @description Pure KPI aggregation, streak, cumulative trend series, and unified ledger
 * sorting helpers for useDashboardViewModel (SRP).
 */

import {
  UnifiedTxItem,
  RawExpenseCandidate,
  RawIncomeCandidate,
} from '../../components/dashboard/dashboardTypes';
import { earnedTotal, effectiveMonth, monthKey, netSpent } from '../../utils/insights/moneyFlow';
import { forecastMonth } from '../../utils/reminders/subscriptionPlan';
import { toDateOnly } from '../../utils/date';
import type { Expense, BudgetStatus, Income, Subscription } from './useDashboardData';

function formatLocalYmd(d: Date): string {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

function buildCumulative(entries: Array<[string, number]>, maxPts = 14): number[] {
  if (entries.length === 0) return [];
  const sorted = [...entries].sort((a, b) => a[0].localeCompare(b[0]));
  let running = 0;
  const full = sorted.map(([, delta]) => {
    running += delta;
    return running;
  });
  if (full.length <= maxPts) return full;
  const sampled: number[] = [];
  for (let idx = 0; idx < maxPts; idx++) {
    const pos = Math.round((idx / (maxPts - 1)) * (full.length - 1));
    sampled.push(full[pos]);
  }
  return sampled;
}

function topCategory(list: Expense[]): [string, number] {
  const summary: Record<string, number> = {};
  for (const e of list) {
    const name = e.categoryName || 'General';
    summary[name] = (summary[name] || 0) + Math.max(0, Number(e.amount || 0));
  }
  const sorted = Object.entries(summary).sort((a, b) => b[1] - a[1]);
  return sorted.length > 0 ? [sorted[0][0], sorted[0][1]] : ['None', 0];
}

export function computeDashboardKpis(params: {
  dashboardExpenses: Expense[];
  dashboardIncomes: Income[];
  expenses: Expense[];
  incomes: Income[];
  budgets: BudgetStatus[];
  subscriptions: Subscription[];
}) {
  const { dashboardExpenses, dashboardIncomes, expenses, incomes, budgets, subscriptions } = params;
  const spent = netSpent(dashboardExpenses, dashboardIncomes);
  const income = earnedTotal(dashboardIncomes);
  const net = income - spent;
  const rate = income > 0 ? ((net / income) * 100).toFixed(1) : '0.0';

  const nowD = new Date();
  const cDay = Math.max(nowD.getDate(), 1);
  const dInMonth = new Date(nowD.getFullYear(), nowD.getMonth() + 1, 0).getDate();
  const thisMonth = monthKey(nowD);
  const thisMonthIncomes = incomes.filter((i) => effectiveMonth(i) === thisMonth);
  const thisMonthInflow = earnedTotal(thisMonthIncomes);
  const currentMonthExpenses = expenses.filter((e) => Boolean(e.expenseDate) && monthKey(e.expenseDate!) === thisMonth);
  const cMonthSpent = netSpent(currentMonthExpenses, thisMonthIncomes);
  const cMonthNet = thisMonthInflow - cMonthSpent;
  const burn = cMonthSpent / cDay;

  const monthPlan = forecastMonth(currentMonthExpenses, cMonthSpent, subscriptions, nowD);
  const forecast = monthPlan.forecast;
  const upcomingSubs = monthPlan.upcomingSubscriptions;

  const [topCatName, topCatAmt] = topCategory(dashboardExpenses);
  const [monthlyTopCatName, monthlyTopCatAmt] = topCategory(currentMonthExpenses);

  const daysLeft = Math.max(1, dInMonth - cDay + 1);
  const totalBudgetLimit = budgets.reduce((sum, b) => sum + Number(b.limit || 0), 0);
  let safeSpend = 0;
  if (totalBudgetLimit > 0) {
    safeSpend = Math.max(0, (totalBudgetLimit - cMonthSpent - upcomingSubs) / daysLeft);
  } else if (thisMonthInflow > 0) {
    safeSpend = Math.max(0, (thisMonthInflow - cMonthSpent - upcomingSubs) / daysLeft);
  } else if (income > 0) {
    const remainingPool = income - spent;
    safeSpend = Math.max(0, remainingPool > 0 ? remainingPool / daysLeft : 0);
  } else {
    safeSpend = Math.max(0, burn > 0 ? Math.round(burn * 1.1) : 500);
  }

  const spendByDate = new Map<string, number>();
  for (const e of expenses) {
    if (!e.expenseDate) continue;
    const dStr = e.expenseDate.split('T')[0];
    if (dStr) spendByDate.set(dStr, (spendByDate.get(dStr) || 0) + Number(e.amount || 0));
  }

  let streak = 0;
  const checkD = new Date();
  if ((spendByDate.get(formatLocalYmd(checkD)) || 0) === 0) {
    streak = 1;
    checkD.setDate(checkD.getDate() - 1);
    for (let i = 0; i < 365; i++) {
      if ((spendByDate.get(formatLocalYmd(checkD)) || 0) === 0) {
        streak++;
        checkD.setDate(checkD.getDate() - 1);
      } else {
        break;
      }
    }
  }

  const recent7Spends: number[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    recent7Spends.push(spendByDate.get(formatLocalYmd(d)) || 0);
  }

  const activeMonthKey = `${nowD.getFullYear()}-${String(nowD.getMonth() + 1).padStart(2, '0')}`;
  const monthDailyNet = new Map<string, number>();
  const allDailyNet = new Map<string, number>();
  for (const e of expenses) {
    const k = toDateOnly(e.expenseDate);
    if (!k) continue;
    const amt = Number(e.amount || 0);
    allDailyNet.set(k, (allDailyNet.get(k) || 0) - amt);
    if (k.startsWith(activeMonthKey)) monthDailyNet.set(k, (monthDailyNet.get(k) || 0) - amt);
  }
  for (const i of incomes) {
    const k = toDateOnly(i.incomeDate);
    if (!k) continue;
    const amt = Number(i.amount || 0);
    allDailyNet.set(k, (allDailyNet.get(k) || 0) + amt);
    if (k.startsWith(activeMonthKey)) monthDailyNet.set(k, (monthDailyNet.get(k) || 0) + amt);
  }

  const monthPoints = buildCumulative(Array.from(monthDailyNet.entries()));
  const allPoints = buildCumulative(Array.from(allDailyNet.entries()));

  return {
    totalSpent: spent,
    totalIncome: income,
    netCashFlow: net,
    savingsRate: rate,
    dailyBurn: burn,
    monthEndForecast: forecast,
    currentMonthSpent: cMonthSpent,
    currentMonthInflow: thisMonthInflow,
    currentMonthNet: cMonthNet,
    currentDay: cDay,
    daysInMonth: dInMonth,
    highestCatName: topCatName,
    highestCatAmt: topCatAmt,
    monthlyTopCatName,
    monthlyTopCatAmt,
    safeDailySpend: safeSpend,
    noSpendStreak: streak,
    recentDailySpends: recent7Spends,
    dailyTrendPoints: monthPoints.length >= 2 ? monthPoints : (allPoints.length >= 2 ? allPoints.slice(-7) : []),
    allTimeTrendPoints: allPoints,
  };
}

export function buildUnifiedTransactions(
  ledgerTab: 'all' | 'expenses' | 'incomes',
  filteredExpenses: Expense[],
  filteredIncomes: Income[],
  sortOption: 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'
): UnifiedTxItem[] {
  const list: UnifiedTxItem[] = [
    ...(ledgerTab === 'all' || ledgerTab === 'expenses'
      ? filteredExpenses.map((e) => ({
          id: e.id,
          uniqueKey: `exp-${e.id}`,
          type: 'expense' as const,
          title: e.description || 'Expense',
          categoryOrSource: e.categoryName || 'General',
          amount: Number(e.amount || 0),
          date: e.expenseDate || '',
          isRecurring: !!(e.isRecurring || e.recurring),
          expenseRaw: e as unknown as RawExpenseCandidate,
        }))
      : []),
    ...(ledgerTab === 'all' || ledgerTab === 'incomes'
      ? filteredIncomes.map((i) => ({
          id: i.id,
          uniqueKey: `inc-${i.id}`,
          type: 'income' as const,
          title: i.description && i.description.trim() ? i.description.trim() : (i.source || 'Income'),
          categoryOrSource: i.source || 'Inflow',
          amount: Number(i.amount || 0),
          date: i.incomeDate || '',
          isRecurring: !!(i.isRecurring || i.recurring),
          incomeKind: i.kind ?? null,
          incomeRaw: i as unknown as RawIncomeCandidate,
        }))
      : []),
  ];

  return list.sort((a, b) => {
    try {
      if (sortOption === 'date-desc') {
        if (b.date !== a.date) return b.date > a.date ? 1 : -1;
        return (b.id || 0) - (a.id || 0);
      }
      if (sortOption === 'date-asc') {
        if (a.date !== b.date) return a.date > b.date ? 1 : -1;
        return (a.id || 0) - (b.id || 0);
      }
      if (sortOption === 'amount-desc') {
        const aDiff = b.amount - a.amount;
        if (aDiff !== 0) return aDiff;
        if (b.date !== a.date) return b.date > a.date ? 1 : -1;
        return (b.id || 0) - (a.id || 0);
      }
      if (sortOption === 'amount-asc') {
        const aDiff = a.amount - b.amount;
        if (aDiff !== 0) return aDiff;
        if (b.date !== a.date) return b.date > a.date ? 1 : -1;
        return (b.id || 0) - (a.id || 0);
      }
    } catch {
      return 0;
    }
    return 0;
  });
}
