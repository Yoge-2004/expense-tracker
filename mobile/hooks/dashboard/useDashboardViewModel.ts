/**
 * @file useDashboardViewModel.ts
 * @description Memoized filtering, KPI aggregation, trend series, and unified ledger
 * sorting for the primary Financial Dashboard screen (SRP). Pure KPI/ledger math lives
 * in `./dashboardMetricsCompute`.
 */

import { useMemo, useDeferredValue } from 'react';
import { DatePresetType } from '../../components/categories/CategoryPillsBar';
import { UnifiedTxItem } from '../../components/dashboard/dashboardTypes';
import { effectiveMonth, monthKey } from '../../utils/insights/moneyFlow';
import { parseSmartSearch } from '../../utils/ledger/smartEntry';
import { parseLocalDate, toDateOnly, toLocalDateString } from '../../utils/date';
import type { Expense, BudgetStatus, Income, Subscription } from './useDashboardData';
import { buildUnifiedTransactions, computeDashboardKpis } from './dashboardMetricsCompute';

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
}: DashboardViewModelInput) {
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
          if (isToday) matchDate = expDStr === todayStr;
          else if (isMonth) matchDate = monthKey(e.expenseDate) === monthKey(nowD);
          else if (isLast30 && thirtyAgo) {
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
          if (isToday) matchDate = incDStr === todayStr;
          else if (isMonth) matchDate = effectiveMonth(inc) === thisMonth;
          else if (isLast30 && thirtyAgo) {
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

  const kpis = useMemo(
    () =>
      computeDashboardKpis({
        dashboardExpenses,
        dashboardIncomes,
        expenses,
        incomes,
        budgets,
        subscriptions,
      }),
    [dashboardExpenses, dashboardIncomes, expenses, incomes, budgets, subscriptions]
  );

  const unifiedTransactions: UnifiedTxItem[] = useMemo(
    () => buildUnifiedTransactions(ledgerTab, filteredExpenses, filteredIncomes, sortOption),
    [ledgerTab, filteredExpenses, filteredIncomes, sortOption]
  );

  return {
    allTimeTrendPoints: kpis.allTimeTrendPoints,
    currentDay: kpis.currentDay,
    currentMonthInflow: kpis.currentMonthInflow,
    currentMonthNet: kpis.currentMonthNet,
    currentMonthSpent: kpis.currentMonthSpent,
    dailyBurn: kpis.dailyBurn,
    dailyTrendPoints: kpis.dailyTrendPoints,
    dashboardExpenses,
    daysInMonth: kpis.daysInMonth,
    filteredExpenses,
    filteredIncomes,
    highestCatAmt: kpis.highestCatAmt,
    highestCatName: kpis.highestCatName,
    monthEndForecast: kpis.monthEndForecast,
    monthlyTopCatAmt: kpis.monthlyTopCatAmt,
    monthlyTopCatName: kpis.monthlyTopCatName,
    netCashFlow: kpis.netCashFlow,
    noSpendStreak: kpis.noSpendStreak,
    recentDailySpends: kpis.recentDailySpends,
    safeDailySpend: kpis.safeDailySpend,
    totalIncome: kpis.totalIncome,
    totalSpent: kpis.totalSpent,
    unifiedTransactions,
  };
}
