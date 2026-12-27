import React from 'react';
import { RefreshControl, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../components/primitives/ThemedText';
import { useWindowSizeClass } from '../../hooks/desktop/useWindowSizeClass';
import { useSubscriptionsController } from '../../hooks/subscriptions/useSubscriptionsController';
import { AmbientAura } from '../../components/primitives/AmbientAura';
import { EditSubscriptionModal } from '../../components/subscriptions/EditSubscriptionModal';
import { OfflineBanner } from '../../components/OfflineBanner';
import { ImmersiveLoader } from '../../components/ImmersiveLoader';
import { SyncStatusRibbon } from '../../components/ui';
import { ThemedScrollView } from '../../components/primitives/ThemedScrollbar';
import { SubscriptionsKpiCards } from '../../components/subscriptions/SubscriptionsKpiCards';
import { SubscriptionsSegmentFilter } from '../../components/subscriptions/SubscriptionsSegmentFilter';
import { SubscriptionsCommitmentLists } from '../../components/subscriptions/SubscriptionsCommitmentLists';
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
        message="Loading recurring items..."
        subMessage="Checking your upcoming payments and inflows"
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
            accessibilityRole="button"
            accessibilityLabel="Retry loading recurring items"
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

  const navigateToAdd = () =>
    router.push({ pathname: '/(tabs)/add-expense', params: { editId: '', editType: '', editIsRecurring: 'true' } });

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
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={c.primary}
            colors={[c.primary]}
            progressBackgroundColor={c.cardTotalBg}
            progressViewOffset={Math.max(insets.top + 64, 104)}
          />
        }
      >
        <SyncStatusRibbon refreshing={refreshing} colors={c} label="Syncing commitments..." doneLabel="Up to date" />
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
            <Text display style={[styles.pageTitle, { color: c.text }]}>Recurring</Text>
            <Text style={[styles.pageSubtitle, { color: c.textMuted }]}>
              {totalCommitmentCount} active recurring item{totalCommitmentCount === 1 ? '' : 's'}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={navigateToAdd}
              style={[styles.addBtn, { backgroundColor: c.primary }]}
              accessibilityRole="button"
              accessibilityLabel="Add Commitment"
            >
              <Ionicons name="add" size={19} color={c.onPrimary} />
              <Text style={[styles.addBtnText, { color: c.onPrimary }]}>New</Text>
            </TouchableOpacity>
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

        <SubscriptionsCommitmentLists
          colors={c}
          currSym={currSym}
          isStealthMode={isStealthMode}
          isAtLeastExpanded={isAtLeastExpanded}
          activeTab={activeTab}
          totalCommitmentCount={totalCommitmentCount}
          subscriptions={subscriptions}
          recurringIncomes={recurringIncomes}
          recurringSavings={recurringSavings}
          monthlyIncomeTotal={monthlyIncomeTotal}
          monthlySavingsTotal={monthlySavingsTotal}
          monthlyExpenseTotal={monthlyExpenseTotal}
          onAddCommitment={navigateToAdd}
          onEditIncome={handleEditIncome}
          onDeleteIncome={handleDeleteIncome}
          onEditSavingsGoal={handleEditSavingsGoal}
          onDeleteSavingsGoal={handleDeleteSavingsGoal}
          onDepositSavingsGoal={setDepositModalGoal}
          onEditSubscription={setEditingSub}
          onDeleteSubscription={handleDeleteSubscription}
        />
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
