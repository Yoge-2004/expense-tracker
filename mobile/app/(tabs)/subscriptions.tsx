import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  DeviceEventEmitter,
} from 'react-native';
import { ThemedText as Text } from '../../components/ThemedText';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import { useAuth } from '../../context/AuthContext';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import { useIsFocused } from '@react-navigation/native';
import { useKeyboardShortcuts } from '../../hooks/useDesktopInteractions';
import { useAlert } from '../../context/AlertContext';
import { apiRequest, ApiError } from '../../services/api';
import { getCurrencySymbol } from '../../services/currency';
import { Colors, ensureColorContrast, radius } from '../../constants/theme';
import { AmbientAura } from '../../components/AmbientAura';
import { EditSubscriptionModal } from '../../components/EditSubscriptionModal';
import { ThemeToggleBtn } from '../../components/ThemeToggleBtn';
import { OfflineBanner } from '../../components/OfflineBanner';
import { ImmersiveLoader } from '../../components/ImmersiveLoader';
import { SyncStatusRibbon } from '../../components/ui';
import { BACKGROUND_LEDGER_SYNC_EVENT } from '../../services/backgroundDaemons';
import { ThemedScrollView } from '../../components/ThemedScrollbar';
import { toLocalDateString } from '../../utils/date';
import { dedupeCategories } from '../../utils/categories';

import {
  Subscription,
  RecurringIncome,
  RecurringSavingsGoal,
  Category,
  SubscriptionFilterTab,
  toMonthlyRate,
} from '../../components/subscriptions/subscriptionsTypes';
import { SubscriptionsKpiCards } from '../../components/subscriptions/SubscriptionsKpiCards';
import { SubscriptionsSegmentFilter } from '../../components/subscriptions/SubscriptionsSegmentFilter';
import { RecurringItemCard } from '../../components/subscriptions/RecurringItemCard';
import { QuickDepositModal } from '../../components/subscriptions/QuickDepositModal';

/**
 * Subscriptions & Recurring commitments management screen.
 * Unifies Recurring Subscriptions (Expenses), Recurring Incomes (Inflows),
 * and Recurring Chit Funds / Deposits (Savings) into one comprehensive view.
 */
export default function SubscriptionsScreen() {
  const { userId, theme, currency, isStealthMode, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const currSym = getCurrencySymbol(currency);
  const c = themeColors || Colors[theme];

  const {
    contentPadding,
    isAtLeastExpanded,
    isAtLeastLarge,
  } = useWindowSizeClass();

  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [recurringIncomes, setRecurringIncomes] = useState<RecurringIncome[]>([]);
  const [recurringSavings, setRecurringSavings] = useState<RecurringSavingsGoal[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Active commitment category filter
  const [activeTab, setActiveTab] = useState<SubscriptionFilterTab>('all');

  // Quick Deposit modal target for Chit / Savings
  const [depositModalGoal, setDepositModalGoal] = useState<RecurringSavingsGoal | null>(null);

  const fetchAbortRef = useRef<AbortController | null>(null);

  /**
   * Fetches recurring subscriptions, recurring incomes, and recurring savings goals
   * with AbortController cancellation so rapid tab switches never race.
   */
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

  const onRefresh = () => {
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    void fetchAllRecurringData();
  };

  /**
   * Deletes a recurring subscription.
   */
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
              await apiRequest(`/expenses/recurring/${sub.id}`, {
                method: 'DELETE',
              });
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

  /**
   * Deletes a recurring income stream.
   */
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
              await apiRequest(`/incomes/${inc.id}/user/${userId}`, {
                method: 'DELETE',
              });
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

  /**
   * Opens the edit form for a recurring income stream.
   */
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

  /**
   * Deletes a recurring chit plan or savings goal.
   */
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
              await apiRequest(`/savings/goals/${goal.id}/user/${userId}`, {
                method: 'DELETE',
              });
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

  /**
   * Opens the edit form for a recurring chit / savings plan.
   */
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

  /**
   * Quick deposit towards a Chit Fund or Recurring Savings Goal.
   */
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

  // Run-rate calculations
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
  const totalCommitmentCount = subscriptions.length + recurringIncomes.length + recurringSavings.length;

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

  if (isLoading && !refreshing && totalCommitmentCount === 0) {
    return (
      <ImmersiveLoader
        message="Loading Commitments & Subscriptions..."
        subMessage="Projecting recurring cash flow obligations"
        customColors={c}
        theme={theme}
      />
    );
  }

  // Offline Error State
  if (!isLoading && fetchError && totalCommitmentCount === 0) {
    return (
      <View style={[styles.errorWrapper, { backgroundColor: c.bg }]}>
        <AmbientAura />
        <View style={styles.errorCard}>
          <View style={[styles.errorIconBox, { backgroundColor: c.danger + '1A' }]}>
            <Ionicons name="cloud-offline-outline" size={38} color={c.danger} />
          </View>
          <Text display style={[styles.errorTitle, { color: c.text }]}>Unable to load commitments</Text>
          <Text style={[styles.errorDesc, { color: c.textMuted }]}>{fetchError}</Text>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => {
              setIsLoading(true);
              void fetchAllRecurringData();
            }}
            style={[styles.retryBtn, { backgroundColor: c.primary }]}
          >
            <Ionicons name="refresh" size={18} color={c.onPrimary} />
            <Text style={[styles.retryBtnText, { color: c.onPrimary }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const showExpenses = activeTab === 'all' || activeTab === 'expenses';
  const showIncomes = activeTab === 'all' || activeTab === 'incomes';
  const showSavings = activeTab === 'all' || activeTab === 'savings';

  return (
    <View style={[styles.screenWrapper, { backgroundColor: c.bg }]}>
      <AmbientAura />

      <ThemedScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 10, 48),
            maxWidth: isAtLeastLarge ? 1320 : 1100,
            width: '100%',
            alignSelf: 'center',
            paddingLeft: Math.max(contentPadding, insets.left),
            paddingRight: Math.max(contentPadding, insets.right),
            paddingBottom: Math.max(insets.bottom + 20, 36),
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={onRefresh}
            tintColor="transparent"
            colors={[c.primary]}
            progressBackgroundColor={c.cardTotalBg}
            progressViewOffset={Math.max(insets.top + 64, 104)}
          />
        }
      >
        <SyncStatusRibbon
          refreshing={refreshing}
          colors={c}
          label="Syncing commitments..."
          doneLabel="Up to date"
        />
        {fetchError ? (
          <OfflineBanner
            message={`Offline mode · ${fetchError}`}
            retrying={refreshing}
            onRetry={() => {
              setRefreshing(true);
              void fetchAllRecurringData();
            }}
          />
        ) : null}

        {/* Header Bar */}
        <View style={styles.header}>
          <View style={styles.headerTitleWrap}>
            <Text display style={[styles.pageTitle, { color: c.text }]}>Subscriptions</Text>
            <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
              {totalCommitmentCount} active recurring item{totalCommitmentCount === 1 ? '' : 's'}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push({ pathname: '/(tabs)/add-expense', params: { editId: '', editType: '' } })}
              style={[styles.addBtn, { backgroundColor: c.primary }]}
              accessibilityLabel="Add Commitment"
            >
              <Ionicons name="add" size={19} color={c.onPrimary} />
              <Text style={[styles.addBtnText, { color: c.onPrimary }]}>New</Text>
            </TouchableOpacity>
            <ThemeToggleBtn />
          </View>
        </View>

        {/* Tri-Domain Recurring Run-Rate KPI Banner */}
        <SubscriptionsKpiCards
          monthlyIncomeTotal={monthlyIncomeTotal}
          monthlyExpenseTotal={monthlyExpenseTotal}
          monthlySavingsTotal={monthlySavingsTotal}
          netRecurringFlow={netRecurringFlow}
          currSym={currSym}
          isStealthMode={isStealthMode}
          colors={c}
        />

        {/* Filter Segment Tabs */}
        <SubscriptionsSegmentFilter
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          totalCount={totalCommitmentCount}
          subscriptionsCount={subscriptions.length}
          incomesCount={recurringIncomes.length}
          savingsCount={recurringSavings.length}
          colors={c}
        />

        {/* Zero State if nothing matches current filter */}
        {totalCommitmentCount === 0 && (
          <View style={[styles.emptyCard, { backgroundColor: c.card }]}>
            <View style={[styles.emptyIconBox, { backgroundColor: c.cardTotalBg }]}>
              <Ionicons name="repeat-outline" size={28} color={ensureColorContrast(c.primary, c.cardTotalBg, 4.5)} />
            </View>
            <Text display style={[styles.emptyTitle, { color: c.text }]}>No recurring items yet</Text>
            <Text style={[styles.emptyDesc, { color: c.textMuted }]}>
              Track salaries, chits, recurring deposits, and subscriptions in one view.
            </Text>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push({ pathname: '/(tabs)/add-expense', params: { editId: '', editType: '' } })}
              style={[styles.emptyActionBtn, { backgroundColor: c.primary }]}
            >
              <Ionicons name="add" size={18} color={c.onPrimary} />
              <Text style={[styles.emptyActionBtnText, { color: c.onPrimary }]}>
                Add commitment
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {(() => {
          const hasLeftColumn =
            (showIncomes && recurringIncomes.length > 0) ||
            (showSavings && recurringSavings.length > 0);
          const hasRightColumn = showExpenses && subscriptions.length > 0;
          const useTwoColumnSplit = isAtLeastExpanded && hasLeftColumn && hasRightColumn;

          return (
            <View
              style={
                useTwoColumnSplit
                  ? { flexDirection: 'row', alignItems: 'flex-start', gap: 20 }
                  : undefined
              }
            >
              {hasLeftColumn && (
                <View style={useTwoColumnSplit ? { flex: 1, minWidth: 0 } : undefined}>
                  {/* SECTION: RECURRING INCOMES (INFLOWS) */}
                  {showIncomes && recurringIncomes.length > 0 && (
                    <View style={styles.sectionWrap}>
                      <View style={styles.sectionHeaderRow}>
                        <View style={styles.sectionBadgeWrap}>
                          <Ionicons name="arrow-down-circle-outline" size={16} color={ensureColorContrast(c.success, c.bg, 4.5)} />
                          <Text style={[styles.sectionTitle, { color: c.text }]}>Recurring income</Text>
                        </View>
                        <Text numeric style={[styles.sectionSubtitle, { color: ensureColorContrast(c.success, c.bg, 4.5) }]}>
                          {isStealthMode ? `+${currSym}••••••/mo` : `+${currSym}${monthlyIncomeTotal.toLocaleString()}/mo`}
                        </Text>
                      </View>

                      {recurringIncomes.map((inc) => (
                        <RecurringItemCard
                          key={`inc-${inc.id}`}
                          item={inc}
                          type="income"
                          currSym={currSym}
                          isStealthMode={isStealthMode}
                          colors={c}
                          onEdit={() => handleEditIncome(inc)}
                          onDelete={() => handleDeleteIncome(inc)}
                        />
                      ))}
                    </View>
                  )}

                  {/* SECTION: RECURRING CHITS & SAVINGS GOALS */}
                  {showSavings && recurringSavings.length > 0 && (
                    <View style={styles.sectionWrap}>
                      <View style={styles.sectionHeaderRow}>
                        <View style={styles.sectionBadgeWrap}>
                          <Ionicons name="shield-checkmark-outline" size={16} color={ensureColorContrast(c.warning, c.bg, 4.5)} />
                          <Text style={[styles.sectionTitle, { color: c.text }]}>Chits & deposits</Text>
                        </View>
                        <Text numeric style={[styles.sectionSubtitle, { color: ensureColorContrast(c.warning, c.bg, 4.5) }]}>
                          {isStealthMode ? `${currSym}••••••/mo` : `${currSym}${monthlySavingsTotal.toLocaleString()}/mo`}
                        </Text>
                      </View>

                      {recurringSavings.map((goal) => (
                        <RecurringItemCard
                          key={`sav-${goal.id}`}
                          item={goal}
                          type="savings"
                          currSym={currSym}
                          isStealthMode={isStealthMode}
                          colors={c}
                          onEdit={() => handleEditSavingsGoal(goal)}
                          onDelete={() => handleDeleteSavingsGoal(goal)}
                          onDeposit={(g) => setDepositModalGoal(g)}
                        />
                      ))}
                    </View>
                  )}
                </View>
              )}

              {hasRightColumn && (
                <View style={useTwoColumnSplit ? { flex: 1, minWidth: 0 } : undefined}>
                  {/* SECTION: EXPENSE SUBSCRIPTIONS (OUTFLOWS) */}
                  <View style={styles.sectionWrap}>
                    <View style={styles.sectionHeaderRow}>
                      <View style={styles.sectionBadgeWrap}>
                        <Ionicons name="repeat" size={16} color={ensureColorContrast(c.danger, c.bg, 4.5)} />
                        <Text style={[styles.sectionTitle, { color: c.text }]}>Subscriptions</Text>
                      </View>
                      <Text numeric style={[styles.sectionSubtitle, { color: ensureColorContrast(c.danger, c.bg, 4.5) }]}>
                        {isStealthMode ? `-${currSym}••••••/mo` : `-${currSym}${monthlyExpenseTotal.toLocaleString()}/mo`}
                      </Text>
                    </View>

                    {subscriptions.map((sub) => (
                      <RecurringItemCard
                        key={`sub-${sub.id}`}
                        item={sub}
                        type="expense"
                        currSym={currSym}
                        isStealthMode={isStealthMode}
                        colors={c}
                        onEdit={() => setEditingSub(sub)}
                        onDelete={() => handleDeleteSubscription(sub)}
                      />
                    ))}
                  </View>
                </View>
              )}
            </View>
          );
        })()}
      </ThemedScrollView>

      {/* Quick Deposit Modal for Chit / Savings */}
      <QuickDepositModal
        goal={depositModalGoal}
        onClose={() => setDepositModalGoal(null)}
        onDeposit={handleDepositSubmit}
        currSym={currSym}
        colors={c}
      />

      {/* Edit Subscription Modal */}
      <EditSubscriptionModal
        visible={!!editingSub}
        subscription={editingSub}
        categories={categories}
        onClose={() => setEditingSub(null)}
        onUpdated={() => void fetchAllRecurringData()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenWrapper: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  errorWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorCard: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    padding: 24,
  },
  errorIconBox: {
    width: 68,
    height: 68,
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  errorDesc: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: radius.pill,
  },
  retryBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitleWrap: {
    flex: 1,
    paddingRight: 10,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pageTitle: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  pageSubtitle: {
    fontSize: 13.5,
    marginTop: 2,
    fontWeight: '500',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 15,
    paddingVertical: 9,
    minHeight: 40,
    borderRadius: radius.pill,
  },
  addBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  sectionWrap: {
    marginBottom: 22,
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  sectionBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  emptyCard: {
    borderRadius: radius.xl,
    padding: 32,
    alignItems: 'center',
    marginVertical: 16,
  },
  emptyIconBox: {
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 8,
  },
  emptyDesc: {
    fontSize: 13.5,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
    maxWidth: 300,
  },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 46,
    borderRadius: radius.pill,
  },
  emptyActionBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
