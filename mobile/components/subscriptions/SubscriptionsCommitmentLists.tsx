/**
 * @file SubscriptionsCommitmentLists.tsx
 * @description Empty state and responsive 1/2-column commitment sections for SubscriptionsScreen.
 */
import React from 'react';
import { TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { RecurringItemCard } from './RecurringItemCard';
import { styles } from './subscriptionsScreenStyles';
import type {
  RecurringIncome,
  RecurringSavingsGoal,
  Subscription,
} from './subscriptionsTypes';

interface SubscriptionsCommitmentListsProps {
  colors: ThemeColors;
  currSym: string;
  isStealthMode: boolean;
  isAtLeastExpanded: boolean;
  activeTab: 'all' | 'expenses' | 'incomes' | 'savings';
  totalCommitmentCount: number;
  subscriptions: Subscription[];
  recurringIncomes: RecurringIncome[];
  recurringSavings: RecurringSavingsGoal[];
  monthlyIncomeTotal: number;
  monthlySavingsTotal: number;
  monthlyExpenseTotal: number;
  onAddCommitment: () => void;
  onEditIncome: (inc: RecurringIncome) => void;
  onDeleteIncome: (inc: RecurringIncome) => void;
  onEditSavingsGoal: (goal: RecurringSavingsGoal) => void;
  onDeleteSavingsGoal: (goal: RecurringSavingsGoal) => void;
  onDepositSavingsGoal: (goal: RecurringSavingsGoal) => void;
  onEditSubscription: (sub: Subscription) => void;
  onDeleteSubscription: (sub: Subscription) => void;
}

export const SubscriptionsCommitmentLists: React.FC<SubscriptionsCommitmentListsProps> = ({
  colors: c,
  currSym,
  isStealthMode,
  isAtLeastExpanded,
  activeTab,
  totalCommitmentCount,
  subscriptions,
  recurringIncomes,
  recurringSavings,
  monthlyIncomeTotal,
  monthlySavingsTotal,
  monthlyExpenseTotal,
  onAddCommitment,
  onEditIncome,
  onDeleteIncome,
  onEditSavingsGoal,
  onDeleteSavingsGoal,
  onDepositSavingsGoal,
  onEditSubscription,
  onDeleteSubscription,
}) => {
  if (totalCommitmentCount === 0) {
    return (
      <View style={[styles.emptyCard, { backgroundColor: c.card }]}>
        <View style={[styles.emptyIconBox, { backgroundColor: c.cardTotalBg }]}>
          <Ionicons name="repeat-outline" size={28} color={ensureColorContrast(c.primary, c.cardTotalBg, 4.5)} />
        </View>
        <Text display style={[styles.emptyTitle, { color: c.text }]}>No recurring items yet</Text>
        <Text style={[styles.emptyDesc, { color: c.textMuted }]}>
          Track salaries, chits, recurring deposits, and subscriptions in one view.
        </Text>
        <TouchableOpacity activeOpacity={0.8} onPress={onAddCommitment} style={[styles.emptyActionBtn, { backgroundColor: c.primary }]}>
          <Ionicons name="add" size={18} color={c.onPrimary} />
          <Text style={[styles.emptyActionBtnText, { color: c.onPrimary }]}>Add commitment</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const showExpenses = activeTab === 'all' || activeTab === 'expenses';
  const showIncomes = activeTab === 'all' || activeTab === 'incomes';
  const showSavings = activeTab === 'all' || activeTab === 'savings';

  const hasLeftColumn = (showIncomes && recurringIncomes.length > 0) || (showSavings && recurringSavings.length > 0);
  const hasRightColumn = showExpenses && subscriptions.length > 0;
  const useTwoColumnSplit = isAtLeastExpanded && hasLeftColumn && hasRightColumn;

  return (
    <View style={useTwoColumnSplit ? { flexDirection: 'row', alignItems: 'flex-start', gap: 20 } : undefined}>
      {hasLeftColumn && (
        <View style={useTwoColumnSplit ? { flex: 1, minWidth: 0 } : undefined}>
          {showIncomes && recurringIncomes.length > 0 && (
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionBadgeWrap}>
                  <Ionicons name="arrow-down-circle-outline" size={16} color={ensureColorContrast(c.success, c.bg, 4.5)} />
                  <Text style={[styles.sectionTitle, { color: c.text }]}>Recurring income</Text>
                </View>
                <Text numeric style={[styles.sectionSubtitle, { color: ensureColorContrast(c.success, c.bg, 4.5) }]}>
                  {isStealthMode ? `+${currSym}••••••/mo` : `+${currSym}${monthlyIncomeTotal.toLocaleString()}/mo`}
                </Text>
              </View>
              {recurringIncomes.map((inc) => (
                <RecurringItemCard
                  key={`inc-${inc.id}`}
                  item={inc}
                  type="income"
                  currSym={currSym}
                  isStealthMode={isStealthMode}
                  colors={c}
                  onEdit={() => onEditIncome(inc)}
                  onDelete={() => onDeleteIncome(inc)}
                />
              ))}
            </View>
          )}

          {showSavings && recurringSavings.length > 0 && (
            <View style={styles.sectionWrap}>
              <View style={styles.sectionHeaderRow}>
                <View style={styles.sectionBadgeWrap}>
                  <Ionicons name="shield-checkmark-outline" size={16} color={ensureColorContrast(c.warning, c.bg, 4.5)} />
                  <Text style={[styles.sectionTitle, { color: c.text }]}>Chits & deposits</Text>
                </View>
                <Text numeric style={[styles.sectionSubtitle, { color: ensureColorContrast(c.warning, c.bg, 4.5) }]}>
                  {isStealthMode ? `${currSym}••••••/mo` : `${currSym}${monthlySavingsTotal.toLocaleString()}/mo`}
                </Text>
              </View>
              {recurringSavings.map((goal) => (
                <RecurringItemCard
                  key={`sav-${goal.id}`}
                  item={goal}
                  type="savings"
                  currSym={currSym}
                  isStealthMode={isStealthMode}
                  colors={c}
                  onEdit={() => onEditSavingsGoal(goal)}
                  onDelete={() => onDeleteSavingsGoal(goal)}
                  onDeposit={(g) => onDepositSavingsGoal(g)}
                />
              ))}
            </View>
          )}
        </View>
      )}

      {hasRightColumn && (
        <View style={useTwoColumnSplit ? { flex: 1, minWidth: 0 } : undefined}>
          <View style={styles.sectionWrap}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionBadgeWrap}>
                <Ionicons name="repeat" size={16} color={ensureColorContrast(c.danger, c.bg, 4.5)} />
                <Text style={[styles.sectionTitle, { color: c.text }]}>Subscriptions</Text>
              </View>
              <Text numeric style={[styles.sectionSubtitle, { color: ensureColorContrast(c.danger, c.bg, 4.5) }]}>
                {isStealthMode ? `-${currSym}••••••/mo` : `-${currSym}${monthlyExpenseTotal.toLocaleString()}/mo`}
              </Text>
            </View>
            {subscriptions.map((sub) => (
              <RecurringItemCard
                key={`sub-${sub.id}`}
                item={sub}
                type="expense"
                currSym={currSym}
                isStealthMode={isStealthMode}
                colors={c}
                onEdit={() => onEditSubscription(sub)}
                onDelete={() => onDeleteSubscription(sub)}
              />
            ))}
          </View>
        </View>
      )}
    </View>
  );
};
