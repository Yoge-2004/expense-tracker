/**
 * @file dashboardDataTypes.ts
 * @description Domain interfaces and ledger synchronization helpers for `useDashboardData` (SRP).
 */

import { apiRequest } from '../../services/api';
import { dedupeCategories } from '../../utils/categories';
import { SavingsGoalItem } from '../../components/dashboard/metrics/SavingsGoalsSection';
import { LoanAdjustment, LoanMetrics, getLoans, getLoanMetrics } from '../../services/loans';
import type { LedgerData } from '../../utils/ledger/ledgerReconcile';

export interface Expense {
  id: number;
  description: string;
  amount: number;
  expenseDate: string;
  categoryId: number;
  categoryName: string;
  isRecurring?: boolean;
  recurring?: boolean;
}

export interface BudgetStatus {
  budgetId?: number;
  categoryId: number;
  categoryName: string;
  limit: number;
  spent: number;
  percentage?: number;
  status?: string;
  period?: string;
  intervalDays?: number;
  startDate?: string;
  endDate?: string;
  limitAmount?: number;
  amount?: number;
}

export interface Category {
  id: number;
  name: string;
}

export interface Income {
  id: number;
  source: string;
  amount: number;
  incomeDate: string;
  description?: string;
  isRecurring?: boolean;
  recurring?: boolean;
  frequency?: string;
  intervalDays?: number;
  kind?: string;
  countsTowardMonth?: string;
  reimbursedCategoryId?: number | null;
  nextDueDate?: string | null;
}

export interface Subscription {
  id: number;
  description: string;
  amount: number;
  frequency: string;
  nextDueDate?: string | null;
}

export interface DashboardCachePayload extends LedgerData {
  savedAt?: number;
  expenses: Expense[];
  budgets: BudgetStatus[];
  categories: Category[];
  subscriptions: Subscription[];
  incomes: Income[];
  savingsGoals: SavingsGoalItem[];
  loans?: LoanAdjustment[];
  loanMetrics?: LoanMetrics | null;
}

export interface DashboardFetchResult {
  ledger: DashboardCachePayload;
  partialError: boolean;
}

/** Fetches the full dashboard ledger snapshot in parallel, preserving fallback lists on partial errors. */
export async function fetchDashboardLedgerSnapshot(
  userId: string,
  signal: AbortSignal,
  fallback: {
    categories: Category[];
    incomes: Income[];
    savingsGoals: SavingsGoalItem[];
    loans: LoanAdjustment[];
  }
): Promise<DashboardFetchResult> {
  const [
    expensesData,
    budgetsData,
    globalCats,
    userCats,
    subsData,
    incomesData,
    savingsData,
    loansData,
    loanMetricsData,
  ] = await Promise.all([
    apiRequest<Expense[]>(`/expenses/user/${userId}`, { signal }),
    apiRequest<BudgetStatus[]>(`/expenses/budget/status/user/${userId}`, { signal }),
    apiRequest<Category[]>(`/categories/global`, { signal }).catch(() => null),
    apiRequest<Category[]>(`/categories/user/${userId}`, { signal }).catch(() => null),
    apiRequest<Subscription[]>(`/expenses/recurring/user/${userId}`, { signal }),
    apiRequest<Income[]>(`/incomes/user/${userId}`, { signal }).catch(() => null),
    apiRequest<SavingsGoalItem[]>(`/savings/goals/user/${userId}`, { signal }).catch(() => null),
    getLoans(userId).catch(() => null),
    getLoanMetrics(userId).catch(() => null),
  ]);

  const safeExp = Array.isArray(expensesData) ? expensesData : [];
  const safeBud = Array.isArray(budgetsData) ? budgetsData : [];
  const safeSub = Array.isArray(subsData) ? subsData : [];

  const mergedCats = [
    ...(Array.isArray(globalCats) ? globalCats : []),
    ...(Array.isArray(userCats) ? userCats : []),
  ];
  const categoriesLoaded = Array.isArray(globalCats) || Array.isArray(userCats);
  const nextCategories = categoriesLoaded ? dedupeCategories(mergedCats) : fallback.categories;
  const nextIncomes = Array.isArray(incomesData) ? incomesData : fallback.incomes;
  const nextSavingsGoals = Array.isArray(savingsData) ? savingsData : fallback.savingsGoals;
  const nextLoans = Array.isArray(loansData) ? loansData : fallback.loans;

  return {
    ledger: {
      expenses: safeExp,
      budgets: safeBud,
      categories: nextCategories,
      subscriptions: safeSub,
      incomes: nextIncomes,
      savingsGoals: nextSavingsGoals,
      loans: nextLoans,
      loanMetrics: loanMetricsData,
    },
    partialError:
      !categoriesLoaded ||
      !Array.isArray(incomesData) ||
      !Array.isArray(savingsData) ||
      !Array.isArray(loansData),
  };
}
