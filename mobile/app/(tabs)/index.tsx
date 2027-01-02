/**
 * @file index.tsx
 * @description Primary Financial Dashboard screen.
 * Delegates hydration to `useDashboardData`, derivations to `useDashboardViewModel`,
 * and segment views to dedicated tab components (SRP, <= 250 LOC).
 */

import React, { useState, useCallback, useEffect, useMemo, startTransition } from 'react';
import { DeviceEventEmitter, View, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScreenFocused } from '../../hooks/useScreenFocused';
import { useRouter, type Href } from 'expo-router';

import { ThemedScrollView } from '../../components/primitives/ThemedScrollbar';
import { useAuth } from '../../context/auth/AuthContext';
import { useAlert } from '../../context/alert/AlertContext';
import { TOUR_SEGMENT_EVENT, useAppTourContext } from '../../context/onboarding/AppTourContext';
import { useWindowSizeClass } from '../../hooks/desktop/useWindowSizeClass';
import { emitDesktopEvent, useKeyboardShortcuts } from '../../hooks/desktop/useDesktopInteractions';
import { useDashboardData } from '../../hooks/dashboard/useDashboardData';
import { useDashboardViewModel } from '../../hooks/dashboard/useDashboardViewModel';
import { getCurrencySymbol } from '../../services/currency';
import { Colors } from '../../constants/theme';
import { AmbientAura } from '../../components/primitives/AmbientAura';
import { StaggeredView } from '../../components/primitives/StaggeredView';
import type { InsightTab } from '../../components/insights/metrics/types';
import { DatePresetType } from '../../components/categories/CategoryPillsBar';
import { ExportImportModal } from '../../components/export/ExportImportModal';
import { HelpGuideModal } from '../../components/help/HelpGuideModal';
import { DashboardHeader } from '../../components/dashboard/DashboardHeader';
import { DashboardSegmentSwitcher, DashboardSegment } from '../../components/dashboard/DashboardSegmentSwitcher';
import { AnimatedTabPanel } from '../../components/primitives/AnimatedUnderlineTabs';
import { DashboardMetricsMatrix } from '../../components/dashboard/metrics/DashboardMetricsMatrix';
import { DashboardLedger } from '../../components/dashboard/ledger/DashboardLedger';
import { DashboardAnalyticsTab } from '../../components/dashboard/metrics/DashboardAnalyticsTab';
import { DashboardGoalsTab } from '../../components/dashboard/metrics/DashboardGoalsTab';
import { DashboardErrorState, DeviceGapRestoreBanner } from '../../components/dashboard/DashboardStatusBanners';
import { dashboardStyles as styles } from '../../components/dashboard/dashboardStyles';
import { OfflineBanner } from '../../components/OfflineBanner';
import { CapturePermissionBanner } from '../../components/dashboard/CapturePermissionBanner';
import { DashboardSkeleton, SyncStatusRibbon } from '../../components/ui';

/** Main dashboard screen component. */
export default function DashboardScreen() {
  const { userId, userName, theme, currency, profilePicture, isStealthMode, toggleStealthMode, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const tour = useAppTourContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const currSymbol = getCurrencySymbol(currency);
  const c = themeColors || Colors[theme];
  const {
    contentWidth: viewportContentWidth,
    contentPadding: containerPad,
    isAtLeastMedium: isLargeScreen,
    isAtLeastExpanded,
    isAtLeastLarge,
  } = useWindowSizeClass();

  const maxContainerWidth = isAtLeastLarge ? 1360 : 1180;
  const effectiveWidth = Math.max(280, Math.min(viewportContentWidth, maxContainerWidth) - containerPad * 2);
  const matrixCardWidth = isLargeScreen ? (effectiveWidth - 3 * 12) / 4 : (effectiveWidth - 10) / 2;

  const [activeSegment, setActiveSegment] = useState<DashboardSegment>('overview');
  const isScreenFocused = useScreenFocused();
  const [analyticsTab, setAnalyticsTab] = useState<InsightTab>('ai');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [datePreset, setDatePreset] = useState<DatePresetType>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortOption, setSortOption] = useState<'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'>('date-desc');
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [helpGuideVisible, setHelpGuideVisible] = useState(false);
  const [ledgerTab, setLedgerTab] = useState<'all' | 'expenses' | 'incomes'>('all');

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(TOUR_SEGMENT_EVENT, (ev: { segment?: DashboardSegment }) => {
      if (ev?.segment) setActiveSegment(ev.segment);
    });
    return () => sub.remove();
  }, []);

  const data = useDashboardData();
  const vm = useDashboardViewModel({
    expenses: data.expenses, incomes: data.incomes, budgets: data.budgets, subscriptions: data.subscriptions,
    searchQuery, selectedCategory, datePreset, startDate, endDate, sortOption, ledgerTab, theme,
  });

  const handleSearch = useCallback((query: string) => startTransition(() => setSearchQuery(query)), []);
  const focusSearch = useCallback(() => {
    setActiveSegment('overview');
    setTimeout(() => emitDesktopEvent('focus-search'), 40);
  }, []);

  const dashboardShortcuts = useMemo(
    () => [
      { key: '/', shift: false, handler: focusSearch },
      { key: 'k', mod: true, allowInInput: true, handler: focusSearch },
      { key: '1', handler: () => setActiveSegment('overview') },
      { key: '2', handler: () => setActiveSegment('analytics') },
      { key: '3', handler: () => setActiveSegment('goals') },
      { key: 'r', handler: () => data.onRefresh() },
      { key: 'e', handler: () => setExportModalVisible(true) },
      { key: 'h', handler: () => setHelpGuideVisible(true) },
    ],
    [data.onRefresh, focusSearch]
  );

  useKeyboardShortcuts(dashboardShortcuts, isScreenFocused);

  const hasAnyData =
    data.expenses.length > 0 ||
    data.incomes.length > 0 ||
    data.budgets.length > 0 ||
    data.savingsGoals.length > 0;
  if (!data.isLoading && data.fetchError && !hasAnyData) {
    return <DashboardErrorState colors={c} errorMessage={data.fetchError} onRetry={() => data.fetchData(false)} />;
  }
  if (data.isLoading && !data.refreshing && !hasAnyData) {
    return <DashboardSkeleton colors={c} paddingTop={Math.max(insets.top + 10, 48)} paddingHorizontal={containerPad} />;
  }

  return (
    <View style={[styles.screenWrapper, { backgroundColor: c.bg }]}>
      <AmbientAura />
      <ThemedScrollView
        hideScrollbar={true}
        style={styles.scrollView}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 10, 48), maxWidth: maxContainerWidth, width: '100%', alignSelf: 'center',
            paddingLeft: Math.max(containerPad, insets.left), paddingRight: Math.max(containerPad, insets.right),
            paddingBottom: Math.max(insets.bottom + 24, 28),
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={data.refreshing} onRefresh={data.onRefresh} tintColor={c.primary} colors={[c.primary]}
            progressBackgroundColor={c.cardTotalBg} progressViewOffset={Math.max(insets.top + 68, 108)}
          />
        }
      >
        <DashboardHeader
          userName={userName} profilePicture={profilePicture} unreadNotifications={data.unreadNotifications}
          isStealthMode={isStealthMode} toggleStealthMode={toggleStealthMode}
          onOpenExportModal={() => setExportModalVisible(true)} onPressHelp={() => setHelpGuideVisible(true)}
          onPressProfile={() => router.push('/(tabs)/profile' as Href)}
          onPressNotifications={() => router.push('/notifications' as Href)} colors={c} theme={theme}
        />

        <SyncStatusRibbon refreshing={data.refreshing} colors={c} label="Syncing ledger..." doneLabel="Ledger updated" />

        {(data.fetchError || data.partialError) && hasAnyData && (
          <OfflineBanner
            message={data.fetchError ? `Offline mode${data.cachedTime ? ` · Cached at ${data.cachedTime}` : ''}` : "Some data couldn't be refreshed"}
            onRetry={() => data.fetchData(true)} retrying={data.refreshing} style={{ marginHorizontal: 16 }}
          />
        )}

        <DeviceGapRestoreBanner colors={c} deviceGap={data.deviceGap} onPressRestore={() => setExportModalVisible(true)} />

        <DashboardSegmentSwitcher
          activeSegment={activeSegment} onSelectSegment={setActiveSegment} colors={c} theme={theme}
          goalsCount={data.savingsGoals.length} loansCount={data.loans.length}
        />

        <AnimatedTabPanel tabKey={activeSegment} tabIndex={['overview', 'analytics', 'goals'].indexOf(activeSegment)}>
          {activeSegment === 'overview' && (
            <>
              <DashboardMetricsMatrix
                colors={c} theme={theme} currSymbol={currSymbol} isStealthMode={isStealthMode}
                isLargeScreen={isLargeScreen} matrixCardWidth={matrixCardWidth}
                monthlyNet={vm.currentMonthNet} monthlyInflow={vm.currentMonthInflow} monthlyOutflow={vm.currentMonthSpent}
                allTimeNet={vm.netCashFlow} totalIncome={vm.totalIncome} totalSpent={vm.totalSpent}
                safeDailySpend={vm.safeDailySpend} noSpendStreak={vm.noSpendStreak}
                currentDay={vm.currentDay} daysInMonth={vm.daysInMonth} dailyBurn={vm.dailyBurn}
                monthEndForecast={vm.monthEndForecast} highestCatName={vm.highestCatName} highestCatAmt={vm.highestCatAmt}
                monthlyTopCatName={vm.monthlyTopCatName} monthlyTopCatAmt={vm.monthlyTopCatAmt}
                recentDailySpends={vm.recentDailySpends} dailyTrendPoints={vm.dailyTrendPoints} allTimeTrendPoints={vm.allTimeTrendPoints}
                onPressTopCategory={(catName) => { setLedgerTab('expenses'); setSelectedCategory(catName); }}
                onPressAnalytics={() => setActiveSegment('analytics')}
              />
              <CapturePermissionBanner colors={c} />
              <StaggeredView delay={80} direction="up">
                <DashboardLedger
                  colors={c} theme={theme} currSymbol={currSymbol} isStealthMode={isStealthMode}
                  categories={data.categories} selectedCategory={selectedCategory} onSelectCategory={setSelectedCategory}
                  datePreset={datePreset} onSelectDatePreset={setDatePreset}
                  startDate={startDate} onStartDateChange={setStartDate} endDate={endDate} onEndDateChange={setEndDate}
                  ledgerTab={ledgerTab} setLedgerTab={setLedgerTab}
                  filteredExpensesCount={vm.filteredExpenses.length} filteredIncomesCount={vm.filteredIncomes.length}
                  unifiedTransactions={vm.unifiedTransactions} onSearch={handleSearch} searchQuery={searchQuery}
                  sortOption={sortOption} setSortOption={setSortOption}
                  onRowPress={data.onRowPress} onRowEdit={data.onRowEdit} onRowDelete={data.onRowDelete}
                  isLoading={data.isLoading} isRefreshing={data.refreshing} onOpenHelpGuide={() => setHelpGuideVisible(true)}
                />
              </StaggeredView>
            </>
          )}

          {activeSegment === 'analytics' && (
            <DashboardAnalyticsTab
              colors={c} expenses={vm.dashboardExpenses} budgets={data.budgets} incomes={data.incomes}
              savingsGoals={data.savingsGoals} analyticsTab={analyticsTab} onSelectAnalyticsTab={setAnalyticsTab}
              isAtLeastExpanded={isAtLeastExpanded} onEditBudget={data.handleBudgetEdit} onDeleteBudget={data.handleBudgetDelete}
            />
          )}

          {activeSegment === 'goals' && (
            <DashboardGoalsTab
              userId={userId} colors={c} theme={theme} currSymbol={currSymbol} isStealthMode={isStealthMode}
              isLargeScreen={isLargeScreen} isAtLeastExpanded={isAtLeastExpanded}
              savingsGoals={data.savingsGoals} loans={data.loans} loanMetrics={data.loanMetrics} expenses={data.expenses}
              setLoans={data.setLoans} setLoanMetrics={data.setLoanMetrics}
              onEditGoal={data.handleGoalEdit} onDeleteGoal={data.handleGoalDelete} showAlert={showAlert}
            />
          )}
        </AnimatedTabPanel>
        <View style={{ height: 40 }} />
      </ThemedScrollView>

      <ExportImportModal visible={exportModalVisible} expenses={data.expenses} onClose={() => setExportModalVisible(false)} onDataImported={() => data.fetchData(true)} />
      <HelpGuideModal
        visible={helpGuideVisible}
        onClose={() => setHelpGuideVisible(false)}
        onStartTour={tour ? () => { setHelpGuideVisible(false); tour.startTour(); } : undefined}
      />
    </View>
  );
}
