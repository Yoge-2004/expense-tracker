/**
 * @file RecurringItemCard.tsx
 * @description Tonal Material 3 card component for recurring commitments:
 * - Subscriptions (outflows)
 * - Inflows (recurring income streams)
 * - Chit Funds & Recurring Deposits (savings goals)
 */

import React, { memo } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../ThemedText';
import { SwipeableCard } from '../SwipeableCard';
import { ThemeColors, ensureColorContrast, getCategoryColor, radius } from '../../constants/theme';
import { CategoryIcon } from '../ui/CategoryIcon';
import {
  Subscription,
  RecurringIncome,
  RecurringSavingsGoal,
  getDaysUntil,
} from './subscriptionsTypes';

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

const formatFreq = (frequency?: string, intervalDays?: number) => {
  if (frequency === 'CUSTOM' && intervalDays) return `Every ${intervalDays}d`;
  const raw = frequency || 'MONTHLY';
  return (raw.charAt(0) + raw.slice(1).toLowerCase()).replace('_', '-');
};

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
                    {formatFreq(inc.frequency, inc.intervalDays)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.rightMeta}>
              <Text numeric style={[styles.amount, { color: successInk }]}>
                {isStealthMode ? `+${currSym}••••••` : `+${currSym}${Number(inc.amount || 0).toLocaleString('en-IN')}`}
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
              <Ionicons
                name="calendar-outline"
                size={12}
                color={isToday ? successInk : c.textMuted}
              />
              <Text
                numeric
                style={[
                  styles.dueBadgeText,
                  { color: isToday ? successInk : c.textMuted },
                ]}
              >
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

  if (type === 'savings') {
    const goal = item as RecurringSavingsGoal;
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
                    {formatFreq(goal.frequency, goal.intervalDays)}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.rightMeta}>
              <Text numeric style={[styles.amount, { color: warnInk }]}>
                {isStealthMode ? `${currSym}••••••` : `${currSym}${Number(goal.recurringAmount || 0).toLocaleString('en-IN')}`}
              </Text>
              <Text style={{ fontSize: 11, color: c.textMuted }}>per cycle</Text>
            </View>
          </View>

          <View style={styles.progressWrap}>
            <View style={styles.progressMeta}>
              <Text numeric style={[styles.progressVal, { color: c.textMuted }]}>
                {isStealthMode ? `Saved ${currSym}••••••` : `${currSym}${current.toLocaleString()} of ${currSym}${target.toLocaleString()}`}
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
  }

  // Fallback: type === 'expense' (Subscription)
  const sub = item as Subscription;
  const days = getDaysUntil(sub.nextDueDate);
  const isUrgent = days <= 3 && days >= 0;
  const isOverdue = days < 0;
  const catColor = ensureColorContrast(getCategoryColor(sub.categoryName || '', undefined, c.paletteColors).color, c.card, 4.5);

  return (
    <SwipeableCard onEdit={onEdit} onDelete={onDelete}>
      <View style={[styles.card, { backgroundColor: c.card }]}>
        <View style={styles.topRow}>
          <View style={styles.leftMeta}>
            <CategoryIcon
              colors={c}
              name={sub.categoryName || 'General'}
              size="md"
              shape="squircle"
            />
            <View style={styles.textMeta}>
              <Text style={[styles.title, { color: c.text }]}>{sub.description}</Text>
              <View style={styles.subRow}>
                <Text style={[styles.catBadgeText, { color: catColor }]}>
                  {sub.categoryName || 'General'}
                </Text>
                <Text style={[styles.dot, { color: c.textMuted }]}>·</Text>
                <Text style={[styles.freqText, { color: c.textMuted }]}>
                  {formatFreq(sub.frequency, sub.intervalDays)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.rightMeta}>
            <Text numeric style={[styles.amount, { color: c.text }]}>
              {isStealthMode ? `${currSym}••••••` : `-${currSym}${Number(sub.amount || 0).toLocaleString('en-IN')}`}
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

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    padding: 15,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  leftMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textMeta: {
    flex: 1,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  catBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  dot: {
    fontSize: 11,
  },
  freqText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  rightMeta: {
    alignItems: 'flex-end',
    marginLeft: 8,
  },
  amount: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  progressWrap: {
    marginTop: 12,
  },
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  progressVal: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  progressPct: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  dueBadgeText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  actionBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  depositBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  depositBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
});
