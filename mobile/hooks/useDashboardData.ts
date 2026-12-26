/**
 * @file useDashboardData.ts
 * @description Data hydration, offline cache persistence, background event listeners,
 * and CRUD action handlers for the primary Financial Dashboard screen (SRP).
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { apiRequest, ApiError } from '../services/api';
import { getCurrencySymbol } from '../services/currency';
import {
  getDailyRemindersEnabled,
  scheduleDailyExpenseReminders,
  scheduleSmartReminders,
} from '../services/notifications';
import { computeLoggingMomentum } from '../utils/loggingMomentum';
import { CAPTURED_TRANSACTIONS_EVENT } from '../services/notificationCapture';
import { BACKGROUND_LEDGER_SYNC_EVENT } from '../services/backgroundDaemons';
import { dedupeCategories } from '../utils/categories';
import { SavingsGoalItem } from '../components/dashboard/SavingsGoalsSection';
import { UnifiedTxItem } from '../components/dashboard/dashboardTypes';
import {
  LoanAdjustment,
  LoanMetrics,
  getLoans,
  getLoanMetrics,
} from '../services/loans';
import {
  captureVaultIfMissing,
  deviceCopyGap,
  preserveBeforeOverwrite,
} from '../services/ledgerVault';
import type { LedgerData } from '../utils/ledgerReconcile';
import { toLocalDateString } from '../utils/date';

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


/** Manages dashboard ledger state, AsyncStorage caching, live sync events, and CRUD mutations. */
export function useDashboardData() {
  const { userId, currency, refreshUserProfile } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const currSymbol = getCurrencySymbol(currency);

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [budgets, setBudgets] = useState<BudgetStatus[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoalItem[]>([]);
  const [loans, setLoans] = useState<LoanAdjustment[]>([]);
  const [loanMetrics, setLoanMetrics] = useState<LoanMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  /** True when the main data loaded but categories, incomes or goals did not. */
  const [partialError, setPartialError] = useState(false);
  /** Unread notifications, shown as a badge on the bell. */
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Unread count for the bell, refreshed whenever this screen comes into focus.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      refreshUserProfile?.().catch(() => {});
      apiRequest<{ unreadCount?: number }>(`/notifications/user/${userId}?limit=1`)
        .then((inbox) => setUnreadNotifications(inbox?.unreadCount || 0))
        .catch(() => {});
    }, [userId, refreshUserProfile])
  );
  const [cachedTime, setCachedTime] = useState<string | null>(null);

  /** How many more records this phone's safety copy holds than the server just returned. */
  const [deviceGap, setDeviceGap] = useState(0);

  const CACHE_KEY = `expense_cache_v4_${userId}`;

  /**
   * Persists dashboard state to AsyncStorage for offline resilience.
   */
  const saveCache = async (data: DashboardCachePayload) => {
    try {
      // If the server now returns far less than this device held, keep the earlier copy aside first.
      await preserveBeforeOverwrite(String(userId), data);
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), ...data }));
    } catch (e) {
      console.warn('[Dashboard] Could not save cache to AsyncStorage:', e);
    }
  };

  /**
   * Loads offline cached state from AsyncStorage.
   */
  const loadCache = async (): Promise<DashboardCachePayload | null> => {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DashboardCachePayload;
      if (parsed.savedAt) {
        const d = new Date(parsed.savedAt);
        setCachedTime(d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      }
      return parsed;
    } catch (e) {
      console.warn('[Dashboard] Corrupted cache detected, clearing:', e);
      await AsyncStorage.removeItem(CACHE_KEY).catch(() => {});
      return null;
    }
  };

  const fetchAbortRef = useRef<AbortController | null>(null);

  /**
   * Synchronizes dashboard state from backend endpoints with error containment
   * and AbortController cancellation so stale requests never overwrite fresher state.
   */
  const fetchData = async (silent: boolean = false) => {
    if (!userId) {
      setIsLoading(false);
      setRefreshing(false);
      return;
    }
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const { signal } = controller;

    if (!silent) setIsLoading(true);
    else setRefreshing(true);

    try {
      const [expensesData, budgetsData, globalCats, userCats, subsData, incomesData, savingsData, loansData, loanMetricsData] = await Promise.all([
        apiRequest<Expense[]>(`/expenses/user/${userId}`, { signal }),
        apiRequest<BudgetStatus[]>(`/expenses/budget/status/user/${userId}`, { signal }),
        // null (not []) marks a failed request, so a transient error is never
        // mistaken for "the user has no categories/incomes/goals".
        apiRequest<Category[]>(`/categories/global`, { signal }).catch(() => null),
        apiRequest<Category[]>(`/categories/user/${userId}`, { signal }).catch(() => null),
        apiRequest<Subscription[]>(`/expenses/recurring/user/${userId}`, { signal }),
        apiRequest<Income[]>(`/incomes/user/${userId}`, { signal }).catch(() => null),
        apiRequest<SavingsGoalItem[]>(`/savings/goals/user/${userId}`, { signal }).catch(() => null),
        getLoans(userId).catch(() => null),
        getLoanMetrics(userId).catch(() => null),
      ]);
      if (signal.aborted) return;

      const safeExp = Array.isArray(expensesData) ? expensesData : [];
      const safeBud = Array.isArray(budgetsData) ? budgetsData : [];
      const safeSub = Array.isArray(subsData) ? subsData : [];

      // Merge global & custom user categories without exact or semantic duplicates
      const mergedCats = [
        ...(Array.isArray(globalCats) ? globalCats : []),
        ...(Array.isArray(userCats) ? userCats : []),
      ];
      const safeCat: Category[] = dedupeCategories(mergedCats);

      // Keep what we already had for any optional list whose request failed.
      const categoriesLoaded = Array.isArray(globalCats) || Array.isArray(userCats);
      const nextCategories = categoriesLoaded ? safeCat : categories;
      const nextIncomes = Array.isArray(incomesData) ? incomesData : incomes;
      const nextSavingsGoals = Array.isArray(savingsData) ? savingsData : savingsGoals;
      const nextLoans = Array.isArray(loansData) ? loansData : loans;

      setExpenses(safeExp);
      setBudgets(safeBud);
      setCategories(nextCategories);
      setSubscriptions(safeSub);
      setIncomes(nextIncomes);
      setSavingsGoals(nextSavingsGoals);
      setLoans(nextLoans);
      if (loanMetricsData) setLoanMetrics(loanMetricsData);
      setFetchError(null);
      setPartialError(!categoriesLoaded || !Array.isArray(incomesData) || !Array.isArray(savingsData) || !Array.isArray(loansData));
      setCachedTime(null);

      const freshLedger: DashboardCachePayload = {
        expenses: safeExp,
        budgets: safeBud,
        categories: nextCategories,
        subscriptions: safeSub,
        incomes: nextIncomes,
        savingsGoals: nextSavingsGoals,
        loans: nextLoans,
        loanMetrics: loanMetricsData,
      };
      void saveCache(freshLedger)
        .then(() => deviceCopyGap(String(userId), freshLedger))
        .then((gap) => {
          if (!signal.aborted) setDeviceGap(gap);
        })
        .catch(() => {});
    } catch (err: unknown) {
      if (signal.aborted) return;
      console.warn('[Dashboard] Error fetching dashboard data:', err);
      const isApiErr = err instanceof ApiError;
      const msg = isApiErr ? err.message : 'Unable to synchronize with server.';
      setFetchError(msg);
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        setIsLoading(false);
        setRefreshing(false);
      }
    }
  };

  /**
   * Hydrates immediately from offline storage without blocking first paint,
   * then runs vault backup & network sync asynchronously in the background.
   */
  const loadWithCache = async () => {
    if (!userId) {
      setIsLoading(false);
      return;
    }
    const cached = await loadCache();
    if (cached) {
      if (Array.isArray(cached.expenses)) setExpenses(cached.expenses);
      if (Array.isArray(cached.budgets)) setBudgets(cached.budgets);
      if (Array.isArray(cached.categories)) setCategories(cached.categories);
      if (Array.isArray(cached.subscriptions)) setSubscriptions(cached.subscriptions);
      if (Array.isArray(cached.incomes)) setIncomes(cached.incomes);
      if (Array.isArray(cached.savingsGoals)) setSavingsGoals(cached.savingsGoals);
      if (Array.isArray(cached.loans)) setLoans(cached.loans);
      if (cached.loanMetrics) setLoanMetrics(cached.loanMetrics);
      setIsLoading(false);
      void captureVaultIfMissing(String(userId), cached).catch(() => {});
      void fetchData(true);
    } else {
      void fetchData(false);
    }
  };

  const loadWithCacheRef = useRef(loadWithCache);
  const fetchDataRef = useRef(fetchData);
  useEffect(() => {
    loadWithCacheRef.current = loadWithCache;
    fetchDataRef.current = fetchData;
  });

  useFocusEffect(
    useCallback(() => {
      void loadWithCacheRef.current();
    }, [])
  );

  useEffect(() => {
    if (!userId) return;
    const captureSub = DeviceEventEmitter.addListener(CAPTURED_TRANSACTIONS_EVENT, () => {
      void fetchDataRef.current(true);
    });
    const pulseSub = DeviceEventEmitter.addListener(BACKGROUND_LEDGER_SYNC_EVENT, () => {
      void fetchDataRef.current(true);
    });
    return () => {
      captureSub.remove();
      pulseSub.remove();
      fetchAbortRef.current?.abort();
    };
  }, [userId]);

  // Defer reminder recalculations off the frame boundary so screen switches stay fluid.
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => {
      scheduleSmartReminders({ currency: currSymbol, subscriptions, incomes, goals: savingsGoals }).catch(() => {});
      const dates = [
        ...expenses.map((e) => e.expenseDate),
        ...incomes.map((i) => i.incomeDate),
      ];
      const momentum = computeLoggingMomentum(dates);
      void getDailyRemindersEnabled()
        .then((enabled) => {
          if (enabled) {
            return scheduleDailyExpenseReminders({
              entriesToday: momentum.entriesToday,
              currentStreak: momentum.currentStreak,
              activeDaysThisWeek: momentum.activeDaysThisWeek,
            });
          }
          return false;
        })
        .catch(() => {});
    }, 0);
    return () => clearTimeout(timer);
  }, [isLoading, subscriptions, incomes, expenses, savingsGoals, currSymbol]);

  const onRefresh = () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void Promise.all([
      fetchData(true),
      refreshUserProfile?.().catch(() => {}),
    ]);
  };

  const handleTransactionEdit = (tx: UnifiedTxItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (tx.type === "expense") {
      router.push({
        pathname: "/(tabs)/add-expense",
        params: {
          editType: "expense",
          editId: String(tx.id),
          editDescription: tx.expenseRaw?.description || tx.title,
          editAmount: String(tx.expenseRaw?.amount || tx.amount),
          editCategoryId: String(tx.expenseRaw?.categoryId || ""),
          editDate: tx.expenseRaw?.expenseDate || tx.date,
          editIsRecurring: String(Boolean(tx.expenseRaw?.isRecurring || tx.expenseRaw?.recurring)),
        },
      });
    } else {
      router.push({
        pathname: "/(tabs)/add-expense",
        params: {
          editType: "income",
          editId: String(tx.id),
          editSource: tx.incomeRaw?.source || tx.title,
          editAmount: String(tx.incomeRaw?.amount || tx.amount),
          editDate: tx.incomeRaw?.incomeDate || tx.date,
          editDescription: tx.incomeRaw?.description || "",
          editIsRecurring: String(tx.incomeRaw?.isRecurring || false),
          editFrequency: tx.incomeRaw?.frequency || "MONTHLY",
          editIntervalDays: String(tx.incomeRaw?.intervalDays || "1"),
          editKind: tx.incomeRaw?.kind || "",
          editCountsToward: tx.incomeRaw?.countsTowardMonth || "",
          editReimbursedCategoryId: String(tx.incomeRaw?.reimbursedCategoryId || ""),
        },
      });
    }
  };

  const handleTransactionDelete = (tx: UnifiedTxItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const isIncome = tx.type === "income";
    showAlert(
      `Delete ${isIncome ? "Inflow" : "Expense"}?`,
      `Are you sure you want to delete "${tx.title}" (${isIncome ? "+" : "-"}${currSymbol}${Number(tx.amount || 0).toLocaleString()})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              if (isIncome) {
                await apiRequest(`/incomes/${tx.id}/user/${userId}`, { method: "DELETE" });
                setIncomes((prev) => prev.filter((i) => i.id !== tx.id));
              } else {
                await apiRequest(`/expenses/${tx.id}/user/${userId}`, { method: "DELETE" });
                setExpenses((prev) => prev.filter((e) => e.id !== tx.id));
              }
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              showAlert("Deleted", `${isIncome ? "Inflow" : "Expense"} record removed successfully.`, undefined, "success");
              void fetchData(true);
            } catch (e: unknown) {
              const msg = e instanceof ApiError ? e.message : `Could not delete ${isIncome ? "income" : "expense"} record.`;
              showAlert("Delete Failed", msg, undefined, "error");
            }
          },
        },
      ],
      "destructive"
    );
  };

  const handleTransactionPress = (tx: UnifiedTxItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const isIncome = tx.type === "income";
    showAlert(
      `${isIncome ? "Inflow" : "Expense"} Actions`,
      `"${tx.title}" · ${isIncome ? "+" : "-"}${currSymbol}${Number(tx.amount || 0).toLocaleString()}`,
      [
        { text: "Cancel", style: "cancel" },
        ...(!isIncome && userId ? [
          {
            text: "Split / Link to Loan",
            style: "teal" as const,
            onPress: () => {
              showAlert(
                "Convert / Link to Loan",
                `Convert "${tx.title}" (${currSymbol}${tx.amount}) into a loan / split record (peer, personal, or bank)?`,
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Create Loan",
                    style: "teal" as const,
                    onPress: async () => {
                      try {
                        const { createLoan, getLoanMetrics } = await import('../services/loans');
                        const created = await createLoan(userId, {
                          counterparty: "Friend",
                          type: "LENT",
                          amount: tx.amount,
                          adjustmentDate: tx.date || toLocalDateString(),
                          notes: `Split from: ${tx.title}`,
                          expenseId: tx.id,
                        });
                        setLoans((prev) => [created, ...prev]);
                        getLoanMetrics(userId).then((m) => setLoanMetrics(m)).catch(() => {});
                        showAlert("Loan Record Created", `Created friend adjustment for ${tx.title}. Tap Edit under Loans to adjust counterparty or split amount.`, undefined, "success");
                      } catch (err: unknown) {
                        const msg = err instanceof Error && err.message ? err.message : "Could not link expense to loan";
                        showAlert("Action Failed", msg, undefined, "error");
                      }
                    },
                  },
                ]
              );
            },
          },
        ] : []),
        {
          text: "Edit",
          onPress: () => handleTransactionEdit(tx),
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => handleTransactionDelete(tx),
        },
      ]
    );
  };

  const handleGoalEdit = (goal: SavingsGoalItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({
      pathname: "/(tabs)/add-expense",
      params: {
        editType: "savings",
        editId: String(goal.id),
        editName: goal.name,
        editTargetAmount: String(goal.targetAmount),
        editCurrentAmount: String(goal.currentAmount),
        editTargetDate: goal.targetDate || "",
        editIsRecurring: String(goal.isRecurring || false),
        editRecurringAmount: String(goal.recurringAmount || ""),
        editFrequency: goal.frequency || "MONTHLY",
        editIntervalDays: String(goal.intervalDays || "30"),
      },
    });
  };

  const handleGoalDelete = (goal: SavingsGoalItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      "Delete Savings Goal?",
      `Are you sure you want to remove "${goal.name}"? Accumulated progress (${currSymbol}${Number(goal.currentAmount || 0).toLocaleString()}) will be removed.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Goal",
          style: "destructive",
          onPress: async () => {
            try {
              await apiRequest(`/savings/goals/${goal.id}/user/${userId}`, { method: "DELETE" });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              setSavingsGoals((prev) => prev.filter((g) => g.id !== goal.id));
              showAlert("Deleted", "Savings goal removed successfully.", undefined, "success");
              void fetchData(true);
            } catch (e: unknown) {
              const msg = e instanceof ApiError ? e.message : "Could not delete savings goal.";
              showAlert("Delete Failed", msg, undefined, "error");
            }
          },
        },
      ],
      "destructive"
    );
  };

  const handleBudgetEdit = (b: BudgetStatus) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({
      pathname: "/(tabs)/add-expense",
      params: {
        editType: "budget",
        editId: String(b.budgetId || b.categoryId),
        editCategoryId: String(b.categoryId),
        editAmount: String(b.limit ?? b.amount ?? ""),
        editPeriod: b.period || "MONTHLY",
        editIntervalDays: String(b.intervalDays || "30"),
      },
    });
  };

  const handleBudgetDelete = (b: BudgetStatus) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      "Delete Category Budget?",
      `Are you sure you want to remove the spending limit for ${b.categoryName}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Budget",
          style: "destructive",
          onPress: async () => {
            try {
              if (b.budgetId) {
                await apiRequest(`/expenses/budget/${b.budgetId}`, { method: "DELETE" });
              } else {
                await apiRequest(`/expenses/budget/user/${userId}/category/${b.categoryId}`, { method: "DELETE" });
              }
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              setBudgets((prev) => prev.filter((item) => (item.budgetId ? item.budgetId !== b.budgetId : item.categoryId !== b.categoryId)));
              showAlert("Budget Deleted", "Category spending cap removed successfully.", undefined, "success");
              void fetchData(true);
            } catch (e: unknown) {
              const msg = e instanceof ApiError ? e.message : "Could not delete category budget.";
              showAlert("Delete Failed", msg, undefined, "error");
            }
          },
        },
      ],
      "destructive"
    );
  };

  const rowActions = useRef({ press: handleTransactionPress, edit: handleTransactionEdit, remove: handleTransactionDelete });
  useEffect(() => {
    rowActions.current = { press: handleTransactionPress, edit: handleTransactionEdit, remove: handleTransactionDelete };
  });
  const onRowPress = useCallback((tx: UnifiedTxItem) => rowActions.current.press(tx), []);
  const onRowEdit = useCallback((tx: UnifiedTxItem) => rowActions.current.edit(tx), []);
  const onRowDelete = useCallback((tx: UnifiedTxItem) => rowActions.current.remove(tx), []);

  return {
    expenses,
    budgets,
    categories,
    subscriptions,
    incomes,
    savingsGoals,
    loans,
    setLoans,
    loanMetrics,
    setLoanMetrics,
    isLoading,
    refreshing,
    fetchError,
    partialError,
    unreadNotifications,
    cachedTime,
    deviceGap,
    fetchData,
    onRefresh,
    handleGoalEdit,
    handleGoalDelete,
    handleBudgetEdit,
    handleBudgetDelete,
    onRowPress,
    onRowEdit,
    onRowDelete,
  };
}
