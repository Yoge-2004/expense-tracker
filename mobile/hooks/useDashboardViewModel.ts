/**
 * @file useDashboardViewModel.ts
 * @description Memoized filtering, KPI aggregation, trend series, and unified ledger
 * sorting for the primary Financial Dashboard screen (SRP).
 */

import { useMemo, useDeferredValue } from 'react';
import { DatePresetType } from '../components/CategoryPillsBar';
import {
  UnifiedTxItem,
  RawExpenseCandidate,
  RawIncomeCandidate,
} from '../components/dashboard/dashboardTypes';
import { earnedTotal, effectiveMonth, monthKey, netSpent } from '../utils/moneyFlow';
import { forecastMonth } from '../utils/subscriptionPlan';
import { parseSmartSearch } from '../utils/smartEntry';
import { parseLocalDate, toDateOnly, toLocalDateString } from '../utils/date';
import type { Expense, BudgetStatus, Income, Subscription } from './useDashboardData';

export interface DashboardViewModelInput {
  expenses: Expense[];
  incomes: Income[];
  budgets: BudgetStatus[];
  subscriptions: Subscription[];
  searchQuery: string;
  selectedCategory: string;
  datePreset: DatePresetType;
  startDate: string;
  endDate: string;
  sortOption: 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';
  ledgerTab: 'all' | 'expenses' | 'incomes';
  theme: 'light' | 'dark';
}

/** Derives filtered transactions, monthly KPIs, trend series, and unified sorted ledger rows. */
export function useDashboardViewModel({
  expenses,
  incomes,
  budgets,
  subscriptions,
  searchQuery,
  selectedCategory,
  datePreset,
  startDate,
  endDate,
  sortOption,
  ledgerTab,
  theme,
}: DashboardViewModelInput) {
  // Filtered Expenses List (deferred search keeps typing 60fps across large ledgers + smart >500/<200 operators)
  const deferredSearch = useDeferredValue(searchQuery);
  const parsedSearch = useMemo(() => parseSmartSearch(deferredSearch), [deferredSearch]);

  const filteredExpenses = useMemo(() => {
    const { text: q, minAmount, maxAmount } = parsedSearch;
    const isToday = datePreset === 'today';
    const isMonth = datePreset === 'month';
    const isLast30 = datePreset === 'last30';
    const isCustom = datePreset === 'custom';
    const nowD = new Date();
    const todayStr = isToday ? toLocalDateString(nowD) : '';
    const thirtyAgo = isLast30 ? new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - 30) : null;

    return expenses.filter((e) => {
      const amt = Math.abs(Number(e.amount || 0));
      if (minAmount !== undefined && amt < minAmount) return false;
      if (maxAmount !== undefined && amt > maxAmount) return false;

      const matchSearch =
        !q ||
        (e.description && e.description.toLowerCase().includes(q)) ||
        (e.categoryName && e.categoryName.toLowerCase().includes(q));

      const matchCategory =
        selectedCategory === 'all' ||
        (e.categoryName && e.categoryName.toLowerCase() === selectedCategory.toLowerCase());

      let matchDate = true;
      if (e.expenseDate) {
        try {
          const expDStr = toDateOnly(e.expenseDate) || e.expenseDate.split('T')[0];

          if (isToday) {
            matchDate = expDStr === todayStr;
          } else if (isMonth) {
            matchDate = monthKey(e.expenseDate) === monthKey(nowD);
          } else if (isLast30 && thirtyAgo) {
            const parsed = parseLocalDate(e.expenseDate) ?? new Date(e.expenseDate);
            matchDate = !Number.isNaN(parsed.getTime()) && parsed >= thirtyAgo;
          } else if (isCustom) {
            if (startDate.trim() && expDStr < startDate.trim()) matchDate = false;
            if (endDate.trim() && expDStr > endDate.trim()) matchDate = false;
          }
        } catch {
          matchDate = true;
        }
      }

      return matchSearch && matchCategory && matchDate;
    });
  }, [expenses, parsedSearch, selectedCategory, datePreset, startDate, endDate]);

  // Filtered Incomes List (memoized across theme changes)
  const filteredIncomes = useMemo(() => {
    const { text: q, minAmount, maxAmount } = parsedSearch;
    const isToday = datePreset === 'today';
    const isMonth = datePreset === 'month';
    const isLast30 = datePreset === 'last30';
    const isCustom = datePreset === 'custom';
    const nowD = new Date();
    const todayStr = isToday ? toLocalDateString(nowD) : '';
    const thisMonth = isMonth ? monthKey(nowD) : '';
    const thirtyAgo = isLast30 ? new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - 30) : null;

    return incomes.filter((inc) => {
      const amt = Math.abs(Number(inc.amount || 0));
      if (minAmount !== undefined && amt < minAmount) return false;
      if (maxAmount !== undefined && amt > maxAmount) return false;

      const matchSearch =
        !q ||
        (inc.source && inc.source.toLowerCase().includes(q)) ||
        (inc.description && inc.description.toLowerCase().includes(q));

      let matchDate = true;
      const dateStr = inc.incomeDate;
      if (dateStr) {
        try {
          const incDStr = toDateOnly(dateStr) || dateStr.split('T')[0];

          if (isToday) {
            matchDate = incDStr === todayStr;
          } else if (isMonth) {
            matchDate = effectiveMonth(inc) === thisMonth;
          } else if (isLast30 && thirtyAgo) {
            const parsed = parseLocalDate(dateStr) ?? new Date(dateStr);
            matchDate = !Number.isNaN(parsed.getTime()) && parsed >= thirtyAgo;
          } else if (isCustom) {
            if (startDate.trim() && incDStr < startDate.trim()) matchDate = false;
            if (endDate.trim() && incDStr > endDate.trim()) matchDate = false;
          }
        } catch {
          matchDate = true;
        }
      }

      return matchSearch && matchDate;
    });
  }, [incomes, parsedSearch, datePreset, startDate, endDate]);

  const dashboardExpenses = filteredExpenses;
  const dashboardIncomes = filteredIncomes;

  // Memoized KPIs & Category Summaries (zero compute on theme switch)
  const {
    totalSpent,
    totalIncome,
    netCashFlow,
    dailyBurn,
    monthEndForecast,
    currentMonthSpent,
    currentMonthInflow,
    currentMonthNet,
    currentDay,
    daysInMonth,
    highestCatName,
    highestCatAmt,
    monthlyTopCatName,
    monthlyTopCatAmt,
    safeDailySpend,
    noSpendStreak,
    recentDailySpends,
    dailyTrendPoints,
    allTimeTrendPoints,
  } = useMemo(() => {
    const spent = netSpent(dashboardExpenses, dashboardIncomes);
    const income = earnedTotal(dashboardIncomes);
    const net = income - spent;
    const rate = income > 0 ? ((net / income) * 100).toFixed(1) : "0.0";

    const nowD = new Date();
    const cDay = Math.max(nowD.getDate(), 1);
    const dInMonth = new Date(nowD.getFullYear(), nowD.getMonth() + 1, 0).getDate();
    const thisMonth = monthKey(nowD);
    const thisMonthIncomes = incomes.filter((i) => effectiveMonth(i) === thisMonth);
    const thisMonthInflow = earnedTotal(thisMonthIncomes);
    const currentMonthExpenses = expenses.filter((e) => {
      if (!e.expenseDate) return false;
      return monthKey(e.expenseDate) === thisMonth;
    });
    const cMonthSpent = netSpent(
      currentMonthExpenses,
      thisMonthIncomes
    );
    const cMonthNet = thisMonthInflow - cMonthSpent;
    const burn = cMonthSpent / cDay;
    // Subscriptions still due this month are added to the forecast and taken off the safe-to-spend pool.
    const monthPlan = forecastMonth(currentMonthExpenses, cMonthSpent, subscriptions, nowD);
    const forecast = monthPlan.forecast;
    const upcomingSubs = monthPlan.upcomingSubscriptions;

    const catSummary: Record<string, number> = {};
    dashboardExpenses.forEach((e) => {
      const name = e.categoryName || 'General';
      catSummary[name] = (catSummary[name] || 0) + Math.max(0, Number(e.amount || 0));
    });
    const sortedCats = Object.entries(catSummary).sort((a, b) => b[1] - a[1]);
    const topCatName = sortedCats.length > 0 ? sortedCats[0][0] : 'None';
    const topCatAmt = sortedCats.length > 0 ? sortedCats[0][1] : 0;

    const monthlyCatSummary: Record<string, number> = {};
    currentMonthExpenses.forEach((e) => {
      const name = e.categoryName || 'General';
      monthlyCatSummary[name] = (monthlyCatSummary[name] || 0) + Math.max(0, Number(e.amount || 0));
    });
    const sortedMonthlyCats = Object.entries(monthlyCatSummary).sort((a, b) => b[1] - a[1]);
    const monthlyTopCatName = sortedMonthlyCats.length > 0 ? sortedMonthlyCats[0][0] : 'None';
    const monthlyTopCatAmt = sortedMonthlyCats.length > 0 ? sortedMonthlyCats[0][1] : 0;

    // Safe-to-Spend Daily Allowance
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

    // No-Spend Day Streak
    const spendByDate = new Map<string, number>();
    expenses.forEach((e) => {
      if (!e.expenseDate) return;
      const dStr = e.expenseDate.split('T')[0];
      if (dStr) {
        spendByDate.set(dStr, (spendByDate.get(dStr) || 0) + Number(e.amount || 0));
      }
    });

    const formatD = (d: Date) => {
      const yr = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const da = String(d.getDate()).padStart(2, '0');
      return yr + '-' + mo + '-' + da;
    };

    let streak = 0;
    const checkD = new Date();
    const todayStr = formatD(checkD);
    const todaySpent = spendByDate.get(todayStr) || 0;
    if (todaySpent === 0) {
      streak = 1;
      checkD.setDate(checkD.getDate() - 1);
    } else {
      checkD.setDate(checkD.getDate() - 1);
    }
    for (let i = 0; i < 365; i++) {
      const dStr = formatD(checkD);
      const spentOnD = spendByDate.get(dStr) || 0;
      if (spentOnD === 0) {
        streak++;
        checkD.setDate(checkD.getDate() - 1);
      } else {
        break;
      }
    }

    // Real 7-day daily spend rhythm + cumulative cashflow curves for Hero & Bento
    const recent7Spends: number[] = [];
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      recent7Spends.push(spendByDate.get(formatD(d)) || 0);
    }

    const activeMonthKey = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    const monthDailyNet = new Map<string, number>();
    const allDailyNet = new Map<string, number>();
    for (const e of expenses) {
      const k = toDateOnly(e.expenseDate);
      if (!k) continue;
      const amt = Number(e.amount || 0);
      allDailyNet.set(k, (allDailyNet.get(k) || 0) - amt);
      if (k.startsWith(activeMonthKey)) {
        monthDailyNet.set(k, (monthDailyNet.get(k) || 0) - amt);
      }
    }
    for (const i of incomes) {
      const k = toDateOnly(i.incomeDate);
      if (!k) continue;
      const amt = Number(i.amount || 0);
      allDailyNet.set(k, (allDailyNet.get(k) || 0) + amt);
      if (k.startsWith(activeMonthKey)) {
        monthDailyNet.set(k, (monthDailyNet.get(k) || 0) + amt);
      }
    }

    const buildCumulative = (entries: Array<[string, number]>, maxPts = 14): number[] => {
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
    };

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
  }, [dashboardExpenses, dashboardIncomes, expenses, incomes, budgets, subscriptions]);

  // Unified chronological ledger (memoized across theme changes)
  const unifiedTransactions: UnifiedTxItem[] = useMemo(() => {
    const list: UnifiedTxItem[] = [
      ...(ledgerTab === "all" || ledgerTab === "expenses"
        ? filteredExpenses.map((e) => ({
            id: e.id,
            uniqueKey: `exp-${e.id}`,
            type: "expense" as const,
            title: e.description || "Expense",
            categoryOrSource: e.categoryName || "General",
            amount: Number(e.amount || 0),
            date: e.expenseDate || "",
            isRecurring: !!(e.isRecurring || e.recurring),
            expenseRaw: e as unknown as RawExpenseCandidate,
          }))
        : []),
      ...(ledgerTab === "all" || ledgerTab === "incomes"
        ? filteredIncomes.map((i) => ({
            id: i.id,
            uniqueKey: `inc-${i.id}`,
            type: "income" as const,
            title: (i.description && i.description.trim()) ? i.description.trim() : (i.source || "Income"),
            categoryOrSource: i.source || "Inflow",
            amount: Number(i.amount || 0),
            date: i.incomeDate || "",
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
  }, [ledgerTab, filteredExpenses, filteredIncomes, sortOption]);

  return {
    allTimeTrendPoints,
    currentDay,
    currentMonthInflow,
    currentMonthNet,
    currentMonthSpent,
    dailyBurn,
    dailyTrendPoints,
    dashboardExpenses,
    daysInMonth,
    filteredExpenses,
    filteredIncomes,
    highestCatAmt,
    highestCatName,
    monthEndForecast,
    monthlyTopCatAmt,
    monthlyTopCatName,
    netCashFlow,
    noSpendStreak,
    recentDailySpends,
    safeDailySpend,
    totalIncome,
    totalSpent,
    unifiedTransactions,
  };
}
