import React from 'react';
import { RefreshControl, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../components/ThemedText';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import { useSubscriptionsController } from '../../hooks/useSubscriptionsController';
import { ensureColorContrast } from '../../constants/theme';
import { AmbientAura } from '../../components/AmbientAura';
import { EditSubscriptionModal } from '../../components/EditSubscriptionModal';
import { ThemeToggleBtn } from '../../components/ThemeToggleBtn';
import { OfflineBanner } from '../../components/OfflineBanner';
import { ImmersiveLoader } from '../../components/ImmersiveLoader';
import { SyncStatusRibbon } from '../../components/ui';
import { ThemedScrollView } from '../../components/ThemedScrollbar';
import { SubscriptionsKpiCards } from '../../components/subscriptions/SubscriptionsKpiCards';
import { SubscriptionsSegmentFilter } from '../../components/subscriptions/SubscriptionsSegmentFilter';
import { RecurringItemCard } from '../../components/subscriptions/RecurringItemCard';
import { QuickDepositModal } from '../../components/subscriptions/QuickDepositModal';
import { styles } from '../../components/subscriptions/subscriptionsScreenStyles';

/**
 * Subscriptions & Recurring commitments management screen.
 * Unifies Recurring Subscriptions (Expenses), Recurring Incomes (Inflows),
 * and Recurring Chit Funds / Deposits (Savings) into one comprehensive view.
 */
export default function SubscriptionsScreen() {
  const insets = useSafeAreaInsets();
  const { contentPadding, isAtLeastExpanded, isAtLeastLarge } = useWindowSizeClass();
  const {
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
  } = useSubscriptionsController();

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

  const hasLeftColumn =
    (showIncomes && recurringIncomes.length > 0) ||
    (showSavings && recurringSavings.length > 0);
  const hasRightColumn = showExpenses && subscriptions.length > 0;
  const useTwoColumnSplit = isAtLeastExpanded && hasLeftColumn && hasRightColumn;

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

        <SubscriptionsKpiCards
          monthlyIncomeTotal={monthlyIncomeTotal}
          monthlyExpenseTotal={monthlyExpenseTotal}
          monthlySavingsTotal={monthlySavingsTotal}
          netRecurringFlow={netRecurringFlow}
          currSym={currSym}
          isStealthMode={isStealthMode}
          colors={c}
        />

        <SubscriptionsSegmentFilter
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          totalCount={totalCommitmentCount}
          subscriptionsCount={subscriptions.length}
          incomesCount={recurringIncomes.length}
          savingsCount={recurringSavings.length}
          colors={c}
        />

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

        <View
          style={
            useTwoColumnSplit
              ? { flexDirection: 'row', alignItems: 'flex-start', gap: 20 }
              : undefined
          }
        >
          {hasLeftColumn && (
            <View style={useTwoColumnSplit ? { flex: 1, minWidth: 0 } : undefined}>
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
      </ThemedScrollView>

      <QuickDepositModal
        goal={depositModalGoal}
        onClose={() => setDepositModalGoal(null)}
        onDeposit={handleDepositSubmit}
        currSym={currSym}
        colors={c}
      />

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
