/**
 * @file LoanFormModal.tsx
 * @description Standardized Add / Edit bottom sheet for peer loans & adjustments
 * using AnimatedSheetModal, ModalHeader, AppInput, AppButton, and PressScale.
 */

import React from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as Text } from '../../primitives/ThemedText';
import { AnimatedSheetModal, AppButton, AppInput, ModalHeader, PressScale } from '../../ui';
import { ThemeColors, ensureColorContrast } from '../../../constants/theme';
import { LoanAdjustment, LoanType } from '../../../types/domain';
import { LoanExpenseCandidate, ReminderFrequency } from '../loansTypes';
import { LoanLinkedExpenseField } from './LoanLinkedExpenseField';
import { LoanReminderCard } from './LoanReminderCard';
import { loanFormStyles as styles } from './loanFormStyles';

interface LoanFormModalProps {
  visible: boolean;
  editingLoan: LoanAdjustment | null;
  formType: LoanType;
  formCounterparty: string;
  formAmount: string;
  formDueDate: string;
  formNotes: string;
  formExpenseId: number | null;
  formReminderEnabled: boolean;
  formReminderDate: string;
  formReminderTime: string;
  formReminderFrequency: ReminderFrequency;
  selectedExpenseObj: LoanExpenseCandidate | null;
  hasExpenses: boolean;
  isSubmitting: boolean;
  formError?: string | null;
  currSymbol: string;
  colors: ThemeColors;
  onClose: () => void;
  onSave: () => void;
  onSetFormType: (type: LoanType) => void;
  onSetFormCounterparty: (text: string) => void;
  onSetFormAmount: (text: string) => void;
  onSetFormDueDate: (text: string) => void;
  onSetFormNotes: (text: string) => void;
  onClearLinkedExpense: () => void;
  onOpenExpensePicker: () => void;
  onToggleReminderEnabled: () => void;
  onSetReminderFrequency: (freq: ReminderFrequency) => void;
  onSetReminderTime: (time: string) => void;
  onSetReminderDate: (date: string) => void;
}

export const LoanFormModal: React.FC<LoanFormModalProps> = React.memo(({
  visible,
  editingLoan,
  formType,
  formCounterparty,
  formAmount,
  formDueDate,
  formNotes,
  formExpenseId,
  formReminderEnabled,
  formReminderDate,
  formReminderTime,
  formReminderFrequency,
  selectedExpenseObj,
  hasExpenses,
  isSubmitting,
  formError,
  currSymbol,
  colors: c,
  onClose,
  onSave,
  onSetFormType,
  onSetFormCounterparty,
  onSetFormAmount,
  onSetFormDueDate,
  onSetFormNotes,
  onClearLinkedExpense,
  onOpenExpensePicker,
  onToggleReminderEnabled,
  onSetReminderFrequency,
  onSetReminderTime,
  onSetReminderDate,
}) => {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const primaryInk = ensureColorContrast(c.primary, c.card, 4.5);
  const dangerInk = ensureColorContrast(c.danger, c.cardCountBg, 4.5);
  const isConverting = !editingLoan && formExpenseId !== null;

  return (
    <AnimatedSheetModal
      visible={visible}
      onClose={onClose}
      handleColor={c.borderAccent}
      sheetStyle={[
        styles.sheet,
        {
          backgroundColor: c.card,
          maxHeight: Math.round(windowHeight * 0.90),
          paddingBottom: Math.max(18, insets.bottom + 12),
        },
      ]}
    >
      <ModalHeader
        colors={c}
        title={editingLoan ? 'Edit loan' : isConverting ? 'Convert to peer loan' : 'New peer loan'}
        subtitle={
          isConverting
            ? 'Review the linked expense and assign the counterparty'
            : 'Track casual splits, lent money, or borrowings'
        }
        icon="swap-horizontal-outline"
        onClose={onClose}
      />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={[styles.typeToggleWrap, { backgroundColor: c.inputBg }]}>
          <PressScale
            haptic="selection"
            scaleTo={0.96}
            onPress={() => onSetFormType('LENT')}
            accessibilityLabel="Set type to Lent (They Owe Me)"
            accessibilityState={{ selected: formType === 'LENT' }}
            style={[styles.typeOption, formType === 'LENT' && { backgroundColor: c.success }]}
          >
            <Ionicons name="arrow-down-circle" size={16} color={formType === 'LENT' ? c.onSuccess : c.textMuted} />
            <Text numberOfLines={1} style={[styles.typeText, { color: formType === 'LENT' ? c.onSuccess : c.text }]}>
              Lent to them
            </Text>
          </PressScale>

          <PressScale
            haptic="selection"
            scaleTo={0.96}
            onPress={() => onSetFormType('BORROWED')}
            accessibilityLabel="Set type to Borrowed (I Owe)"
            accessibilityState={{ selected: formType === 'BORROWED' }}
            style={[styles.typeOption, formType === 'BORROWED' && { backgroundColor: c.danger }]}
          >
            <Ionicons name="arrow-up-circle" size={16} color={formType === 'BORROWED' ? c.onDanger : c.textMuted} />
            <Text numberOfLines={1} style={[styles.typeText, { color: formType === 'BORROWED' ? c.onDanger : c.text }]}>
              I borrowed
            </Text>
          </PressScale>
        </View>

        <LoanLinkedExpenseField
          colors={c}
          primaryInk={primaryInk}
          currSymbol={currSymbol}
          formExpenseId={formExpenseId}
          selectedExpenseObj={selectedExpenseObj}
          hasExpenses={hasExpenses}
          onClearLinkedExpense={onClearLinkedExpense}
          onOpenExpensePicker={onOpenExpensePicker}
        />

        <AppInput
          colors={c}
          label="Person or counterparty *"
          icon="person-outline"
          placeholder="e.g. Alex, Rahul, Dinner split"
          value={formCounterparty}
          onChangeText={onSetFormCounterparty}
        />

        <AppInput
          colors={c}
          label={`Amount (${currSymbol}) *`}
          icon="cash-outline"
          numeric
          placeholder="0.00"
          keyboardType="decimal-pad"
          value={formAmount}
          onChangeText={onSetFormAmount}
        />

        <AppInput
          colors={c}
          label="Expected due date (optional)"
          icon="calendar-outline"
          numeric
          placeholder="YYYY-MM-DD"
          value={formDueDate}
          onChangeText={onSetFormDueDate}
        />

        <AppInput
          colors={c}
          label="Notes (optional)"
          icon="document-text-outline"
          placeholder="e.g. Goa trip cab fare split"
          multiline
          numberOfLines={2}
          value={formNotes}
          onChangeText={onSetFormNotes}
        />

        <LoanReminderCard
          colors={c}
          primaryInk={primaryInk}
          formType={formType}
          formReminderEnabled={formReminderEnabled}
          formReminderDate={formReminderDate}
          formReminderTime={formReminderTime}
          formReminderFrequency={formReminderFrequency}
          onToggleReminderEnabled={onToggleReminderEnabled}
          onSetReminderFrequency={onSetReminderFrequency}
          onSetReminderTime={onSetReminderTime}
          onSetReminderDate={onSetReminderDate}
        />

        {!!formError && (
          <View style={[styles.errorBanner, { backgroundColor: c.cardCountBg }]}>
            <Ionicons name="alert-circle" size={16} color={dangerInk} />
            <Text style={[styles.errorText, { color: dangerInk }]}>{formError}</Text>
          </View>
        )}

        <View style={styles.footer}>
          <AppButton colors={c} label="Cancel" variant="ghost" size="md" onPress={onClose} style={styles.cancelBtn} />
          <AppButton
            colors={c}
            label={editingLoan ? 'Update record' : 'Save loan'}
            icon="checkmark-outline"
            variant="primary"
            size="md"
            loading={isSubmitting}
            onPress={onSave}
            style={styles.saveBtn}
          />
        </View>
      </ScrollView>
    </AnimatedSheetModal>
  );
});

LoanFormModal.displayName = 'LoanFormModal';
