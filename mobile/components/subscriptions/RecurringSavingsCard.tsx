/**
 * @file RecurringSavingsCard.tsx
 * @description Chit Fund / Recurring Deposit commitment card extracted from {@link ./RecurringItemCard} (SRP).
 */
import React, { memo } from 'react';
import { View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { SwipeableCard } from '../SwipeableCard';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { RecurringSavingsGoal, getDaysUntil } from './subscriptionsTypes';
import { formatRecurringFreq, recurringItemCardStyles as styles } from './recurringItemCardStyles';

export interface RecurringSavingsCardProps {
  goal: RecurringSavingsGoal;
  currSym: string;
  isStealthMode: boolean;
  colors: ThemeColors;
  onEdit: () => void;
  onDelete: () => void;
  onDeposit?: (goal: RecurringSavingsGoal) => void;
}

export const RecurringSavingsCard = memo(function RecurringSavingsCard({
  goal,
  currSym,
  isStealthMode,
  colors: c,
  onEdit,
  onDelete,
  onDeposit,
}: RecurringSavingsCardProps) {
  const dangerInk = ensureColorContrast(c.danger, c.card, 4.5);
  const warnInk = ensureColorContrast(c.warning, c.card, 4.5);
  const days = getDaysUntil(goal.nextDueDate);
  const isUrgent = days <= 3 && days >= 0;
  const isOverdue = days < 0;
  const target = Number(goal.targetAmount || 0);
  const current = Number(goal.currentAmount || 0);
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;

  return (
    <SwipeableCard onEdit={onEdit} onDelete={onDelete} editColor={c.warning}>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        <View style={styles.topRow}>
          <View style={styles.leftMeta}>
            <View style={[styles.iconBox, { backgroundColor: c.warning + '18' }]}>
              <Ionicons name="shield-checkmark-outline" size={18} color={warnInk} />
            </View>
            <View style={styles.textMeta}>
              <Text style={[styles.title, { color: c.text }]}>{goal.name}</Text>
              <View style={styles.subRow}>
                <Text style={[styles.catBadgeText, { color: warnInk }]}>Chit / RD</Text>
                <Text style={[styles.dot, { color: c.textMuted }]}>·</Text>
                <Text style={[styles.freqText, { color: c.textMuted }]}>
                  {formatRecurringFreq(goal.frequency, goal.intervalDays)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.rightMeta}>
            <Text numeric style={[styles.amount, { color: warnInk }]}>
              {isStealthMode
                ? `${currSym}••••••`
                : `${currSym}${Number(goal.recurringAmount || 0).toLocaleString('en-IN')}`}
            </Text>
            <Text style={{ fontSize: 11, color: c.textMuted }}>per cycle</Text>
          </View>
        </View>

        <View style={styles.progressWrap}>
          <View style={styles.progressMeta}>
            <Text numeric style={[styles.progressVal, { color: c.textMuted }]}>
              {isStealthMode
                ? `Saved ${currSym}••••••`
                : `${currSym}${current.toLocaleString()} of ${currSym}${target.toLocaleString()}`}
            </Text>
            <Text numeric style={[styles.progressPct, { color: warnInk }]}>{pct}%</Text>
          </View>
          <View style={[styles.progressTrack, { backgroundColor: c.inputBg }]}>
            <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: c.warning }]} />
          </View>
        </View>

        <View style={[styles.bottomRow, { borderTopColor: c.border }]}>
          <View
            style={[
              styles.dueBadge,
              { backgroundColor: isUrgent || isOverdue ? c.warning + '1F' : c.inputBg },
            ]}
          >
            <Ionicons
              name={isUrgent ? 'flame-outline' : 'alarm-outline'}
              size={12}
              color={isUrgent || isOverdue ? warnInk : c.textMuted}
            />
            <Text
              numeric
              style={[
                styles.dueBadgeText,
                { color: isUrgent || isOverdue ? warnInk : c.textMuted },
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
              accessibilityLabel="Edit chit plan"
            >
              <Ionicons name="pencil-outline" size={14} color={warnInk} />
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={onDelete}
              style={[styles.actionBtn, { backgroundColor: c.inputBg }]}
              accessibilityRole="button"
              accessibilityLabel="Delete chit plan"
            >
              <Ionicons name="trash-outline" size={14} color={dangerInk} />
            </TouchableOpacity>
            {onDeposit && (
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => onDeposit(goal)}
                style={[styles.depositBtn, { backgroundColor: c.warning }]}
                accessibilityRole="button"
                accessibilityLabel="Deposit installment"
              >
                <Ionicons name="add-circle-outline" size={13} color={c.onWarning} />
                <Text style={[styles.depositBtnText, { color: c.onWarning }]}>Deposit</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>
    </SwipeableCard>
  );
});

RecurringSavingsCard.displayName = 'RecurringSavingsCard';
