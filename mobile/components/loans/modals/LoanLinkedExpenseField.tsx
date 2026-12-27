/**
 * @file LoanLinkedExpenseField.tsx
 * @description Optional linked-expense selector / summary card for LoanFormModal.
 */

import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { PressScale } from '../../ui';
import { ThemeColors } from '../../../constants/theme';
import { LoanExpenseCandidate } from '../loansTypes';
import { loanFormStyles as styles } from './loanFormStyles';

interface LoanLinkedExpenseFieldProps {
  colors: ThemeColors;
  primaryInk: string;
  currSymbol: string;
  formExpenseId: number | null;
  selectedExpenseObj: LoanExpenseCandidate | null;
  hasExpenses: boolean;
  onClearLinkedExpense: () => void;
  onOpenExpensePicker: () => void;
}

export const LoanLinkedExpenseField: React.FC<LoanLinkedExpenseFieldProps> = React.memo(({
  colors: c,
  primaryInk,
  currSymbol,
  formExpenseId,
  selectedExpenseObj,
  hasExpenses,
  onClearLinkedExpense,
  onOpenExpensePicker,
}) => (
  <View style={styles.field}>
    <View style={styles.sectionLabelRow}>
      <Text style={[styles.label, { color: c.textMuted }]}>
        Linked expense (optional)
      </Text>
      {formExpenseId ? (
        <PressScale
          onPress={onClearLinkedExpense}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel="Clear linked expense"
        >
          <Text style={{ fontSize: 12, color: c.accent, fontWeight: '700' }}>Clear</Text>
        </PressScale>
      ) : null}
    </View>

    {formExpenseId && selectedExpenseObj ? (
      <View style={[styles.selectedExpCard, { backgroundColor: c.cardTotalBg }]}>
        <Ionicons name="link" size={16} color={primaryInk} />
        <View style={styles.flexOne}>
          <Text style={[styles.selectedExpTitle, { color: c.text }]} numberOfLines={1}>
            {selectedExpenseObj.description || 'Expense'}
          </Text>
          <Text style={[styles.selectedExpSub, { color: c.textMuted }]} numeric>
            {currSymbol}{Number(selectedExpenseObj.amount).toLocaleString()} · {selectedExpenseObj.expenseDate}
          </Text>
        </View>
        <PressScale onPress={onOpenExpensePicker} accessibilityLabel="Change linked expense">
          <Text style={{ color: primaryInk, fontSize: 12.5, fontWeight: '700' }}>Change</Text>
        </PressScale>
      </View>
    ) : (
      <PressScale
        haptic="light"
        scaleTo={0.98}
        onPress={onOpenExpensePicker}
        accessibilityLabel="Choose from recent expenses"
        style={[styles.linkExpenseBtn, { backgroundColor: c.inputBg }]}
      >
        <Ionicons name="link-outline" size={16} color={primaryInk} />
        <Text style={[styles.linkExpenseText, { color: c.text }]}>
          {hasExpenses ? 'Pick from recent expenses…' : 'No past expenses recorded yet'}
        </Text>
        <Ionicons name="chevron-forward" size={15} color={c.textMuted} />
      </PressScale>
    )}
  </View>
));

LoanLinkedExpenseField.displayName = 'LoanLinkedExpenseField';
