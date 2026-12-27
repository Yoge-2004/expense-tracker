/**
 * @file LedgerFilterDrawer.tsx
 * @description Collapsible filter drawer containing category/date preset controls and sort order chips.
 */

import React, { memo } from 'react';
import { Pressable, View } from 'react-native';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { CategoryPillsBar, DatePresetType } from '../../categories/CategoryPillsBar';
import { dashboardLedgerStyles as styles } from './dashboardLedgerStyles';

export type LedgerSortOption = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc';

const SORT_OPTIONS: ReadonlyArray<{ id: LedgerSortOption; label: string }> = [
  { id: 'date-desc', label: 'Latest' },
  { id: 'date-asc', label: 'Oldest' },
  { id: 'amount-desc', label: 'Highest' },
  { id: 'amount-asc', label: 'Lowest' },
];

export interface LedgerFilterDrawerProps {
  colors: ThemeColors;
  categories: { id: number; name: string }[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  datePreset: DatePresetType;
  onSelectDatePreset: (preset: DatePresetType) => void;
  startDate: string;
  onStartDateChange: (d: string) => void;
  endDate: string;
  onEndDateChange: (d: string) => void;
  sortOption: LedgerSortOption;
  setSortOption: (sort: LedgerSortOption) => void;
}

export const LedgerFilterDrawer = memo(function LedgerFilterDrawer({
  colors: c,
  categories,
  selectedCategory,
  onSelectCategory,
  datePreset,
  onSelectDatePreset,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
  sortOption,
  setSortOption,
}: LedgerFilterDrawerProps) {
  return (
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
        {SORT_OPTIONS.map((s) => {
          const isSelected = sortOption === s.id;
          return (
            <Pressable
              key={s.id}
              onPress={() => setSortOption(s.id)}
              style={[
                styles.sortChip,
                { backgroundColor: isSelected ? c.primary : c.inputBg },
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
  );
});
