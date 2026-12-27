/**
 * @file LoanItemCard.tsx
 * @description Single-accent loan adjustment card with tonal inset badges (no invisible
 * c.card-inside-c.card buttons) and PressScale tactile controls.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../primitives/ThemedText';
import { PressScale } from '../ui';
import { ThemeColors, ensureColorContrast } from '../../constants/theme';
import { LoanAdjustment } from '../../types/domain';
import { loansStyles as styles } from './loansStyles';

interface LoanItemCardProps {
  loan: LoanAdjustment;
  colors: ThemeColors;
  currSymbol: string;
  isLight: boolean;
  isStealthMode: boolean;
  onToggleSettle: (loan: LoanAdjustment) => void;
  onEdit: (loan: LoanAdjustment) => void;
  onDelete: (loan: LoanAdjustment) => void;
}

export const LoanItemCard: React.FC<LoanItemCardProps> = React.memo(({
  loan,
  colors: c,
  currSymbol,
  isStealthMode,
  onToggleSettle,
  onEdit,
  onDelete,
}) => {
  const isLent = loan.type === 'LENT';
  const typeColor = isLent ? c.success : c.danger;
  const typeInk = ensureColorContrast(typeColor, c.card, 4.5);
  const primaryInk = ensureColorContrast(c.primary, c.inputBg, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.inputBg, 4.5);

  const formatAmount = (val: number, prefix: string = '') => {
    if (isStealthMode) return `${prefix}${currSymbol}••••••`;
    return `${prefix}${currSymbol}${Number(val || 0).toLocaleString('en-IN', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })}`;
  };

  return (
    <View
      style={[
        styles.loanItemCard,
        {
          backgroundColor: c.card,
          opacity: loan.isSettled ? 0.72 : 1,
        },
      ]}
    >
      {/* Left: Avatar + Details */}
      <View style={styles.loanItemLeft}>
        <View
          style={[
            styles.avatarBadge,
            { backgroundColor: typeColor + '20' },
          ]}
        >
          <Ionicons
            name={isLent ? 'arrow-down-outline' : 'arrow-up-outline'}
            size={18}
            color={typeInk}
          />
        </View>
        <View style={styles.loanItemDetails}>
          <View style={styles.nameRow}>
            <Text style={[styles.counterpartyName, { color: c.text }]} numberOfLines={1}>
              {loan.counterparty}
            </Text>
            <View
              style={[
                styles.typeBadge,
                { backgroundColor: typeColor + '20' },
              ]}
            >
              <Text style={[styles.typeBadgeText, { color: typeInk }]}>
                {isLent ? 'Lent' : 'Borrowed'}
              </Text>
            </View>
          </View>
          <View style={styles.subInfoRow}>
            <Text numeric style={[styles.loanDateText, { color: c.textMuted }]}>
              {loan.adjustmentDate}
            </Text>
            {loan.dueDate ? (
              <>
                <Text style={[styles.dotSep, { color: c.textMuted }]}>·</Text>
                <Text numeric style={[styles.loanDateText, { color: ensureColorContrast(c.warning, c.card, 4.5) }]}>
                  Due {loan.dueDate}
                </Text>
              </>
            ) : null}
            {loan.notes ? (
              <>
                <Text style={[styles.dotSep, { color: c.textMuted }]}>·</Text>
                <Text
                  style={[styles.loanNotesText, { color: c.textMuted }]}
                  numberOfLines={1}
                >
                  {loan.notes}
                </Text>
              </>
            ) : null}
          </View>

          {loan.expenseId ? (
            <View style={[styles.linkedBadgeWrap, { backgroundColor: c.inputBg, borderWidth: 0 }]}>
              <Ionicons name="link-outline" size={11} color={primaryInk} />
              <Text style={[styles.linkedBadgeText, { color: c.text }]} numberOfLines={1}>
                {loan.expenseDescription || 'Expense'} ({currSymbol}{loan.expenseAmount || ''})
              </Text>
            </View>
          ) : null}

          {loan.reminderEnabled && !loan.isSettled ? (
            <View style={[styles.reminderBadgeWrap, { backgroundColor: c.cardTotalBg, borderWidth: 0 }]}>
              <Ionicons name="notifications-outline" size={11} color={primaryInk} />
              <Text style={[styles.reminderBadgeText, { color: primaryInk }]} numberOfLines={1}>
                Remind {loan.reminderFrequency || 'Once'} at {loan.reminderTime || '10:00'}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {/* Right: Amount + Status + Actions */}
      <View style={styles.loanItemRight}>
        <Text numeric style={[styles.loanAmountText, { color: typeInk }]}>
          {formatAmount(loan.amount, isLent ? '+' : '-')}
        </Text>

        <View style={styles.itemActionsRow}>
          <PressScale
            haptic="light"
            scaleTo={0.92}
            accessibilityLabel={loan.isSettled ? 'Reopen loan' : 'Mark settled'}
            onPress={() => onToggleSettle(loan)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={[
              styles.settleBtn,
              {
                backgroundColor: loan.isSettled ? c.inputBg : c.success + '24',
              },
            ]}
          >
            <Ionicons
              name={loan.isSettled ? 'reload-outline' : 'checkmark'}
              size={12}
              color={loan.isSettled ? c.textMuted : ensureColorContrast(c.success, c.card, 4.5)}
            />
            <Text
              style={[
                styles.settleBtnText,
                { color: loan.isSettled ? c.textMuted : ensureColorContrast(c.success, c.card, 4.5) },
              ]}
            >
              {loan.isSettled ? 'Settled' : 'Settle'}
            </Text>
          </PressScale>

          <PressScale
            haptic="light"
            scaleTo={0.9}
            accessibilityLabel={`Edit loan adjustment with ${loan.counterparty}`}
            onPress={() => onEdit(loan)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={[styles.iconActionBtn, { backgroundColor: c.inputBg }]}
          >
            <Ionicons name="pencil" size={13} color={primaryInk} />
          </PressScale>

          <PressScale
            haptic="light"
            scaleTo={0.9}
            accessibilityLabel={`Delete loan adjustment with ${loan.counterparty}`}
            onPress={() => onDelete(loan)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={[styles.iconActionBtn, { backgroundColor: c.inputBg }]}
          >
            <Ionicons name="trash-outline" size={13} color={dangerInk} />
          </PressScale>
        </View>
      </View>
    </View>
  );
});

LoanItemCard.displayName = 'LoanItemCard';
