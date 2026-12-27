/**
 * @file AddExpenseSidePanel.tsx
 * @description Contextual workspace overview panel displayed alongside the form on expanded screens (SRP).
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';

export type AddRecordTab = 'expense' | 'income' | 'savings' | 'budget';

interface AddExpenseSidePanelProps {
  colors: ThemeColors;
  activeTab: AddRecordTab;
  isEditMode: boolean;
  currency: string;
  currSymbol: string;
  categoryCount: number;
  onManageCategories: () => void;
}

/** Side summary card for >= 840dp screens showing active record type, currency, and category shortcut. */
export function AddExpenseSidePanel({
  colors: c,
  activeTab,
  isEditMode,
  currency,
  currSymbol,
  categoryCount,
  onManageCategories,
}: AddExpenseSidePanelProps) {
  return (
    <View
      style={{
        flex: 0.85,
        minWidth: 260,
        backgroundColor: c.card,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: c.border,
        padding: 20,
        gap: 14,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons
          name={isEditMode ? 'create-outline' : 'sparkles-outline'}
          size={17}
          color={ensureColorContrast(c.primary, c.card, 4.5)}
        />
        <Text style={{ color: c.text, fontSize: 15, fontWeight: '700' }}>
          {isEditMode ? 'Editing context' : 'Entry overview'}
        </Text>
      </View>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: c.textMuted, fontSize: 12.5 }}>Record type</Text>
          <Text style={{ color: c.text, fontSize: 13, fontWeight: '600', textTransform: 'capitalize' }}>
            {activeTab}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: c.textMuted, fontSize: 12.5 }}>Currency</Text>
          <Text numeric style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
            {currency} ({currSymbol})
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ color: c.textMuted, fontSize: 12.5 }}>Categories loaded</Text>
          <Text numeric style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
            {categoryCount}
          </Text>
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: c.border }} />

      <Text style={{ color: c.textMuted, fontSize: 12.5, lineHeight: 18 }}>
        {activeTab === 'expense'
          ? 'Log one-off or recurring expenses, attach receipts, or switch to a spending cap anytime.'
          : activeTab === 'income'
          ? 'Track salary inflows, reimbursements, or recurring credits to keep your monthly net accurate.'
          : activeTab === 'savings'
          ? 'Set a target amount and optional monthly deposit cadence to track goal momentum.'
          : 'Assign a monthly spending limit per category to surface pacing alerts on your dashboard.'}
      </Text>

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onManageCategories}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingVertical: 11,
          paddingHorizontal: 14,
          borderRadius: 12,
          backgroundColor: c.fillSubtle,
          borderWidth: 1,
          borderColor: c.border,
        }}
      >
        <Ionicons name="pricetags-outline" size={16} color={ensureColorContrast(c.primary, c.fillSubtle, 4.5)} />
        <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>
          Manage categories
        </Text>
      </TouchableOpacity>
    </View>
  );
}
