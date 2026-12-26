/**
 * @file index.tsx
 * @description Primary Financial Dashboard screen.
 * Delegates ledger hydration/CRUD to `useDashboardData` and memoized filtering/KPI
 * derivations to `useDashboardViewModel`, keeping this screen focused on layout,
 * UI filter state, keyboard shortcuts, and visual orchestration (SRP).
 */

import React, { useState, useCallback, useMemo, startTransition } from 'react';
import {
  View,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { ThemedText as Text } from '../../components/ThemedText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedScrollView } from '../../components/ThemedScrollbar';
import { useAuth } from '../../context/AuthContext';
import { useAlert } from '../../context/AlertContext';
import { useWindowSizeClass } from '../../hooks/useWindowSizeClass';
import { useIsFocused } from '@react-navigation/native';
import { emitDesktopEvent, useKeyboardShortcuts } from '../../hooks/useDesktopInteractions';
import { useDashboardData } from '../../hooks/useDashboardData';
import { useDashboardViewModel } from '../../hooks/useDashboardViewModel';
import { getCurrencySymbol } from '../../services/currency';
import { Colors } from '../../constants/theme';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';

import { AmbientAura } from '../../components/AmbientAura';
import { StaggeredView } from '../../components/StaggeredView';
import { InsightCards } from '../../components/InsightCards';
import type { InsightTab } from '../../components/insights/types';
import {
  CategoryDonutChart,
  SpendTrendChart,
  RecurringSplitChart,
  DayOfWeekChart,
  BudgetVsActualChart,
} from '../../components/FinancialCharts';
import { DatePresetType } from '../../components/CategoryPillsBar';
import { ExportImportModal } from '../../components/ExportImportModal';
import { HelpGuideModal } from '../../components/HelpGuideModal';
import { DashboardHeader } from '../../components/dashboard/DashboardHeader';
import { DashboardSegmentSwitcher, DashboardSegment } from '../../components/dashboard/DashboardSegmentSwitcher';
import { AnimatedTabPanel } from '../../components/AnimatedUnderlineTabs';
import { DashboardMetricsMatrix } from '../../components/dashboard/DashboardMetricsMatrix';
import { DashboardLedger } from '../../components/dashboard/DashboardLedger';
import { SavingsGoalsSection } from '../../components/dashboard/SavingsGoalsSection';
import { dashboardStyles as styles } from '../../components/dashboard/dashboardStyles';
import { OfflineBanner } from '../../components/OfflineBanner';
import { CapturePermissionBanner } from '../../components/dashboard/CapturePermissionBanner';
import { DashboardSkeleton, SyncStatusRibbon } from '../../components/ui';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import { LoansSection } from '../../components/LoansSection';

/** Main dashboard screen component. */
export default function DashboardScreen() {
  const { userId, userName, theme, currency, profilePicture, isStealthMode, toggleStealthMode, themeColors } = useAuth();
  const { showAlert } = useAlert();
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
  const contentWidth = Math.min(viewportContentWidth, maxContainerWidth);
  const effectiveWidth = Math.max(280, contentWidth - containerPad * 2);
  const matrixCardWidth = isLargeScreen ? (effectiveWidth - 3 * 12) / 4 : (effectiveWidth - 10) / 2;

  const [activeSegment, setActiveSegment] = useState<DashboardSegment>('overview');
  const isScreenFocused = useIsFocused();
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

  const {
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
  } = useDashboardData();

  const {
    allTimeTrendPoints,
    currentDay,
    currentMonthInflow,
    currentMonthNet,
    currentMonthSpent,
    dailyBurn,
    dailyTrendPoints,
    dashboardExpenses,
    daysInMonth,
    filteredExpenses,
    filteredIncomes,
    highestCatAmt,
    highestCatName,
    monthEndForecast,
    monthlyTopCatAmt,
    monthlyTopCatName,
    netCashFlow,
    noSpendStreak,
    recentDailySpends,
    safeDailySpend,
    totalIncome,
    totalSpent,
    unifiedTransactions,
  } = useDashboardViewModel({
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
    theme,
  });

  const handleSearch = useCallback((query: string) => {
    startTransition(() => setSearchQuery(query));
  }, []);

  const dashboardShortcuts = useMemo(
    () => [
      {
        key: '/',
        handler: () => {
          setActiveSegment('overview');
          setTimeout(() => emitDesktopEvent('focus-search'), 40);
        },
      },
      {
        key: 'k',
        mod: true,
        allowInInput: true,
        handler: () => {
          setActiveSegment('overview');
          setTimeout(() => emitDesktopEvent('focus-search'), 40);
        },
      },
      { key: '1', handler: () => setActiveSegment('overview') },
      { key: '2', handler: () => setActiveSegment('analytics') },
      { key: '3', handler: () => setActiveSegment('goals') },
      { key: 'r', handler: () => onRefresh() },
      { key: 'e', handler: () => setExportModalVisible(true) },
      { key: 'h', handler: () => setHelpGuideVisible(true) },
    ],
    [onRefresh]
  );

  useKeyboardShortcuts(dashboardShortcuts, isScreenFocused);

  if (!isLoading && fetchError && expenses.length === 0) {
    return (
      <View style={[styles.errorWrapper, { backgroundColor: c.bg }]}>
        <AmbientAura />
        <View style={styles.errorCard}>
          <View style={[styles.errorIconBox, { backgroundColor: c.danger + '1A' }]}>
            <Ionicons name="cloud-offline-outline" size={38} color={c.danger} />
          </View>
          <Text style={[styles.errorTitle, { color: c.text }]}>Unable to Load Ledger</Text>
          <Text style={[styles.errorDesc, { color: c.textMuted }]}>{fetchError}</Text>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => fetchData(false)}
            style={[styles.retryBtn, { backgroundColor: c.primary }]}>
            <Ionicons name="refresh" size={18} color={c.onPrimary} />
            <Text style={[styles.retryBtnText, { color: c.onPrimary }]}>Retry Connection</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (isLoading && !refreshing && expenses.length === 0) {
    return (
      <DashboardSkeleton
        colors={c}
        paddingTop={Math.max(insets.top + 10, 48)}
        paddingHorizontal={containerPad}
      />
    );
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
            paddingTop: Math.max(insets.top + 10, 48),
            maxWidth: maxContainerWidth,
            width: '100%',
            alignSelf: 'center',
            paddingLeft: Math.max(containerPad, insets.left),
            paddingRight: Math.max(containerPad, insets.right),
            paddingBottom: Math.max(insets.bottom + 24, 28),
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
            progressViewOffset={Math.max(insets.top + 68, 108)}
          />
        }
      >
        {/* =========================================
            1. TOP COMMAND BAR
           ========================================= */}
        <DashboardHeader
          userName={userName}
          profilePicture={profilePicture}
          unreadNotifications={unreadNotifications}
          isStealthMode={isStealthMode}
          toggleStealthMode={toggleStealthMode}
          onOpenExportModal={() => setExportModalVisible(true)}
          onPressHelp={() => setHelpGuideVisible(true)}
          onPressNotifications={() => router.push('/notifications' as Href)}
          colors={c}
          theme={theme}
        />

        <SyncStatusRibbon
          refreshing={refreshing}
          colors={c}
          label="Syncing ledger..."
          doneLabel="Ledger updated"
        />

        {/* Offline / Cached Data Banner */}
        {(fetchError || partialError) && expenses.length > 0 && (
          <OfflineBanner
            message={
              fetchError
                ? `Offline mode${cachedTime ? ` · Cached at ${cachedTime}` : ""}`
                : "Some data couldn't be refreshed"
            }
            onRetry={() => fetchData(true)}
            retrying={refreshing}
            style={{ marginHorizontal: 16 }}
          />
        )}

        {/* This phone holds more than the server returned: offer the explicit restore */}
        {deviceGap > 0 && (
          <TouchableOpacity
            onPress={() => setExportModalVisible(true)}
            style={{
              marginHorizontal: 16,
              marginBottom: 12,
              padding: 12,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: c.accent + '4D',
              backgroundColor: c.fillSubtle,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: c.accent + '22',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name="shield-checkmark-outline" size={19} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 13.5 }}>
                This phone holds {deviceGap.toLocaleString()} more records than the server
              </Text>
              <Text style={{ color: c.textMuted, fontSize: 12, marginTop: 2 }}>Tap to review and restore them safely.</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </TouchableOpacity>
        )}

        {/* =========================================
            SEGMENT SWITCHER (Overview | Analytics | Goals & Loans)
           ========================================= */}
        <DashboardSegmentSwitcher
          activeSegment={activeSegment}
          onSelectSegment={setActiveSegment}
          colors={c}
          theme={theme}
          goalsCount={savingsGoals.length}
          loansCount={loans.length}
        />

        <AnimatedTabPanel
          tabKey={activeSegment}
          tabIndex={['overview', 'analytics', 'goals'].indexOf(activeSegment)}
        >
        {/* VIEW 1: OVERVIEW & RECENT TRANSACTIONS */}
        {activeSegment === 'overview' && (
          <>
            <DashboardMetricsMatrix
              colors={c}
              theme={theme}
              currSymbol={currSymbol}
              isStealthMode={isStealthMode}
              isLargeScreen={isLargeScreen}
              matrixCardWidth={matrixCardWidth}
              monthlyNet={currentMonthNet}
              monthlyInflow={currentMonthInflow}
              monthlyOutflow={currentMonthSpent}
              allTimeNet={netCashFlow}
              totalIncome={totalIncome}
              totalSpent={totalSpent}
              safeDailySpend={safeDailySpend}
              noSpendStreak={noSpendStreak}
              currentDay={currentDay}
              daysInMonth={daysInMonth}
              dailyBurn={dailyBurn}
              monthEndForecast={monthEndForecast}
              highestCatName={highestCatName}
              highestCatAmt={highestCatAmt}
              monthlyTopCatName={monthlyTopCatName}
              monthlyTopCatAmt={monthlyTopCatAmt}
              recentDailySpends={recentDailySpends}
              dailyTrendPoints={dailyTrendPoints}
              allTimeTrendPoints={allTimeTrendPoints}
              onPressTopCategory={(catName) => {
                setLedgerTab('expenses');
                setSelectedCategory(catName);
              }}
              onPressAnalytics={() => setActiveSegment('analytics')}
            />

            <CapturePermissionBanner colors={c} />

            <StaggeredView delay={80} direction="up">
              <DashboardLedger
                colors={c}
                theme={theme}
                currSymbol={currSymbol}
                isStealthMode={isStealthMode}
                categories={categories}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
                datePreset={datePreset}
                onSelectDatePreset={setDatePreset}
                startDate={startDate}
                onStartDateChange={setStartDate}
                endDate={endDate}
                onEndDateChange={setEndDate}
                ledgerTab={ledgerTab}
                setLedgerTab={setLedgerTab}
                filteredExpensesCount={filteredExpenses.length}
                filteredIncomesCount={filteredIncomes.length}
                unifiedTransactions={unifiedTransactions}
                onSearch={handleSearch}
                searchQuery={searchQuery}
                sortOption={sortOption}
                setSortOption={setSortOption}
                onRowPress={onRowPress}
                onRowEdit={onRowEdit}
                onRowDelete={onRowDelete}
                isLoading={isLoading}
                isRefreshing={refreshing}
                onOpenHelpGuide={() => setHelpGuideVisible(true)}
              />
            </StaggeredView>
          </>
        )}

        {/* =========================================
            VIEW 2: VISUAL ANALYTICS & INSIGHTS
           ========================================= */}
        {activeSegment === 'analytics' && (
          <ErrorBoundary compact sectionName="analytics charts" colors={c}>
            <InsightCards
              expenses={dashboardExpenses}
              budgets={budgets}
              incomes={incomes}
              savingsGoals={savingsGoals}
              activeTab={analyticsTab}
              onTabChange={(next) => startTransition(() => setAnalyticsTab(next))}
            />

            {analyticsTab !== 'ai' && (
              <StaggeredView delay={60} direction="up">
                <View style={[styles.sectionHeader, { marginTop: 4, marginBottom: 12 }]}>
                  <Text display style={[styles.sectionTitle, { color: c.text, fontSize: 20 }]}>
                    {analyticsTab === 'wealth'
                      ? 'Category allocation'
                      : analyticsTab === 'habits'
                        ? 'Breakdown & budgets'
                        : 'Charts & breakdown'}
                  </Text>
                </View>
              </StaggeredView>
            )}

            {analyticsTab === 'all' && isAtLeastExpanded ? (
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <StaggeredView delay={100} direction="up">
                    <CategoryDonutChart expenses={dashboardExpenses} />
                  </StaggeredView>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <StaggeredView delay={120} direction="up">
                    <SpendTrendChart expenses={dashboardExpenses} />
                  </StaggeredView>
                </View>
              </View>
            ) : (
              <>
                {(analyticsTab === 'wealth' || analyticsTab === 'all') && (
                  <StaggeredView delay={100} direction="up">
                    <CategoryDonutChart expenses={dashboardExpenses} />
                  </StaggeredView>
                )}

                {(analyticsTab === 'ai' || analyticsTab === 'all') && (
                  <StaggeredView delay={120} direction="up">
                    <SpendTrendChart expenses={dashboardExpenses} />
                  </StaggeredView>
                )}
              </>
            )}

            {(analyticsTab === 'habits' || analyticsTab === 'all') && (
              <>
                {isAtLeastExpanded ? (
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 16 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <StaggeredView delay={140} direction="up">
                        <RecurringSplitChart expenses={dashboardExpenses} />
                      </StaggeredView>
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <StaggeredView delay={180} direction="up">
                        <DayOfWeekChart expenses={dashboardExpenses} />
                      </StaggeredView>
                    </View>
                  </View>
                ) : (
                  <>
                    <StaggeredView delay={140} direction="up">
                      <RecurringSplitChart expenses={dashboardExpenses} />
                    </StaggeredView>

                    <StaggeredView delay={180} direction="up">
                      <DayOfWeekChart expenses={dashboardExpenses} />
                    </StaggeredView>
                  </>
                )}

                <StaggeredView delay={220} direction="up">
                  <BudgetVsActualChart
                    budgets={budgets}
                    onEditBudget={handleBudgetEdit}
                    onDeleteBudget={handleBudgetDelete}
                  />
                </StaggeredView>
              </>
            )}
          </ErrorBoundary>
        )}

        {/* =========================================
            VIEW 3: SAVINGS GOALS & PEER LOANS
           ========================================= */}
        {activeSegment === 'goals' && (
          <View
            style={
              isAtLeastExpanded
                ? { flexDirection: 'row', alignItems: 'flex-start', gap: 20 }
                : undefined
            }
          >
            <View style={isAtLeastExpanded ? { flex: 1, minWidth: 0 } : undefined}>
              <SavingsGoalsSection
                savingsGoals={savingsGoals}
                colors={c}
                currSymbol={currSymbol}
                isStealthMode={isStealthMode}
                isLargeScreen={isLargeScreen}
                onEditGoal={handleGoalEdit}
                onDeleteGoal={handleGoalDelete}
              />
            </View>

            <View style={isAtLeastExpanded ? { flex: 1, minWidth: 0 } : undefined}>
              <StaggeredView delay={80} direction="up">
                <LoansSection
                  userId={userId}
                  currSymbol={currSymbol}
                  isStealthMode={isStealthMode}
                  isLargeScreen={isLargeScreen}
                  colors={c}
                  theme={theme}
                  loans={loans}
                  loanMetrics={loanMetrics}
                  expenses={expenses}
                  setLoans={setLoans}
                  setLoanMetrics={setLoanMetrics}
                  showAlert={showAlert}
                />
              </StaggeredView>
            </View>
          </View>
        )}
        </AnimatedTabPanel>

        <View style={{ height: 40 }} />
      </ThemedScrollView>

      {insets.top > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: insets.top,
            backgroundColor: c.bg,
            opacity: 0.92,
          }}
        />
      )}

      {/* Export / Import Modal */}
      <ExportImportModal
        visible={exportModalVisible}
        expenses={expenses}
        onClose={() => setExportModalVisible(false)}
        onDataImported={() => fetchData(true)}
      />

      {/* In-App Interactive User Guide & Gestures Modal */}
      <HelpGuideModal
        visible={helpGuideVisible}
        onClose={() => setHelpGuideVisible(false)}
      />
    </View>
  );
}
