/**
 * @file BudgetVsActualChart.tsx
 * @description Budget utilization rows with semantic danger/warning/success tones (SRP).
 */
import React from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { ThemedText as Text } from '../primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/auth/AuthContext';
import { Colors, getCategoryColor, getCategoryIconName } from '../../constants/theme';
import { getCurrencySymbol } from '../../services/currency';
import { EMPTY_BUDGETS, formatWhole } from './chartFormatters';
import { styles } from './chartStyles';

// ─────────────────────────────────────────────────────────────────────────────
// 5. BUDGET VS ACTUAL GOVERNANCE BARS
// ─────────────────────────────────────────────────────────────────────────────

export interface BudgetVsActualItem {
  budgetId?: number;
  categoryId: number;
  categoryName: string;
  limit: number;
  budgetAmount?: number;
  spent: number;
  currentSpending?: number;
  percentage?: number;
  period?: string;
  intervalDays?: number;
  startDate?: string;
  endDate?: string;
}

interface BudgetVsActualProps {
  budgets: Array<BudgetVsActualItem>;
  onEditBudget?: (budget: BudgetVsActualItem) => void;
  onDeleteBudget?: (budget: BudgetVsActualItem) => void;
}

export const BudgetVsActualChart: React.FC<BudgetVsActualProps> = React.memo(({ budgets, onEditBudget, onDeleteBudget }) => {
  const { theme, currency, isStealthMode, themeColors } = useAuth();
  const c = themeColors || Colors[theme];
  const currSym = getCurrencySymbol(currency);

  const safeBudgets = budgets || EMPTY_BUDGETS;

  if (safeBudgets.length === 0) {
    return (
      <View style={[styles.emptyChartBox, { backgroundColor: c.card, borderColor: c.border }]}>
        <Ionicons name="shield-checkmark-outline" size={24} color={c.textMuted} style={{ marginBottom: 6 }} />
        <Text style={[styles.emptyChartText, { color: c.textMuted }]}>
          No category budgets set. Add spending caps from the Add tab.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.chartCard, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={styles.chartHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text display style={[styles.chartTitle, { color: c.text }]}>Budget vs actual</Text>
          <Text style={[styles.chartSub, { color: c.textMuted }]}>Active spending caps and utilization</Text>
        </View>
        <View style={[styles.pillBadge, { backgroundColor: c.accent + '1A' }]}>
          <Text style={[styles.pillBadgeText, { color: c.accent }]}>{safeBudgets.length} Caps</Text>
        </View>
      </View>

      <View style={styles.budgetList}>
        {safeBudgets.slice(0, 8).map((b, i) => {
          const limit = Math.max(1, Number(b.limit ?? b.budgetAmount ?? 0));
          const spent = Math.max(0, Number(b.spent ?? b.currentSpending ?? 0));
          const pct = Math.min(Math.round((spent / limit) * 100), 200);
          const isOver = spent > limit;
          const isNear = !isOver && pct >= 80;
          const barColor = isOver ? c.danger : isNear ? c.warning : c.success;
          const isLast = i === Math.min(safeBudgets.length, 8) - 1;

          return (
            <View
              key={b.budgetId ?? b.categoryId ?? i}
              style={[
                styles.budgetRow,
                !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border, paddingBottom: 14 },
              ]}
            >
              {/* Row 1: Category + Period badge on left, Edit/Delete actions on right */}
              <View style={styles.budgetTopRow}>
                <View style={styles.budgetTitleGroup}>
                  <Ionicons name={getCategoryIconName(b.categoryName)} size={17} color={barColor} />
                  <Text style={[styles.budgetName, { color: c.text }]} numberOfLines={1}>
                    {b.categoryName}
                  </Text>
                  {b.period && (
                    <View style={[styles.periodPill, { backgroundColor: c.fillSubtle }]}>
                      <Text style={[styles.periodPillText, { color: c.textMuted }]}>
                        {b.period === 'CUSTOM' ? `${b.intervalDays || 30}d` : b.period}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.budgetActions}>
                  {onEditBudget && (
                    <TouchableOpacity
                      onPress={() => onEditBudget(b)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Edit Budget"
                      style={[styles.budgetActionBtn, { backgroundColor: c.highlight + '14' }]}
                    >
                      <Ionicons name="pencil" size={13} color={c.highlight} />
                    </TouchableOpacity>
                  )}
                  {onDeleteBudget && (
                    <TouchableOpacity
                      onPress={() => onDeleteBudget(b)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Delete Budget"
                      style={[styles.budgetActionBtn, { backgroundColor: c.danger + '14' }]}
                    >
                      <Ionicons name="trash-outline" size={13} color={c.danger} />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Row 2: Progress bar */}
              <View style={[styles.budgetTrack, { backgroundColor: c.trackBg }]}>
                <View
                  style={[
                    styles.budgetFill,
                    {
                      width: `${Math.min(pct, 100)}%`,
                      backgroundColor: barColor,
                    },
                  ]}
                />
              </View>

              {/* Row 3: Utilization + Figures */}
              <View style={styles.budgetFootRow}>
                <Text style={[styles.budgetPctText, { color: barColor }]}>
                  {pct}% {isOver ? '· Exceeded' : isNear ? '· Near limit' : '· On track'}
                </Text>
                <Text style={[styles.budgetFigures, { color: isOver ? c.danger : c.textMuted }]}>
                  {formatWhole(spent, currSym, isStealthMode)} / {formatWhole(limit, currSym, isStealthMode)}
                </Text>
              </View>
            </View>
          );
        })}
        {safeBudgets.length > 8 && (
          <Text style={[styles.chartSub, { color: c.textMuted, marginBottom: 0, textAlign: 'center' }]}>
            Showing 8 of {safeBudgets.length} active category budgets
          </Text>
        )}
      </View>
    </View>
  );
});
BudgetVsActualChart.displayName = 'BudgetVsActualChart';
