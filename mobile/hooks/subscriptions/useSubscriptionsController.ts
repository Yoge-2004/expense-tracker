/**
 * @file useSubscriptionsController.ts
 * @description Stateful controller hook for the Subscriptions & Recurring Commitments screen:
 * fetches recurring expenses, incomes, and savings goals with AbortController cancellation,
 * computes monthly run-rates, and composes mutation handlers and keyboard shortcuts.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useScreenFocused } from '../useScreenFocused';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../context/auth/AuthContext';
import { useAlert } from '../../context/alert/AlertContext';
import { useKeyboardShortcuts } from '../desktop/useDesktopInteractions';
import { apiRequest, ApiError } from '../../services/api';
import { getCurrencySymbol } from '../../services/currency';
import { Colors } from '../../constants/theme';
import { BACKGROUND_LEDGER_SYNC_EVENT } from '../../services/backgroundDaemons';
import { dedupeCategories } from '../../utils/categories';
import {
  Category,
  RecurringIncome,
  RecurringSavingsGoal,
  Subscription,
  SubscriptionFilterTab,
  toMonthlyRate,
} from '../../components/subscriptions/subscriptionsTypes';
import { createSubscriptionMutations } from './useSubscriptionMutations';

export function useSubscriptionsController() {
  const { userId, theme, currency, isStealthMode, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const currSym = getCurrencySymbol(currency);
  const c = themeColors || Colors[theme];

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [recurringIncomes, setRecurringIncomes] = useState<RecurringIncome[]>([]);
  const [recurringSavings, setRecurringSavings] = useState<RecurringSavingsGoal[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<SubscriptionFilterTab>('all');
  const [depositModalGoal, setDepositModalGoal] = useState<RecurringSavingsGoal | null>(null);

  const fetchAbortRef = useRef<AbortController | null>(null);

  const fetchAllRecurringData = async () => {
    if (!userId) {
      setIsLoading(false);
      setRefreshing(false);
      return;
    }
    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;
    const { signal } = controller;

    try {
      const [subsRes, globalCatsRes, userCatsRes, incomesRes, savingsRes] = await Promise.allSettled([
        apiRequest<Subscription[]>(`/expenses/recurring/user/${userId}`, { signal }),
        apiRequest<Category[]>(`/categories/global`, { signal }),
        apiRequest<Category[]>(`/categories/user/${userId}`, { signal }),
        apiRequest<RecurringIncome[]>(`/incomes/user/${userId}`, { signal }),
        apiRequest<RecurringSavingsGoal[]>(`/savings/goals/user/${userId}`, { signal }),
      ]);
      if (signal.aborted) return;

      if (subsRes.status === 'fulfilled') {
        setSubscriptions(Array.isArray(subsRes.value) ? subsRes.value : []);
      }

      if (incomesRes.status === 'fulfilled') {
        const allIncomes = Array.isArray(incomesRes.value) ? incomesRes.value : [];
        setRecurringIncomes(
          allIncomes.filter(
            (i) =>
              i.isRecurring === true ||
              (i as RecurringIncome & { recurring?: boolean }).recurring === true
          )
        );
      }

      if (savingsRes.status === 'fulfilled') {
        const allSavings = Array.isArray(savingsRes.value) ? savingsRes.value : [];
        setRecurringSavings(
          allSavings.filter(
            (s) =>
              s.isRecurring === true ||
              (s as RecurringSavingsGoal & { recurring?: boolean }).recurring === true ||
              (s.recurringAmount != null && Number(s.recurringAmount) > 0)
          )
        );
      }

      if (globalCatsRes.status === 'fulfilled' || userCatsRes.status === 'fulfilled') {
        const merged = [
          ...(globalCatsRes.status === 'fulfilled' && Array.isArray(globalCatsRes.value) ? globalCatsRes.value : []),
          ...(userCatsRes.status === 'fulfilled' && Array.isArray(userCatsRes.value) ? userCatsRes.value : []),
        ];
        setCategories(dedupeCategories(merged));
      }

      const failedCore = [subsRes, incomesRes, savingsRes].filter(
        (r): r is PromiseRejectedResult => r.status === 'rejected'
      );
      if (failedCore.length === 3) {
        const firstErr = failedCore[0].reason;
        setFetchError(
          firstErr instanceof ApiError ? firstErr.message : 'Could not synchronize recurring commitments.'
        );
      } else if (failedCore.length > 0) {
        setFetchError('Some recurring commitments could not be refreshed.');
      } else {
        setFetchError(null);
      }
    } catch (e: unknown) {
      if (signal.aborted) return;
      console.warn('[SubscriptionsScreen] Failed to load recurring commitments:', e);
      setFetchError(e instanceof ApiError ? e.message : 'Could not synchronize recurring commitments.');
    } finally {
      if (fetchAbortRef.current === controller) {
        fetchAbortRef.current = null;
        setIsLoading(false);
        setRefreshing(false);
      }
    }
  };

  const fetchAllRecurringDataRef = useRef(fetchAllRecurringData);
  useEffect(() => {
    fetchAllRecurringDataRef.current = fetchAllRecurringData;
  });

  useFocusEffect(
    useCallback(() => {
      void fetchAllRecurringDataRef.current();
    }, [])
  );

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(BACKGROUND_LEDGER_SYNC_EVENT, () => {
      void fetchAllRecurringDataRef.current();
    });
    return () => {
      sub.remove();
      fetchAbortRef.current?.abort();
    };
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void fetchAllRecurringDataRef.current();
  }, []);

  const mutations = createSubscriptionMutations({
    userId,
    currSym,
    router,
    showAlert,
    subscriptions,
    setSubscriptions,
    recurringIncomes,
    setRecurringIncomes,
    recurringSavings,
    setRecurringSavings,
    setDepositModalGoal,
    refreshAll: fetchAllRecurringData,
  });

  const monthlyExpenseTotal = subscriptions.reduce(
    (sum, s) => sum + toMonthlyRate(s.amount, s.frequency, s.intervalDays),
    0
  );
  const monthlyIncomeTotal = recurringIncomes.reduce(
    (sum, i) => sum + toMonthlyRate(i.amount, i.frequency, i.intervalDays),
    0
  );
  const monthlySavingsTotal = recurringSavings.reduce(
    (sum, s) => sum + toMonthlyRate(s.recurringAmount, s.frequency, s.intervalDays),
    0
  );
  const netRecurringFlow = monthlyIncomeTotal - (monthlyExpenseTotal + monthlySavingsTotal);
  const totalCommitmentCount =
    subscriptions.length + recurringIncomes.length + recurringSavings.length;

  const isScreenFocused = useScreenFocused();
  const subscriptionShortcuts = useMemo(
    () => [
      { key: '1', handler: () => setActiveTab('all') },
      { key: '2', handler: () => setActiveTab('expenses') },
      { key: '3', handler: () => setActiveTab('incomes') },
      { key: '4', handler: () => setActiveTab('savings') },
      { key: 'r', handler: () => onRefresh() },
    ],
    [onRefresh]
  );
  useKeyboardShortcuts(subscriptionShortcuts, isScreenFocused);

  return {
    theme,
    c,
    currSym,
    isStealthMode,
    router,
    subscriptions,
    recurringIncomes,
    recurringSavings,
    categories,
    isLoading,
    setIsLoading,
    refreshing,
    setRefreshing,
    editingSub,
    setEditingSub,
    fetchError,
    activeTab,
    setActiveTab,
    depositModalGoal,
    setDepositModalGoal,
    monthlyExpenseTotal,
    monthlyIncomeTotal,
    monthlySavingsTotal,
    netRecurringFlow,
    totalCommitmentCount,
    fetchAllRecurringData,
    onRefresh,
    ...mutations,
  };
}
