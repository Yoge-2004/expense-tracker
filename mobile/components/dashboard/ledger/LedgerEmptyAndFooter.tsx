/**
 * @file LedgerEmptyAndFooter.tsx
 * @description Loading/empty state card and pagination footer for DashboardLedger.
 */

import React, { memo } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors } from '../../../constants/theme';
import { SignaturePulseMark } from '../../ui/motion/SignatureLoader';
import { dashboardLedgerStyles as styles } from './dashboardLedgerStyles';

export interface LedgerEmptyStateProps {
  colors: ThemeColors;
  isLoading: boolean;
  isRefreshing: boolean;
  hasActiveFilters: boolean;
}

export const LedgerEmptyState = memo(function LedgerEmptyState({
  colors: c,
  isLoading,
  isRefreshing,
  hasActiveFilters,
}: LedgerEmptyStateProps) {
  if (isLoading || isRefreshing) {
    return (
      <View style={[styles.emptyBox, { backgroundColor: c.card }]}>
        <SignaturePulseMark color={c.primary} accentColor={c.accent} size="md" />
        <Text style={[styles.emptySub, { color: c.textMuted, marginTop: 12 }]}>
          Loading transactions...
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.emptyBox, { backgroundColor: c.card }]}>
      <Ionicons name="receipt-outline" size={32} color={c.textMuted} />
      <Text style={[styles.emptyTitle, { color: c.text }]}>No activity yet</Text>
      <Text style={[styles.emptySub, { color: c.textMuted }]}>
        {hasActiveFilters
          ? 'Try clearing your search or filters.'
          : 'Tap + below to record your first entry.'}
      </Text>
    </View>
  );
});

export interface LedgerListFooterProps {
  totalCount: number;
  displayLimit: number;
  onLoadMore: () => void;
  cardBg: string;
  textMuted: string;
  primaryInk: string;
}

export const LedgerListFooter = memo(function LedgerListFooter({
  totalCount,
  displayLimit,
  onLoadMore,
  cardBg,
  textMuted,
  primaryInk,
}: LedgerListFooterProps) {
  if (totalCount === 0) return null;

  if (displayLimit < totalCount) {
    const remaining = totalCount - displayLimit;
    return (
      <Pressable
        onPress={onLoadMore}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.loadMoreBtn,
          { backgroundColor: cardBg },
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
      <Text numeric style={[styles.endText, { color: textMuted }]}>
        {totalCount} transaction{totalCount === 1 ? '' : 's'} shown
      </Text>
    </View>
  );
});
