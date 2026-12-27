/**
 * @file SubscriptionsSegmentFilter.tsx
 * @description Hairline underline filter tabs for Subscriptions and Commitments.
 */

import React, { memo } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast, radius } from '../../constants/theme';
import { SubscriptionFilterTab } from './subscriptionsTypes';

export interface SubscriptionsSegmentFilterProps {
  activeTab: SubscriptionFilterTab;
  onSelectTab: (tab: SubscriptionFilterTab) => void;
  totalCount: number;
  subscriptionsCount: number;
  incomesCount: number;
  savingsCount: number;
  colors: ThemeColors;
}

export const SubscriptionsSegmentFilter = memo(function SubscriptionsSegmentFilter({
  activeTab,
  onSelectTab,
  totalCount,
  subscriptionsCount,
  incomesCount,
  savingsCount,
  colors: c,
}: SubscriptionsSegmentFilterProps) {
  const tabs: Array<{ id: SubscriptionFilterTab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: totalCount },
    { id: 'expenses', label: 'Subs', count: subscriptionsCount },
    { id: 'incomes', label: 'Income', count: incomesCount },
    { id: 'savings', label: 'Savings', count: savingsCount },
  ];

  const handlePress = (tabId: SubscriptionFilterTab) => {
    if (tabId !== activeTab) {
      Haptics.selectionAsync().catch(() => {});
      onSelectTab(tabId);
    }
  };

  const activeInk = ensureColorContrast(c.primary, c.bg, 4.5);

  return (
    <View style={[styles.filterBar, { borderBottomColor: c.border }]} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <TouchableOpacity
            key={tab.id}
            activeOpacity={0.8}
            onPress={() => handlePress(tab.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={`${tab.label} filter, ${tab.count} items`}
            style={[
              styles.filterTab,
              isActive && { borderBottomColor: activeInk },
            ]}
          >
            <Text
              style={[
                styles.filterTabText,
                {
                  color: isActive ? activeInk : c.textMuted,
                  fontWeight: isActive ? '700' : '500',
                },
              ]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
            <View
              style={[
                styles.countBadge,
                {
                  backgroundColor: isActive ? c.primary : c.cardHover,
                },
              ]}
            >
              <Text
                numeric
                style={[
                  styles.countBadgeText,
                  { color: isActive ? c.onPrimary : c.textMuted },
                ]}
              >
                {tab.count}
              </Text>
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
});

SubscriptionsSegmentFilter.displayName = 'SubscriptionsSegmentFilter';

const styles = StyleSheet.create({
  filterBar: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 18,
    gap: 2,
  },
  filterTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    paddingHorizontal: 4,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    minHeight: 46,
    gap: 5,
  },
  filterTabText: {
    fontSize: 12.5,
  },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    minWidth: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
});
