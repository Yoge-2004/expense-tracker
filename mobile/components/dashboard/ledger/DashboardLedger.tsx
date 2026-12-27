/**
 * @module components/dashboard/DashboardLedger
 * @description Paginated, searchable transaction ledger section supporting expense and income
 * segment switching, swipe-to-edit/delete actions, and empty-state guidance.
 */

import React, { memo, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { View, ScrollView, FlatList, PanResponder, Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { DatePresetType } from '../../categories/CategoryPillsBar';
import { AnimatedUnderlineTabs } from '../../primitives/AnimatedUnderlineTabs';
import { SearchField } from './SearchField';
import { UnifiedTxItem } from '../dashboardTypes';
import { dashboardLedgerStyles as styles } from './dashboardLedgerStyles';
import { FeedEntry, buildFeedEntries } from './ledgerFeedUtils';
import { LedgerHeader } from './LedgerHeader';
import { LedgerFilterDrawer, LedgerSortOption } from './LedgerFilterDrawer';
import { LedgerEmptyState, LedgerListFooter } from './LedgerEmptyAndFooter';
import { LedgerFeedRow } from './LedgerFeedRow';

export interface DashboardLedgerProps {
  colors: ThemeColors;
  theme: 'light' | 'dark';
  currSymbol: string;
  isStealthMode: boolean;
  categories: { id: number; name: string }[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  datePreset: DatePresetType;
  onSelectDatePreset: (preset: DatePresetType) => void;
  startDate: string;
  onStartDateChange: (d: string) => void;
  endDate: string;
  onEndDateChange: (d: string) => void;
  ledgerTab: 'all' | 'expenses' | 'incomes';
  setLedgerTab: (tab: 'all' | 'expenses' | 'incomes') => void;
  filteredExpensesCount: number;
  filteredIncomesCount: number;
  unifiedTransactions: UnifiedTxItem[];
  onSearch: (q: string) => void;
  searchQuery: string;
  sortOption: LedgerSortOption;
  setSortOption: (sort: LedgerSortOption) => void;
  onRowPress: (tx: UnifiedTxItem) => void;
  onRowEdit: (tx: UnifiedTxItem) => void;
  onRowDelete: (tx: UnifiedTxItem) => void;
  isLoading?: boolean;
  isRefreshing?: boolean;
  onOpenHelpGuide?: () => void;
}

const ScrollContext = (ScrollView as unknown as { Context?: React.Context<unknown> }).Context;

/** Open, date-grouped activity ledger without heavy nested wrapper borders. */
export const DashboardLedger = memo(function DashboardLedger({
  colors: c,
  currSymbol,
  isStealthMode,
  categories,
  selectedCategory,
  onSelectCategory,
  datePreset,
  onSelectDatePreset,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  ledgerTab,
  setLedgerTab,
  filteredExpensesCount,
  filteredIncomesCount,
  unifiedTransactions,
  onSearch,
  searchQuery,
  sortOption,
  setSortOption,
  onRowPress,
  onRowEdit,
  onRowDelete,
  isLoading = false,
  isRefreshing = false,
  onOpenHelpGuide,
}: DashboardLedgerProps) {
  const [showFilters, setShowFilters] = useState(false);
  const [displayLimit, setDisplayLimit] = useState(25);
  const ledgerFlatListRef = useRef<FlatList<FeedEntry>>(null);

  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) +
    (datePreset !== 'all' ? 1 : 0) +
    (sortOption !== 'date-desc' ? 1 : 0);

  const groupByDate = sortOption === 'date-desc' || sortOption === 'date-asc';
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);

  const toggleFilterPanel = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setShowFilters((prev) => !prev);
  }, []);

  const streamTabsResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) =>
          Math.abs(gestureState.dx) > 15 && Math.abs(gestureState.dy) < 10,
        onPanResponderRelease: (_, gestureState) => {
          if (gestureState.dx < -30) {
            if (ledgerTab === 'all') setLedgerTab('expenses');
            else if (ledgerTab === 'expenses') setLedgerTab('incomes');
          } else if (gestureState.dx > 30) {
            if (ledgerTab === 'incomes') setLedgerTab('expenses');
            else if (ledgerTab === 'expenses') setLedgerTab('all');
          }
        },
      }),
    [ledgerTab, setLedgerTab]
  );

  const feedEntries = useMemo(
    () => buildFeedEntries(unifiedTransactions, displayLimit, groupByDate),
    [unifiedTransactions, displayLimit, groupByDate]
  );

  const filterKey = `${searchQuery}_${selectedCategory}_${datePreset}_${startDate}_${endDate}_${ledgerTab}_${sortOption}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey);
    setDisplayLimit(25);
  }

  useEffect(() => {
    ledgerFlatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filterKey]);

  const renderItem = useCallback(
    ({ item }: { item: FeedEntry }) => (
      <LedgerFeedRow
        item={item}
        colors={c}
        currSymbol={currSymbol}
        isStealthMode={isStealthMode}
        groupByDate={groupByDate}
        onRowPress={onRowPress}
        onRowEdit={onRowEdit}
        onRowDelete={onRowDelete}
      />
    ),
    [c, currSymbol, isStealthMode, groupByDate, onRowPress, onRowEdit, onRowDelete]
  );

  const handleLoadMore = useCallback(() => {
    setDisplayLimit((prev) => Math.min(prev + 25, unifiedTransactions.length));
  }, [unifiedTransactions.length]);

  const renderListFooter = useCallback(
    () => (
      <LedgerListFooter
        totalCount={unifiedTransactions.length}
        displayLimit={displayLimit}
        onLoadMore={handleLoadMore}
        cardBg={c.card}
        textMuted={c.textMuted}
        primaryInk={primaryInk}
      />
    ),
    [unifiedTransactions.length, displayLimit, handleLoadMore, c.card, c.textMuted, primaryInk]
  );

  const keyExtractor = useCallback((item: FeedEntry) => item.key, []);

  const listElement = (
    <FlatList
      ref={ledgerFlatListRef}
      data={feedEntries}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ListFooterComponent={renderListFooter}
      scrollEnabled={false}
      style={styles.innerListScroll}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews={Platform.OS !== 'web'}
    />
  );

  const tabs: Array<{ id: 'all' | 'expenses' | 'incomes'; label: string; count: number }> = [
    { id: 'all', label: 'All', count: filteredExpensesCount + filteredIncomesCount },
    { id: 'expenses', label: 'Outflows', count: filteredExpensesCount },
    { id: 'incomes', label: 'Inflows', count: filteredIncomesCount },
  ];

  return (
    <View style={styles.section}>
      <LedgerHeader
        colors={c}
        primaryInk={primaryInk}
        totalCount={unifiedTransactions.length}
        showFilters={showFilters}
        activeFilterCount={activeFilterCount}
        onToggleFilters={toggleFilterPanel}
        onOpenHelpGuide={onOpenHelpGuide}
      />

      <View {...streamTabsResponder.panHandlers}>
        <AnimatedUnderlineTabs
          tabs={tabs.map((t) => ({ key: t.id, label: t.label, count: t.count }))}
          activeKey={ledgerTab}
          onChange={setLedgerTab}
          colors={c}
          style={{ marginBottom: 12 }}
        />
      </View>

      <SearchField onSearch={onSearch} colors={c} />

      {showFilters && (
        <LedgerFilterDrawer
          colors={c}
          categories={categories}
          selectedCategory={selectedCategory}
          onSelectCategory={onSelectCategory}
          datePreset={datePreset}
          onSelectDatePreset={onSelectDatePreset}
          startDate={startDate}
          onStartDateChange={onStartDateChange}
          endDate={endDate}
          onEndDateChange={onEndDateChange}
          sortOption={sortOption}
          setSortOption={setSortOption}
        />
      )}

      <View style={styles.feedWrap}>
        {unifiedTransactions.length === 0 ? (
          <LedgerEmptyState
            colors={c}
            isLoading={isLoading}
            isRefreshing={isRefreshing}
            hasActiveFilters={Boolean(searchQuery || selectedCategory !== 'all' || datePreset !== 'all')}
          />
        ) : ScrollContext?.Provider ? (
          <ScrollContext.Provider value={null}>{listElement}</ScrollContext.Provider>
        ) : (
          listElement
        )}
      </View>
    </View>
  );
});
