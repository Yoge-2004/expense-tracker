/**
 * @file LoanExpensePickerModal.tsx
 * @description Standardized bottom sheet for linking past expenses to peer loans.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { AnimatedSheetModal, AppInput, ModalHeader, PressScale } from '../../ui';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { LoanExpenseCandidate } from '../loansTypes';
import { loanExpensePickerStyles as styles } from './loanExpensePickerStyles';

interface LoanExpensePickerModalProps {
  visible: boolean;
  expenses: LoanExpenseCandidate[];
  colors: ThemeColors;
  currSymbol: string;
  initialFilterTab?: 'ALL' | 'LOAN';
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onSelectExpense: (exp: LoanExpenseCandidate) => void;
}

export const LoanExpensePickerModal: React.FC<LoanExpensePickerModalProps> = React.memo(({
  visible,
  expenses,
  colors: c,
  currSymbol,
  initialFilterTab = 'ALL',
  title = 'Link past expense',
  subtitle = 'Connect a bill split or loan expense',
  onClose,
  onSelectExpense,
}) => {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const [expenseSearchQuery, setExpenseSearchQuery] = useState('');
  const [expenseFilterTab, setExpenseFilterTab] = useState<'ALL' | 'LOAN'>(initialFilterTab);
  const primaryInk = ensureColorContrast(c.primary, c.cardTotalBg, 4.5);

  useEffect(() => {
    if (visible) {
      setExpenseFilterTab(initialFilterTab);
      setExpenseSearchQuery('');
    }
  }, [visible, initialFilterTab]);

  const loanCategoryExpenses = useMemo(() => {
    return expenses.filter((e) => {
      const cat = (e.categoryName || '').toLowerCase();
      const desc = (e.description || '').toLowerCase();
      return cat.includes('loan') || cat.includes('borrow') || desc.includes('loan to') || desc.includes('loan from');
    });
  }, [expenses]);

  const filteredExpensesList = useMemo(() => {
    let list = expenseFilterTab === 'LOAN' ? loanCategoryExpenses : expenses;
    if (expenseSearchQuery.trim()) {
      const q = expenseSearchQuery.toLowerCase().trim();
      list = list.filter(
        (e) =>
          (e.description || '').toLowerCase().includes(q) ||
          (e.categoryName || '').toLowerCase().includes(q) ||
          String(e.amount).includes(q)
      );
    }
    return list;
  }, [expenses, loanCategoryExpenses, expenseFilterTab, expenseSearchQuery]);

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          maxHeight: Math.round(windowHeight * 0.85),
          paddingBottom: Math.max(18, insets.bottom + 12),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title={title}
        subtitle={subtitle}
        icon="link-outline"
        onClose={onClose}
        closeLabel="Close picker"
      />

      <AppInput
        colors={c}
        icon="search-outline"
        placeholder="Search by description or category…"
        value={expenseSearchQuery}
        onChangeText={setExpenseSearchQuery}
        trailing={
          expenseSearchQuery ? (
            <PressScale
              onPress={() => setExpenseSearchQuery('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Clear search text"
            >
              <Ionicons name="close-circle" size={18} color={c.textMuted} />
            </PressScale>
          ) : undefined
        }
      />

      <View style={styles.filterRow}>
        <PressScale
          haptic="selection"
          scaleTo={0.94}
          onPress={() => setExpenseFilterTab('ALL')}
          style={[
            styles.tabPill,
            { backgroundColor: expenseFilterTab === 'ALL' ? c.primary : c.inputBg },
          ]}
          accessibilityState={{ selected: expenseFilterTab === 'ALL' }}
          accessibilityLabel={`All expenses, ${expenses.length} available`}
        >
          <Text
            style={[
              styles.tabText,
              { color: expenseFilterTab === 'ALL' ? c.onPrimary : c.text },
            ]}
          >
            All ({expenses.length})
          </Text>
        </PressScale>

        {loanCategoryExpenses.length > 0 && (
          <PressScale
            haptic="selection"
            scaleTo={0.94}
            onPress={() => setExpenseFilterTab('LOAN')}
            style={[
              styles.tabPill,
              { backgroundColor: expenseFilterTab === 'LOAN' ? c.primary : c.inputBg },
            ]}
            accessibilityState={{ selected: expenseFilterTab === 'LOAN' }}
            accessibilityLabel={`Expenses tagged as loan, ${loanCategoryExpenses.length} available`}
          >
            <Ionicons
              name="star"
              size={13}
              color={expenseFilterTab === 'LOAN' ? c.onPrimary : primaryInk}
            />
            <Text
              style={[
                styles.tabText,
                { color: expenseFilterTab === 'LOAN' ? c.onPrimary : c.text },
              ]}
            >
              Loan tag ({loanCategoryExpenses.length})
            </Text>
          </PressScale>
        )}
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false} 
        style={styles.scroll}
        contentContainerStyle={styles.listContent}
      >
        {filteredExpensesList.length === 0 ? (
          <View style={[styles.emptyState, { backgroundColor: c.inputBg }]}>
            <Ionicons name="receipt-outline" size={32} color={c.textMuted} />
            <Text style={[styles.emptyText, { color: c.textMuted }]}>
              No matching expenses found.
            </Text>
          </View>
        ) : (
          filteredExpensesList.map((exp) => {
            const isLoanCat =
              (exp.categoryName || '').toLowerCase().includes('loan') ||
              (exp.description || '').toLowerCase().includes('loan');
            return (
              <PressScale
                key={exp.id}
                haptic="light"
                scaleTo={0.98}
                onPress={() => onSelectExpense(exp)}
                accessibilityLabel={`Select expense ${exp.description || 'Expense'}, amount ${currSymbol}${exp.amount}`}
                style={[
                  styles.itemRow,
                  { backgroundColor: isLoanCat ? c.cardTotalBg : c.inputBg },
                ]}
              >
                <View
                  style={[
                    styles.avatarBadge,
                    { backgroundColor: isLoanCat ? c.primary + '26' : c.card },
                  ]}
                >
                  <Ionicons
                    name={isLoanCat ? 'cash-outline' : 'receipt-outline'}
                    size={18}
                    color={isLoanCat ? primaryInk : c.textMuted}
                  />
                </View>
                <View style={styles.itemMeta}>
                  <View style={styles.titleRow}>
                    <Text style={[styles.itemDesc, { color: c.text }]} numberOfLines={1}>
                      {exp.description || 'Expense'}
                    </Text>
                    {isLoanCat && (
                      <View style={[styles.loanPill, { backgroundColor: c.primary + '26' }]}>
                        <Text style={[styles.loanPillText, { color: primaryInk }]}>Loan</Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.itemSub, { color: c.textMuted }]}>
                    {exp.expenseDate} · {exp.categoryName || 'General'}
                  </Text>
                </View>
                <Text style={[styles.itemAmount, { color: c.text }]} numeric>
                  {currSymbol}{Number(exp.amount).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </Text>
              </PressScale>
            );
          })
        )}
      </ScrollView>
    </AnimatedSheetModal>
  );
});

LoanExpensePickerModal.displayName = 'LoanExpensePickerModal';
