/**
 * @file ActiveBudgetsList.tsx
 * @description Active category budgets list with edit/delete actions extracted from BudgetFormTab (SRP).
 */
import React, { memo } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { AppCard, CategoryIcon, SectionHeader } from '../../ui';
import type { ExistingBudgetItem } from '../../../hooks/forms/useBudgetForm';

export interface ActiveBudgetsListProps {
  colors: ThemeColors;
  currSymbol: string;
  existingBudgets: ExistingBudgetItem[];
  primaryOnCard: string;
  dangerOnCard: string;
  onEditBudget: (budget: ExistingBudgetItem) => void;
  onDeleteBudget: (budget: ExistingBudgetItem) => void;
}

/** Renders the list of configured category budgets with progress bars and edit/delete triggers. */
export const ActiveBudgetsList = memo(function ActiveBudgetsList({
  colors: c,
  currSymbol,
  existingBudgets,
  primaryOnCard,
  dangerOnCard,
  onEditBudget,
  onDeleteBudget,
}: ActiveBudgetsListProps) {
  if (existingBudgets.length === 0) return null;

  return (
    <View style={{ marginTop: 22 }}>
      <SectionHeader
        colors={c}
        title="Active budgets"
        count={existingBudgets.length}
        style={{ marginBottom: 12 }}
      />
      <View style={{ gap: 10 }}>
        {existingBudgets.map((b: ExistingBudgetItem, idx: number) => {
          const limitVal = Number(b.limit || 0);
          const spentVal = Number(b.spent || 0);
          const pct = limitVal > 0 ? Math.min(Math.round((spentVal / limitVal) * 100), 100) : 0;
          const barColor = pct >= 100 ? c.danger : pct >= 80 ? c.warning : c.primary;
          return (
            <AppCard key={b.budgetId || b.categoryId || idx} colors={c} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <CategoryIcon colors={c} name={b.categoryName} size="md" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>{b.categoryName}</Text>
                    <Text style={{ fontSize: 12, color: c.textMuted }}>
                      {b.period === 'CUSTOM'
                        ? `Every ${b.intervalDays || 30} days`
                        : (b.period || 'Monthly').charAt(0) + (b.period || 'Monthly').slice(1).toLowerCase()}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      onEditBudget(b);
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{ padding: 6 }}
                  >
                    <Ionicons name="pencil-outline" size={17} color={primaryOnCard} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => onDeleteBudget(b)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={{ padding: 6 }}
                  >
                    <Ionicons name="trash-outline" size={17} color={dangerOnCard} />
                  </TouchableOpacity>
                </View>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text numeric style={{ fontSize: 12.5, color: c.textMuted }}>
                  {currSymbol}{Math.round(spentVal).toLocaleString()} spent
                </Text>
                <Text numeric style={{ fontSize: 12.5, fontWeight: '700', color: ensureColorContrast(barColor, c.card, 4.5) }}>
                  {currSymbol}{Math.round(limitVal).toLocaleString()} · {pct}%
                </Text>
              </View>
              <View style={{ height: 6, backgroundColor: c.inputBg, borderRadius: 3, overflow: 'hidden' }}>
                <View style={{ width: `${pct}%`, height: '100%', backgroundColor: barColor, borderRadius: 3 }} />
              </View>
            </AppCard>
          );
        })}
      </View>
    </View>
  );
});
