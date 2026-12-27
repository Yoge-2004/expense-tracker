/**
 * @file LedgerHeader.tsx
 * @description Open section header for DashboardLedger with activity count, optional help button,
 * and collapsible filter toggle button.
 */

import React, { memo } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, hitSlop } from '../../../constants/theme';
import { dashboardLedgerStyles as styles } from './dashboardLedgerStyles';

export interface LedgerHeaderProps {
  colors: ThemeColors;
  primaryInk: string;
  totalCount: number;
  showFilters: boolean;
  activeFilterCount: number;
  onToggleFilters: () => void;
  onOpenHelpGuide?: () => void;
}

export const LedgerHeader = memo(function LedgerHeader({
  colors: c,
  primaryInk,
  totalCount,
  showFilters,
  activeFilterCount,
  onToggleFilters,
  onOpenHelpGuide,
}: LedgerHeaderProps) {
  const filterTint = showFilters || activeFilterCount > 0 ? primaryInk : c.textMuted;

  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Text display style={[styles.title, { color: c.text }]}>Activity</Text>
        <Text numeric style={[styles.countText, { color: primaryInk }]}>
          {totalCount}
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
          onPress={onToggleFilters}
          hitSlop={hitSlop.sm}
          accessibilityRole="button"
          accessibilityState={{ expanded: showFilters }}
          accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} active` : 'Filters'}
          style={({ pressed }) => [styles.filterBtn, pressed && { opacity: 0.65 }]}
        >
          <Ionicons
            name={showFilters ? 'options' : 'options-outline'}
            size={16}
            color={filterTint}
          />
          <Text style={[styles.filterText, { color: filterTint }]}>
            Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Text>
        </Pressable>
      </View>
    </View>
  );
});
