/**
 * @module components/dashboard/DashboardLedger
 * @description Paginated, searchable transaction ledger section supporting expense and income
 * segment switching, swipe-to-edit/delete actions, and empty-state guidance.
 *
 * @example
 * ```tsx
 * <DashboardLedger
 *   items={filteredExpenses}
 *   currency="USD"
 *   onEdit={handleEditExpense}
 *   onDelete={handleDeleteExpense}
 * />
 * ```
 */
import React, { memo, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Pressable,
  ScrollView,
  FlatList,
  PanResponder,
  NativeSyntheticEvent,
  NativeScrollEvent,
  LayoutChangeEvent,
  Animated,
  Platform,
  StyleSheet,
} from 'react-native';
import { ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemeColors, ensureColorContrast, hitSlop } from '../../constants/theme';
import { CategoryPillsBar, DatePresetType } from '../CategoryPillsBar';
import { AnimatedUnderlineTabs } from '../AnimatedUnderlineTabs';
import { SearchField } from './SearchField';
import { TransactionRow } from './TransactionRow';
import { UnifiedTxItem } from './dashboardTypes';
import { SignaturePulseMark } from '../ui/SignatureLoader';
import { dashboardLedgerStyles as styles } from './dashboardLedgerStyles';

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
  sortOption: 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';
  setSortOption: (sort: 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc') => void;
  onRowPress: (tx: UnifiedTxItem) => void;
  onRowEdit: (tx: UnifiedTxItem) => void;
  onRowDelete: (tx: UnifiedTxItem) => void;
  isLoading?: boolean;
  isRefreshing?: boolean;
  onOpenHelpGuide?: () => void;
}

type FeedEntry =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'row'; key: string; tx: UnifiedTxItem; isFirst: boolean; isLast: boolean };

const ScrollContext = (ScrollView as unknown as { Context?: React.Context<unknown> }).Context;

const DATE_FMT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const DATE_FMT_YEAR = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function toIsoDay(raw: string): string {
  return (raw || '').split('T')[0] || '';
}

function formatDayHeading(iso: string, todayIso: string, yesterdayIso: string): string {
  if (!iso) return 'Undated';
  if (iso === todayIso) return 'Today';
  if (iso === yesterdayIso) return 'Yesterday';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const thisYear = new Date().getFullYear();
  return parts[0] === thisYear ? DATE_FMT.format(d) : DATE_FMT_YEAR.format(d);
}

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
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [ledgerScrollY] = useState(() => new Animated.Value(0));
  const [ledgerContentHeight, setLedgerContentHeight] = useState(0);
  const [ledgerViewHeight, setLedgerViewHeight] = useState(0);
  const ledgerFlatListRef = useRef<FlatList<FeedEntry>>(null);
  const loadMoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  void ledgerScrollY; void ledgerContentHeight; void ledgerViewHeight; void loadMoreTimerRef;

  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) +
    (datePreset !== 'all' ? 1 : 0) +
    (sortOption !== 'date-desc' ? 1 : 0);

  const groupByDate = sortOption === 'date-desc' || sortOption === 'date-asc';
  const primaryInk = ensureColorContrast(c.primary, c.bg, 4.5);

  useEffect(() => {
    return () => {
      if (loadMoreTimerRef.current) {
        clearTimeout(loadMoreTimerRef.current);
        loadMoreTimerRef.current = null;
      }
    };
  }, []);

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

  const feedEntries = useMemo<FeedEntry[]>(() => {
    const sliced = unifiedTransactions.slice(0, displayLimit);
    if (!groupByDate) {
      return sliced.map((tx, idx) => ({
        kind: 'row',
        key: tx.uniqueKey,
        tx,
        isFirst: idx === 0,
        isLast: idx === sliced.length - 1,
      }));
    }

    const now = new Date();
    const fmt = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const todayIso = fmt(now);
    const yest = new Date(now);
    yest.setDate(now.getDate() - 1);
    const yesterdayIso = fmt(yest);

    const groups: { day: string; items: UnifiedTxItem[] }[] = [];
    for (const tx of sliced) {
      const day = toIsoDay(tx.date);
      const last = groups[groups.length - 1];
      if (last && last.day === day) last.items.push(tx);
      else groups.push({ day, items: [tx] });
    }

    const out: FeedEntry[] = [];
    for (const g of groups) {
      out.push({
        kind: 'header',
        key: `hdr-${g.day || 'none'}`,
        label: formatDayHeading(g.day, todayIso, yesterdayIso),
      });
      g.items.forEach((tx, idx) => {
        out.push({
          kind: 'row',
          key: tx.uniqueKey,
          tx,
          isFirst: idx === 0,
          isLast: idx === g.items.length - 1,
        });
      });
    }
    return out;
  }, [unifiedTransactions, displayLimit, groupByDate]);

  const onLedgerContentSize = useCallback((_w: number, h: number) => setLedgerContentHeight(h), []);
  const onLedgerLayout = useCallback((e: LayoutChangeEvent) => setLedgerViewHeight(e.nativeEvent.layout.height), []);
  const onLedgerScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    ledgerScrollY.setValue(e.nativeEvent.contentOffset.y);
  }, [ledgerScrollY]);

  const filterKey = `${searchQuery}_${selectedCategory}_${datePreset}_${startDate}_${endDate}_${ledgerTab}_${sortOption}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey);
    setDisplayLimit(25);
    setIsLoadingMore(false);
  }

  useEffect(() => {
    if (loadMoreTimerRef.current) {
      clearTimeout(loadMoreTimerRef.current);
      loadMoreTimerRef.current = null;
    }
    ledgerFlatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [filterKey]);

  const handleEndReached = useCallback(() => {
    if (isLoadingMore || displayLimit >= unifiedTransactions.length) return;
    setIsLoadingMore(true);
    if (loadMoreTimerRef.current) clearTimeout(loadMoreTimerRef.current);
    loadMoreTimerRef.current = setTimeout(() => {
      loadMoreTimerRef.current = null;
      setDisplayLimit((prev) => Math.min(prev + 25, unifiedTransactions.length));
      setIsLoadingMore(false);
    }, 120);
  }, [isLoadingMore, displayLimit, unifiedTransactions.length]);
  void handleEndReached;

  const renderItem = useCallback(
    ({ item }: { item: FeedEntry }) => {
      if (item.kind === 'header') {
        return (
          <View style={styles.dayHeader}>
            <Text style={[styles.dayHeaderText, { color: c.textMuted }]}>{item.label}</Text>
          </View>
        );
      }

      return (
        <View
          style={[
            styles.rowShell,
            {
              backgroundColor: c.card,
              borderBottomWidth: item.isLast ? 0 : StyleSheet.hairlineWidth,
              borderBottomColor: c.border,
              borderTopLeftRadius: item.isFirst ? 20 : 0,
              borderTopRightRadius: item.isFirst ? 20 : 0,
              borderBottomLeftRadius: item.isLast ? 20 : 0,
              borderBottomRightRadius: item.isLast ? 20 : 0,
            },
          ]}
        >
          <TransactionRow
            tx={item.tx}
            colors={c}
            currSymbol={currSymbol}
            isStealth={isStealthMode}
            hideDate={groupByDate}
            onPress={onRowPress}
            onEdit={onRowEdit}
            onDelete={onRowDelete}
          />
        </View>
      );
    },
    [c, currSymbol, isStealthMode, groupByDate, onRowPress, onRowEdit, onRowDelete]
  );

  const handleLoadMore = useCallback(() => {
    setDisplayLimit((prev) => Math.min(prev + 25, unifiedTransactions.length));
  }, [unifiedTransactions.length]);

  const renderListFooter = useCallback(() => {
    if (unifiedTransactions.length === 0) return null;

    const hasMore = displayLimit < unifiedTransactions.length;
    if (hasMore) {
      const remaining = unifiedTransactions.length - displayLimit;
      return (
        <Pressable
          onPress={handleLoadMore}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.loadMoreBtn,
            { backgroundColor: c.card },
            pressed && { opacity: 0.78 },
          ]}
        >
          <Text numeric style={[styles.loadMoreText, { color: primaryInk }]}>
            Show {Math.min(25, remaining)} more ({remaining} left)
          </Text>
        </Pressable>
      );
    }

    return (
      <View style={styles.endBanner}>
        <Text numeric style={[styles.endText, { color: c.textMuted }]}>
          {unifiedTransactions.length} transaction{unifiedTransactions.length === 1 ? '' : 's'} shown
        </Text>
      </View>
    );
  }, [unifiedTransactions.length, displayLimit, handleLoadMore, c.card, c.textMuted, primaryInk]);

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
      onContentSizeChange={onLedgerContentSize}
      onLayout={onLedgerLayout}
      onScroll={onLedgerScroll}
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
      {/* Open Section Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text display style={[styles.title, { color: c.text }]}>Activity</Text>
          <Text numeric style={[styles.countText, { color: primaryInk }]}>
            {unifiedTransactions.length}
          </Text>
        </View>

        <View style={styles.headerActions}>
          {onOpenHelpGuide && (
            <Pressable
              onPress={onOpenHelpGuide}
              hitSlop={hitSlop.sm}
              style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.55 }]}
              accessibilityRole="button"
              accessibilityLabel="Gestures & Help Guide"
            >
              <Ionicons name="help-circle-outline" size={18} color={c.textMuted} />
            </Pressable>
          )}
          <Pressable
            onPress={toggleFilterPanel}
            hitSlop={hitSlop.sm}
            accessibilityRole="button"
            accessibilityState={{ expanded: showFilters }}
            accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} active` : 'Filters'}
            style={({ pressed }) => [styles.filterBtn, pressed && { opacity: 0.65 }]}
          >
            <Ionicons
              name={showFilters ? 'options' : 'options-outline'}
              size={16}
              color={showFilters || activeFilterCount > 0 ? primaryInk : c.textMuted}
            />
            <Text
              style={[
                styles.filterText,
                { color: showFilters || activeFilterCount > 0 ? primaryInk : c.textMuted },
              ]}
            >
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Animated Underline Stream Tabs */}
      <View {...streamTabsResponder.panHandlers}>
        <AnimatedUnderlineTabs
          tabs={tabs.map((t) => ({ key: t.id, label: t.label, count: t.count }))}
          activeKey={ledgerTab}
          onChange={setLedgerTab}
          colors={c}
          style={{ marginBottom: 12 }}
        />
      </View>

      {/* Search */}
      <SearchField onSearch={onSearch} colors={c} />

      {/* Collapsible Filter Drawer */}
      {showFilters && (
        <View style={[styles.filterDrawer, { backgroundColor: c.card }]}>
          <CategoryPillsBar
            categories={categories}
            selectedCategory={selectedCategory}
            onSelectCategory={onSelectCategory}
            datePreset={datePreset}
            onSelectDatePreset={onSelectDatePreset}
            startDate={startDate}
            onStartDateChange={onStartDateChange}
            endDate={endDate}
            onEndDateChange={onEndDateChange}
          />
          <Text style={[styles.sortTitle, { color: c.textMuted }]}>Sort order</Text>
          <View style={styles.sortWrap}>
            {([
              { id: 'date-desc', label: 'Latest' },
              { id: 'date-asc', label: 'Oldest' },
              { id: 'amount-desc', label: 'Highest' },
              { id: 'amount-asc', label: 'Lowest' },
            ] as const).map((s) => {
              const isSelected = sortOption === s.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => setSortOption(s.id)}
                  style={[
                    styles.sortChip,
                    {
                      backgroundColor: isSelected ? c.primary : c.inputBg,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.sortChipText,
                      { color: isSelected ? c.onPrimary : c.textMuted },
                    ]}
                  >
                    {s.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      {/* Date-Grouped Open Feed */}
      <View style={styles.feedWrap}>
        {unifiedTransactions.length === 0 ? (
          isLoading || isRefreshing ? (
            <View style={[styles.emptyBox, { backgroundColor: c.card }]}>
              <SignaturePulseMark color={c.primary} accentColor={c.accent} size="md" />
              <Text style={[styles.emptySub, { color: c.textMuted, marginTop: 12 }]}>
                Loading transactions...
              </Text>
            </View>
          ) : (
            <View style={[styles.emptyBox, { backgroundColor: c.card }]}>
              <Ionicons name="receipt-outline" size={32} color={c.textMuted} />
              <Text style={[styles.emptyTitle, { color: c.text }]}>No activity yet</Text>
              <Text style={[styles.emptySub, { color: c.textMuted }]}>
                {searchQuery || selectedCategory !== 'all' || datePreset !== 'all'
                  ? 'Try clearing your search or filters.'
                  : 'Tap + below to record your first entry.'}
              </Text>
            </View>
          )
        ) : ScrollContext?.Provider ? (
          <ScrollContext.Provider value={null}>{listElement}</ScrollContext.Provider>
        ) : (
          listElement
        )}
      </View>
    </View>
  );
});
