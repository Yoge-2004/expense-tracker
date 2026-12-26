/**
 * @file useSubscriptionsController.ts
 * @description Stateful controller hook for the Subscriptions & Recurring Commitments screen:
 * fetches recurring expenses, incomes, and savings goals with AbortController cancellation,
 * computes monthly run-rates, and handles delete/edit/deposit actions and keyboard shortcuts.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useIsFocused } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { useKeyboardShortcuts } from './useDesktopInteractions';
import { apiRequest, ApiError } from '../services/api';
import { getCurrencySymbol } from '../services/currency';
import { Colors } from '../constants/theme';
import { BACKGROUND_LEDGER_SYNC_EVENT } from '../services/backgroundDaemons';
import { toLocalDateString } from '../utils/date';
import { dedupeCategories } from '../utils/categories';
import {
  Category,
  RecurringIncome,
  RecurringSavingsGoal,
  Subscription,
  SubscriptionFilterTab,
  toMonthlyRate,
} from '../components/subscriptions/subscriptionsTypes';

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
        const recIncomes = allIncomes.filter(
          (i) =>
            i.isRecurring === true ||
            (i as RecurringIncome & { recurring?: boolean }).recurring === true
        );
        setRecurringIncomes(recIncomes);
      }

      if (savingsRes.status === 'fulfilled') {
        const allSavings = Array.isArray(savingsRes.value) ? savingsRes.value : [];
        const recSavings = allSavings.filter(
          (s) =>
            s.isRecurring === true ||
            (s as RecurringSavingsGoal & { recurring?: boolean }).recurring === true ||
            (s.recurringAmount != null && Number(s.recurringAmount) > 0)
        );
        setRecurringSavings(recSavings);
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
      const isApiErr = e instanceof ApiError;
      setFetchError(isApiErr ? e.message : 'Could not synchronize recurring commitments.');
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

  const handleDeleteSubscription = (sub: Subscription) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Cancel Subscription?',
      `Are you sure you want to stop tracking "${sub.description}"? Past transactions won't be deleted.`,
      [
        { text: 'Keep It', style: 'cancel' },
        {
          text: 'Cancel Plan',
          style: 'destructive',
          onPress: async () => {
            const snapshot = subscriptions;
            setSubscriptions((prev) => prev.filter((s) => s.id !== sub.id));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            try {
              await apiRequest(`/expenses/recurring/${sub.id}`, { method: 'DELETE' });
            } catch (e: unknown) {
              setSubscriptions(snapshot);
              const msg = e instanceof ApiError ? e.message : 'Could not delete subscription.';
              showAlert('Cancellation Error', msg);
            }
          },
        },
      ]
    );
  };

  const handleDeleteIncome = (inc: RecurringIncome) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Delete Recurring Income?',
      `Are you sure you want to remove recurring income "${inc.source}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Inflow',
          style: 'destructive',
          onPress: async () => {
            const snapshot = recurringIncomes;
            setRecurringIncomes((prev) => prev.filter((i) => i.id !== inc.id));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            try {
              await apiRequest(`/incomes/${inc.id}/user/${userId}`, { method: 'DELETE' });
            } catch (e: unknown) {
              setRecurringIncomes(snapshot);
              const msg = e instanceof ApiError ? e.message : 'Could not delete income stream.';
              showAlert('Delete Error', msg, undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  const handleEditIncome = (inc: RecurringIncome) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({
      pathname: '/(tabs)/add-expense',
      params: {
        editType: 'income',
        editId: String(inc.id),
        editSource: inc.source,
        editAmount: String(inc.amount),
        editDate: inc.incomeDate || toLocalDateString(),
        editDescription: inc.description || '',
        editIsRecurring: 'true',
        editFrequency: inc.frequency || 'MONTHLY',
        editIntervalDays: String(inc.intervalDays || '1'),
        editKind: inc.kind || '',
        editCountsToward: inc.countsTowardMonth || '',
        editReimbursedCategoryId: inc.reimbursedCategoryId != null ? String(inc.reimbursedCategoryId) : '',
      },
    });
  };

  const handleDeleteSavingsGoal = (goal: RecurringSavingsGoal) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Delete Chit / Savings Plan?',
      `Are you sure you want to remove "${goal.name}"? Accumulated progress will be cleared.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Plan',
          style: 'destructive',
          onPress: async () => {
            const snapshot = recurringSavings;
            setRecurringSavings((prev) => prev.filter((g) => g.id !== goal.id));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            try {
              await apiRequest(`/savings/goals/${goal.id}/user/${userId}`, { method: 'DELETE' });
            } catch (e: unknown) {
              setRecurringSavings(snapshot);
              const msg = e instanceof ApiError ? e.message : 'Could not delete savings goal.';
              showAlert('Delete Error', msg, undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  const handleEditSavingsGoal = (goal: RecurringSavingsGoal) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({
      pathname: '/(tabs)/add-expense',
      params: {
        editType: 'savings',
        editId: String(goal.id),
        editName: goal.name,
        editTargetAmount: String(goal.targetAmount),
        editCurrentAmount: String(goal.currentAmount),
        editTargetDate: goal.targetDate || '',
        editIsRecurring: String(goal.isRecurring !== false),
        editRecurringAmount: String(goal.recurringAmount || ''),
        editFrequency: goal.frequency || 'MONTHLY',
        editIntervalDays: String(goal.intervalDays || '30'),
      },
    });
  };

  const handleDepositSubmit = async (goal: RecurringSavingsGoal, amount: number) => {
    try {
      await apiRequest(`/savings/goals/${goal.id}/deposit/user/${userId}?amount=${amount}`, {
        method: 'POST',
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert(
        'Installment Deposited',
        `Successfully contributed ${currSym}${amount.toLocaleString()} to ${goal.name}.`,
        undefined,
        'success'
      );
      setDepositModalGoal(null);
      void fetchAllRecurringData();
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not record installment deposit.';
      showAlert('Deposit Failed', msg, undefined, 'error');
      throw e;
    }
  };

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

  const isScreenFocused = useIsFocused();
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
    handleDeleteSubscription,
    handleDeleteIncome,
    handleEditIncome,
    handleDeleteSavingsGoal,
    handleEditSavingsGoal,
    handleDepositSubmit,
  };
}
