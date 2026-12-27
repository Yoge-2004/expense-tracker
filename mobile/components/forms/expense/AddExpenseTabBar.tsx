/**
 * @file AddExpenseTabBar.tsx
 * @description Hairline underline tab switcher for the Add Record screen (SRP).
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { screenStyles as styles } from '../screenStyles';
import type { AddRecordTab } from './AddExpenseSidePanel';

interface AddExpenseTabBarProps {
  colors: ThemeColors;
  activeTab: AddRecordTab;
  onSelectTab: (tab: AddRecordTab) => void;
}

/** Accessible hairline-underline tab switcher for Expense, Income, Goal, and Budget entry tabs. */
export function AddExpenseTabBar({ colors: c, activeTab, onSelectTab }: AddExpenseTabBarProps) {
  const tabs = [
    { id: 'expense', label: 'Expense', icon: 'receipt-outline', color: c.primary },
    { id: 'income', label: 'Income', icon: 'arrow-down-circle-outline', color: c.success },
    { id: 'savings', label: 'Goal', icon: 'flag-outline', color: c.warning },
    { id: 'budget', label: 'Budget', icon: 'pie-chart-outline', color: c.primary },
  ] as const;

  return (
    <View style={[styles.tabsWrap, { borderBottomColor: c.border }]} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        const ink = ensureColorContrast(tab.color, c.bg, 4.5);
        return (
          <TouchableOpacity
            key={tab.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              onSelectTab(tab.id);
            }}
            style={[styles.tabBtn, isActive && { borderBottomColor: ink }]}
          >
            <Ionicons name={tab.icon} size={15} color={isActive ? ink : c.textMuted} />
            <Text
              style={[
                styles.tabBtnText,
                {
                  color: isActive ? ink : c.textMuted,
                  fontWeight: isActive ? '700' : '500',
                },
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
