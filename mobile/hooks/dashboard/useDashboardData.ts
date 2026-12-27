/**
 * @file useDashboardData.ts
 * @description Data hydration, offline cache persistence, background event listeners,
 * and reminder scheduling for the primary Financial Dashboard screen (SRP).
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../../context/auth/AuthContext';
import { apiRequest, ApiError } from '../../services/api';
import { getCurrencySymbol } from '../../services/currency';
import {
  getDailyRemindersEnabled,
  scheduleDailyExpenseReminders,
  scheduleSmartReminders,
} from '../../services/notifications/alerts/notifications';
import { computeLoggingMomentum } from '../../utils/insights/loggingMomentum';
import { CAPTURED_TRANSACTIONS_EVENT } from '../../services/notifications/capture/notificationCapture';
import { BACKGROUND_LEDGER_SYNC_EVENT } from '../../services/backgroundDaemons';
import { SavingsGoalItem } from '../../components/dashboard/metrics/SavingsGoalsSection';
import { LoanAdjustment, LoanMetrics } from '../../services/loans';
import { captureVaultIfMissing, deviceCopyGap, preserveBeforeOverwrite } from '../../services/ledgerVault';
import { useDashboardActions } from './useDashboardActions';
import {
  BudgetStatus,
  Category,
  DashboardCachePayload,
  Expense,
  Income,
  Subscription,
  fetchDashboardLedgerSnapshot,
} from './dashboardDataTypes';

export type {
  Expense,
  BudgetStatus,
  Category,
  Income,
  Subscription,
  DashboardCachePayload,
} from './dashboardDataTypes';

/** Manages dashboard ledger state, AsyncStorage caching, live sync events, and CRUD mutations. */
export function useDashboardData() {
  const { userId, currency, refreshUserProfile } = useAuth();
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
  const [partialError, setPartialError] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [cachedTime, setCachedTime] = useState<string | null>(null);
  const [deviceGap, setDeviceGap] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      refreshUserProfile?.().catch(() => {});
      apiRequest<{ unreadCount?: number }>(`/notifications/user/${userId}?limit=1`)
        .then((inbox) => setUnreadNotifications(inbox?.unreadCount || 0))
        .catch(() => {});
    }, [userId, refreshUserProfile])
  );

  const CACHE_KEY = `expense_cache_v4_${userId}`;

  const saveCache = async (data: DashboardCachePayload) => {
    try {
      await preserveBeforeOverwrite(String(userId), data);
      await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), ...data }));
    } catch (e) {
      console.warn('[Dashboard] Could not save cache to AsyncStorage:', e);
    }
  };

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
      const { ledger, partialError: isPartial } = await fetchDashboardLedgerSnapshot(userId, signal, {
        categories,
        incomes,
        savingsGoals,
        loans,
      });
      if (signal.aborted) return;

      setExpenses(ledger.expenses);
      setBudgets(ledger.budgets);
      setCategories(ledger.categories);
      setSubscriptions(ledger.subscriptions);
      setIncomes(ledger.incomes);
      setSavingsGoals(ledger.savingsGoals);
      setLoans(ledger.loans || []);
      if (ledger.loanMetrics) setLoanMetrics(ledger.loanMetrics);
      setFetchError(null);
      setPartialError(isPartial);
      setCachedTime(null);

      void saveCache(ledger)
        .then(() => deviceCopyGap(String(userId), ledger))
        .then((gap) => {
          if (!signal.aborted) setDeviceGap(gap);
        })
        .catch(() => {});
    } catch (err: unknown) {
      if (signal.aborted) return;
      console.warn('[Dashboard] Error fetching dashboard data:', err);
      setFetchError(err instanceof ApiError ? err.message : 'Unable to synchronize with server.');
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        setIsLoading(false);
        setRefreshing(false);
      }
    }
  };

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

  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => {
      scheduleSmartReminders({ currency: currSymbol, subscriptions, incomes, goals: savingsGoals }).catch(() => {});
      const momentum = computeLoggingMomentum([
        ...expenses.map((e) => e.expenseDate),
        ...incomes.map((i) => i.incomeDate),
      ]);
      void getDailyRemindersEnabled()
        .then((enabled) => (enabled ? scheduleDailyExpenseReminders(momentum) : false))
        .catch(() => {});
    }, 0);
    return () => clearTimeout(timer);
  }, [isLoading, subscriptions, incomes, expenses, savingsGoals, currSymbol]);

  const onRefresh = () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void Promise.all([fetchData(true), refreshUserProfile?.().catch(() => {})]);
  };

  const actions = useDashboardActions({
    userId, currSymbol, fetchData, setExpenses, setIncomes,
    setSavingsGoals, setBudgets, setLoans, setLoanMetrics,
  });

  return {
    expenses, budgets, categories, subscriptions, incomes, savingsGoals,
    loans, setLoans, loanMetrics, setLoanMetrics,
    isLoading, refreshing, fetchError, partialError, unreadNotifications,
    cachedTime, deviceGap, fetchData, onRefresh,
    ...actions,
  };
}
