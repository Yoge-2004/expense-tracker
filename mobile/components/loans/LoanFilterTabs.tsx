/**
 * @file LoanFilterTabs.tsx
 * @description Horizontal scrollable filter pills for peer loans.
 * Adheres to Single Responsibility Principle (SRP).
 */

import React from 'react';
import { ScrollView } from 'react-native';
import { ThemeColors } from '../../constants/theme';
import { AppChip } from '../ui';
import { LoanFilterTab } from './loansTypes';
import { loansStyles as styles } from './loansStyles';

interface LoanFilterTabsProps {
  activeFilter: LoanFilterTab;
  onSelectFilter: (tab: LoanFilterTab) => void;
  colors: ThemeColors;
  theme: 'light' | 'dark';
}

const TABS: { key: LoanFilterTab; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'LENT', label: 'Owed to you' },
  { key: 'BORROWED', label: 'You owe' },
  { key: 'PENDING', label: 'Pending' },
];

export const LoanFilterTabs: React.FC<LoanFilterTabsProps> = React.memo(({
  activeFilter,
  onSelectFilter,
  colors: c,
  theme: _theme,
}) => {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterBarScroll}
      style={styles.filterBarScrollContainer}
    >
      {TABS.map((tab) => (
        <AppChip
          key={tab.key}
          colors={c}
          label={tab.label}
          selected={activeFilter === tab.key}
          onPress={() => onSelectFilter(tab.key)}
          accessibilityLabel={`Filter by ${tab.label}`}
        />
      ))}
    </ScrollView>
  );
});

LoanFilterTabs.displayName = 'LoanFilterTabs';
