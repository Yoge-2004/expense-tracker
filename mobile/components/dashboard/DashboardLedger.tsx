import React, { memo, useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  TouchableOpacity,
  Pressable,
  ScrollView,
  FlatList,
  PanResponder,
  NativeSyntheticEvent,
  NativeScrollEvent,
  LayoutChangeEvent,
  Animated,
  Platform,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { ThemedText as Text } from '../ThemedText';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemeColors, hitSlop } from '../../constants/theme';
import { ThemedScrollbar } from '../ThemedScrollbar';
import { CategoryPillsBar, DatePresetType } from '../CategoryPillsBar';
import { SearchField } from './SearchField';
import { TransactionRow } from './TransactionRow';
import { UnifiedTxItem } from './dashboardTypes';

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

// Isolate bounded VirtualizedList from ancestor ScrollView to prevent nesting warnings
const ScrollContext = (ScrollView as unknown as { Context?: React.Context<unknown> }).Context;

export const DashboardLedger = memo(function DashboardLedger({
  colors: c,
  theme,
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
  const ledgerFlatListRef = useRef<FlatList<UnifiedTxItem>>(null);
  const loadMoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isDark = theme === 'dark';
  const activeFilterCount =
    (selectedCategory !== 'all' ? 1 : 0) +
    (datePreset !== 'all' ? 1 : 0) +
    (sortOption !== 'date-desc' ? 1 : 0);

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

  const displayedTransactions = useMemo(
    () => unifiedTransactions.slice(0, displayLimit),
    [unifiedTransactions, displayLimit]
  );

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

  const renderRow = useCallback(
    ({ item }: { item: UnifiedTxItem }) => (
      <TransactionRow
        tx={item}
        colors={c}
        currSymbol={currSymbol}
        isStealth={isStealthMode}
        onPress={onRowPress}
        onEdit={onRowEdit}
        onDelete={onRowDelete}
      />
    ),
    [c, currSymbol, isStealthMode, onRowPress, onRowEdit, onRowDelete]
  );

  const renderSeparator = useCallback(
    () => <View style={[styles.hairline, { backgroundColor: c.border }]} />,
    [c.border]
  );

  const renderListFooter = useCallback(() => {
    if (unifiedTransactions.length === 0) return null;

    const isBusy = isLoading || isRefreshing || isLoadingMore;
    const hasMore = displayLimit < unifiedTransactions.length;

    if (isBusy || hasMore) {
      return (
        <View style={styles.endBanner}>
          <ActivityIndicator size="small" color={c.primary} />
          <Text style={[styles.endText, { color: c.textMuted }]}>
            {isLoading || isRefreshing ? 'Loading transactions...' : 'Loading more...'}
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.endBanner}>
        <Text style={[styles.endText, { color: c.textMuted }]}>
          All {unifiedTransactions.length} transaction{unifiedTransactions.length === 1 ? '' : 's'} shown
        </Text>
      </View>
    );
  }, [
    unifiedTransactions.length,
    isLoading,
    isRefreshing,
    isLoadingMore,
    displayLimit,
    c.primary,
    c.textMuted,
  ]);

  const keyExtractor = useCallback((item: UnifiedTxItem) => item.uniqueKey, []);

  const listElement = (
    <>
      <FlatList
        ref={ledgerFlatListRef}
        data={displayedTransactions}
        keyExtractor={keyExtractor}
        renderItem={renderRow}
        ItemSeparatorComponent={renderSeparator}
        ListFooterComponent={renderListFooter}
        style={styles.innerListScroll}
        contentContainerStyle={styles.listContent}
        nestedScrollEnabled={true}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onLedgerScroll}
        onContentSizeChange={onLedgerContentSize}
        onLayout={onLedgerLayout}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.4}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews={Platform.OS !== 'web'}
        bounces={false}
        overScrollMode="never"
      />
      <ThemedScrollbar
        scrollY={ledgerScrollY}
        contentHeight={ledgerContentHeight}
        viewHeight={ledgerViewHeight}
        trackColor={c.scrollTrack}
        thumbColor={c.scrollThumb}
      />
    </>
  );

  return (
    <View style={[styles.sheet, { backgroundColor: c.card, borderColor: c.border }]}>
      {/* Clean Activity Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={[styles.title, { color: c.text }]}>Activity</Text>
          <View style={[styles.countPill, { backgroundColor: c.accent + '22' }]}>
            <Text numeric style={[styles.countText, { color: c.accent }]}>
              {unifiedTransactions.length}
            </Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {onOpenHelpGuide && (
            <Pressable
              onPress={onOpenHelpGuide}
              hitSlop={hitSlop.sm}
              style={({ pressed }) => [
                styles.iconPill,
                { backgroundColor: c.fillSubtle },
                pressed && { opacity: 0.7 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Gestures & Help Guide"
            >
              <Ionicons name="help-circle-outline" size={16} color={c.textMuted} />
            </Pressable>
          )}
          <Pressable
            onPress={toggleFilterPanel}
            hitSlop={hitSlop.sm}
            accessibilityRole="button"
            accessibilityState={{ expanded: showFilters }}
            accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} active` : 'Filters'}
            style={({ pressed }) => [
              styles.filterPill,
              {
                backgroundColor: showFilters || activeFilterCount > 0 ? c.highlight + '22' : c.fillSubtle,
                borderColor: showFilters || activeFilterCount > 0 ? c.highlight + '66' : 'transparent',
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons
              name={showFilters ? 'options' : 'options-outline'}
              size={14}
              color={c.highlight}
            />
            <Text
              style={[
                styles.filterText,
                { color: showFilters || activeFilterCount > 0 ? c.highlight : c.text },
              ]}
            >
              Filters
            </Text>
            {activeFilterCount > 0 && (
              <View style={[styles.filterDot, { backgroundColor: c.highlight }]}>
                <Text numeric style={[styles.filterDotText, { color: c.onHighlight }]}>{activeFilterCount}</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      {/* Compact Stream Pills */}
      <View
        style={[
          styles.streamBar,
          { backgroundColor: c.fillSubtle },
        ]}
        {...streamTabsResponder.panHandlers}
      >
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setLedgerTab('all');
          }}
          style={[
            styles.streamTab,
            ledgerTab === 'all' && { backgroundColor: c.card, shadowOpacity: isDark ? 0.2 : 0.08 },
          ]}
        >
          <Text
            style={[
              styles.streamTabText,
              { color: ledgerTab === 'all' ? c.text : c.textMuted, fontWeight: ledgerTab === 'all' ? '800' : '600' },
            ]}
            numberOfLines={1}
          >
            All ({filteredExpensesCount + filteredIncomesCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setLedgerTab('expenses');
          }}
          style={[
            styles.streamTab,
            ledgerTab === 'expenses' && { backgroundColor: c.card, shadowOpacity: isDark ? 0.2 : 0.08 },
          ]}
        >
          <Text
            style={[
              styles.streamTabText,
              { color: ledgerTab === 'expenses' ? c.danger : c.textMuted, fontWeight: ledgerTab === 'expenses' ? '800' : '600' },
            ]}
            numberOfLines={1}
          >
            Outflows ({filteredExpensesCount})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            setLedgerTab('incomes');
          }}
          style={[
            styles.streamTab,
            ledgerTab === 'incomes' && { backgroundColor: c.card, shadowOpacity: isDark ? 0.2 : 0.08 },
          ]}
        >
          <Text
            style={[
              styles.streamTabText,
              { color: ledgerTab === 'incomes' ? c.success : c.textMuted, fontWeight: ledgerTab === 'incomes' ? '800' : '600' },
            ]}
            numberOfLines={1}
          >
            Inflows ({filteredIncomesCount})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Clean Search Bar */}
      <SearchField onSearch={onSearch} colors={c} />

      {/* Collapsible Filter & Sort Drawer (keeps main feed breathable by default) */}
      {showFilters && (
        <View style={[styles.filterDrawer, { backgroundColor: c.inputBg, borderColor: c.border }]}>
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
          <Text style={[styles.sortTitle, { color: c.textMuted }]}>SORT ORDER</Text>
          <View style={styles.sortWrap}>
            {([
              { id: 'date-desc', label: 'Latest' },
              { id: 'date-asc', label: 'Oldest' },
              { id: 'amount-desc', label: 'Highest' },
              { id: 'amount-asc', label: 'Lowest' },
            ] as const).map((s) => {
              const isSelected = sortOption === s.id;
              return (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => setSortOption(s.id)}
                  style={[
                    styles.sortChip,
                    {
                      backgroundColor: isSelected ? c.primary : c.card,
                      borderColor: isSelected ? c.primary : c.border,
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
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Borderless Feed Container */}
      <View style={styles.feedWrap}>
        {unifiedTransactions.length === 0 ? (
          isLoading || isRefreshing ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator size="large" color={c.primary} />
              <Text style={[styles.emptySub, { color: c.textMuted, marginTop: 10 }]}>
                Loading transactions...
              </Text>
            </View>
          ) : (
            <View style={styles.emptyBox}>
              <Ionicons name="receipt-outline" size={34} color={c.textMuted} />
              <Text style={[styles.emptyTitle, { color: c.text }]}>No activity found</Text>
              <Text style={[styles.emptySub, { color: c.textMuted }]}>
                {searchQuery || selectedCategory !== 'all' || datePreset !== 'all'
                  ? 'Try adjusting your search or filters.'
                  : 'Tap + below to log your first transaction.'}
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

const styles = StyleSheet.create({
  sheet: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  countText: {
    fontSize: 11.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '700',
  },
  filterDot: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterDotText: {
    fontSize: 10,
    fontWeight: '800',
  },
  streamBar: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 3,
    gap: 3,
    marginBottom: 10,
  },
  streamTab: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  streamTabText: {
    fontSize: 11.5,
  },
  filterDrawer: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  sortTitle: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginTop: 8,
    marginBottom: 6,
  },
  sortWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  sortChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  sortChipText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  feedWrap: {
    position: 'relative',
    maxHeight: 520,
    marginTop: 4,
  },
  innerListScroll: {
    maxHeight: 520,
  },
  listContent: {
    paddingVertical: 2,
    paddingRight: 6,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 56,
    opacity: 0.7,
  },
  endBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
  },
  endText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12.5,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
});
