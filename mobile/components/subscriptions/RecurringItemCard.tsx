/**
 * @file RecurringItemCard.tsx
 * @description Tonal Material 3 card component for recurring commitments:
 * - Subscriptions (outflows)
 * - Inflows (recurring income streams)
 * - Chit Funds & Recurring Deposits (delegated to {@link ./RecurringSavingsCard})
 */

import React, { memo } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { SwipeableCard } from '../SwipeableCard';
import { ThemeColors, ensureColorContrast, getCategoryColor } from '../../constants/theme';
import { CategoryIcon } from '../ui/CategoryIcon';
import {
  Subscription,
  RecurringIncome,
  RecurringSavingsGoal,
  getDaysUntil,
} from './subscriptionsTypes';
import { RecurringSavingsCard } from './RecurringSavingsCard';
import { formatRecurringFreq, recurringItemCardStyles as styles } from './recurringItemCardStyles';

export type CommitmentType = 'expense' | 'income' | 'savings';

export interface RecurringItemCardProps {
  item: Subscription | RecurringIncome | RecurringSavingsGoal;
  type: CommitmentType;
  currSym: string;
  isStealthMode: boolean;
  colors: ThemeColors;
  onEdit: () => void;
  onDelete: () => void;
  onDeposit?: (goal: RecurringSavingsGoal) => void;
}

export const RecurringItemCard = memo(function RecurringItemCard({
  item,
  type,
  currSym,
  isStealthMode,
  colors: c,
  onEdit,
  onDelete,
  onDeposit,
}: RecurringItemCardProps) {
  if (type === 'savings') {
    return (
      <RecurringSavingsCard
        goal={item as RecurringSavingsGoal}
        currSym={currSym}
        isStealthMode={isStealthMode}
        colors={c}
        onEdit={onEdit}
        onDelete={onDelete}
        onDeposit={onDeposit}
      />
    );
  }

  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);
  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const successInk = ensureColorContrast(c.success, c.card, 4.5);
  const warnInk = ensureColorContrast(c.warning, c.card, 4.5);

  if (type === 'income') {
    const inc = item as RecurringIncome;
    const days = getDaysUntil(inc.nextDueDate);
    const isToday = days === 0;

    return (
      <SwipeableCard onEdit={onEdit} onDelete={onDelete} editColor={c.success}>
        <View style={[styles.card, { backgroundColor: c.card }]}>
          <View style={styles.topRow}>
            <View style={styles.leftMeta}>
              <View style={[styles.iconBox, { backgroundColor: c.success + '18' }]}>
                <Ionicons name="arrow-down-outline" size={18} color={successInk} />
              </View>
              <View style={styles.textMeta}>
                <Text style={[styles.title, { color: c.text }]}>{inc.source}</Text>
                <View style={styles.subRow}>
                  <Text style={[styles.catBadgeText, { color: successInk }]}>Recurring income</Text>
                  <Text style={[styles.dot, { color: c.textMuted }]}>·</Text>
                  <Text style={[styles.freqText, { color: c.textMuted }]}>
                    {formatRecurringFreq(inc.frequency, inc.intervalDays)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.rightMeta}>
              <Text numeric style={[styles.amount, { color: successInk }]}>
                {isStealthMode
                  ? `+${currSym}••••••`
                  : `+${currSym}${Number(inc.amount || 0).toLocaleString('en-IN')}`}
              </Text>
            </View>
          </View>

          <View style={[styles.bottomRow, { borderTopColor: c.border }]}>
            <View
              style={[
                styles.dueBadge,
                { backgroundColor: isToday ? c.success + '1F' : c.inputBg },
              ]}
            >
              <Ionicons name="calendar-outline" size={12} color={isToday ? successInk : c.textMuted} />
              <Text numeric style={[styles.dueBadgeText, { color: isToday ? successInk : c.textMuted }]}>
                {days === 999
                  ? 'Active'
                  : days === 0
                  ? 'Due today'
                  : days < 0
                  ? `Due ${Math.abs(days)}d ago`
                  : `In ${days} days`}
              </Text>
            </View>

            <View style={styles.actions}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={onEdit}
                style={[styles.actionBtn, { backgroundColor: c.inputBg }]}
                accessibilityRole="button"
                accessibilityLabel="Edit income stream"
              >
                <Ionicons name="pencil-outline" size={14} color={primaryInk} />
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={onDelete}
                style={[styles.actionBtn, { backgroundColor: c.inputBg }]}
                accessibilityRole="button"
                accessibilityLabel="Delete income stream"
              >
                <Ionicons name="trash-outline" size={14} color={dangerInk} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </SwipeableCard>
    );
  }

  const sub = item as Subscription;
  const days = getDaysUntil(sub.nextDueDate);
  const isUrgent = days <= 3 && days >= 0;
  const isOverdue = days < 0;
  const catColor = ensureColorContrast(
    getCategoryColor(sub.categoryName || '', undefined, c.paletteColors).color,
    c.card,
    4.5
  );

  return (
    <SwipeableCard onEdit={onEdit} onDelete={onDelete}>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        <View style={styles.topRow}>
          <View style={styles.leftMeta}>
            <CategoryIcon colors={c} name={sub.categoryName || 'General'} size="md" shape="squircle" />
            <View style={styles.textMeta}>
              <Text style={[styles.title, { color: c.text }]}>{sub.description}</Text>
              <View style={styles.subRow}>
                <Text style={[styles.catBadgeText, { color: catColor }]}>
                  {sub.categoryName || 'General'}
                </Text>
                <Text style={[styles.dot, { color: c.textMuted }]}>·</Text>
                <Text style={[styles.freqText, { color: c.textMuted }]}>
                  {formatRecurringFreq(sub.frequency, sub.intervalDays)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.rightMeta}>
            <Text numeric style={[styles.amount, { color: c.text }]}>
              {isStealthMode
                ? `${currSym}••••••`
                : `-${currSym}${Number(sub.amount || 0).toLocaleString('en-IN')}`}
            </Text>
          </View>
        </View>

        <View style={[styles.bottomRow, { borderTopColor: c.border }]}>
          <View
            style={[
              styles.dueBadge,
              { backgroundColor: isUrgent ? c.danger + '1A' : isOverdue ? c.warning + '1F' : c.inputBg },
            ]}
          >
            <Ionicons
              name={isUrgent ? 'flame-outline' : 'alarm-outline'}
              size={12}
              color={isUrgent ? dangerInk : isOverdue ? warnInk : c.textMuted}
            />
            <Text
              numeric
              style={[
                styles.dueBadgeText,
                { color: isUrgent ? dangerInk : isOverdue ? warnInk : c.textMuted },
              ]}
            >
              {days === 999
                ? 'Active'
                : isOverdue
                ? `${Math.abs(days)}d overdue`
                : days === 0
                ? 'Due today'
                : `Due in ${days}d`}
            </Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={onEdit}
              style={[styles.actionBtn, { backgroundColor: c.inputBg }]}
              accessibilityRole="button"
              accessibilityLabel="Edit subscription"
            >
              <Ionicons name="pencil-outline" size={14} color={primaryInk} />
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={onDelete}
              style={[styles.actionBtn, { backgroundColor: c.inputBg }]}
              accessibilityRole="button"
              accessibilityLabel="Delete subscription"
            >
              <Ionicons name="trash-outline" size={14} color={dangerInk} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </SwipeableCard>
  );
});

RecurringItemCard.displayName = 'RecurringItemCard';
