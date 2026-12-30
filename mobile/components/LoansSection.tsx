/**
 * @file LoansSection.tsx
 * @description Dedicated Mobile Component for managing Peer Loans & Casual Friend Adjustments.
 * State and mutations live in `useLoansSectionState`; sub-views delegate to `loans/*`.
 */

import React from 'react';
import { View } from 'react-native';
import { ThemedText as Text } from './primitives/ThemedText';
import { Ionicons } from '@expo/vector-icons';
import { AppButton, PressScale } from './ui';
import { LoansSectionProps } from './loans/loansTypes';
import { loansStyles as styles } from './loans/loansStyles';
import { LoanMetricsHeader } from './loans/LoanMetricsHeader';
import { LoanFilterTabs } from './loans/LoanFilterTabs';
import { LoanItemCard } from './loans/LoanItemCard';
import { LoanFormModal } from './loans/modals/LoanFormModal';
import { LoanExpensePickerModal } from './loans/modals/LoanExpensePickerModal';
import { useLoansSectionState } from './loans/useLoansSectionState';

export type { LoanExpenseCandidate } from './loans/loansTypes';

export const LoansSection: React.FC<LoansSectionProps> = React.memo(({
  userId,
  currSymbol,
  isStealthMode,
  isLargeScreen: _isLargeScreen,
  colors: c,
  theme,
  loans,
  loanMetrics,
  expenses = [],
  setLoans,
  setLoanMetrics,
  showAlert,
}) => {
  const isLight = theme === 'light';
  const state = useLoansSectionState({
    userId,
    currSymbol,
    loans,
    expenses,
    setLoans,
    setLoanMetrics,
    showAlert,
  });

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0, marginRight: 10 }}>
          <Text display style={[styles.sectionTitle, { color: c.text, fontSize: 22 }]} numberOfLines={1}>
            Loans &amp; splits
          </Text>
          <Text style={[styles.sectionSubtitle, { color: c.textMuted }]}>
            Friend IOUs, splits, and personal loans
          </Text>
        </View>
        <AppButton
          colors={c}
          label="New"
          icon="add"
          variant="primary"
          size="sm"
          accessibilityLabel="Add loan adjustment"
          onPress={() => state.handleOpenAddModal()}
        />
      </View>

      <LoanMetricsHeader
        loanMetrics={loanMetrics}
        loansCount={loans.length}
        currSymbol={currSymbol}
        isStealthMode={isStealthMode}
        colors={c}
      />

      {state.loanCategoryExpenses.length > 0 && (
        <PressScale
          haptic="light"
          scaleTo={0.98}
          accessibilityLabel={`Convert ${state.loanCategoryExpenses.length} ${state.loanCategoryExpenses.length === 1 ? 'transaction' : 'transactions'} tagged as loan`}
          onPress={state.handleOpenConvertPicker}
          style={[styles.loanNoticeCard, { backgroundColor: c.cardTotalBg }]}
        >
          <View style={styles.loanNoticeLeft}>
            <Ionicons name="sparkles-outline" size={18} color={c.primary} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={[styles.loanNoticeTitle, { color: c.text }]}>
                {state.loanCategoryExpenses.length} {state.loanCategoryExpenses.length === 1 ? 'transaction' : 'transactions'} tagged as &quot;Loan&quot;
              </Text>
              <Text style={[styles.loanNoticeSub, { color: c.textMuted }]}>
                Convert to peer loans to keep living expenses separated.
              </Text>
            </View>
          </View>
          <View style={[styles.loanNoticeActionBtn, { backgroundColor: c.primary }]}>
            <Text style={[styles.loanNoticeActionText, { color: c.onPrimary }]}>Convert</Text>
          </View>
        </PressScale>
      )}

      <LoanFilterTabs
        activeFilter={state.activeFilter}
        onSelectFilter={state.setActiveFilter}
        colors={c}
        theme={theme}
      />

      <View style={styles.listWrapper}>
        {state.filteredLoans.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="people-outline" size={36} color={c.textMuted} />
            <Text style={[styles.emptyTitle, { color: c.text }]}>No records match</Text>
            <Text style={[styles.emptySub, { color: c.textMuted }]}>
              {loans.length === 0
                ? 'Tap "New" above to log money lent to friends or loans borrowed.'
                : 'No adjustments under this filter.'}
            </Text>
          </View>
        ) : (
          state.filteredLoans.map((loan) => (
            <LoanItemCard
              key={loan.id}
              loan={loan}
              colors={c}
              currSymbol={currSymbol}
              isLight={isLight}
              isStealthMode={isStealthMode}
              onToggleSettle={state.handleToggleSettle}
              onEdit={state.handleOpenEditModal}
              onDelete={state.handleDelete}
            />
          ))
        )}
      </View>

      <LoanFormModal
        visible={state.modalVisible}
        editingLoan={state.editingLoan}
        formType={state.formType}
        formCounterparty={state.formCounterparty}
        formAmount={state.formAmount}
        formDueDate={state.formDueDate}
        formNotes={state.formNotes}
        formExpenseId={state.formExpenseId}
        formReminderEnabled={state.formReminderEnabled}
        formReminderDate={state.formReminderDate}
        formReminderTime={state.formReminderTime}
        formReminderFrequency={state.formReminderFrequency}
        selectedExpenseObj={state.selectedExpenseObj}
        hasExpenses={expenses.length > 0}
        isSubmitting={state.isSubmitting}
        formError={state.formError}
        currSymbol={currSymbol}
        colors={c}
        onClose={() => {
          state.setFormError(null);
          state.setModalVisible(false);
        }}
        onSave={state.handleSave}
        onSetFormType={(next) => { state.setFormError(null); state.setFormType(next); }}
        onSetFormCounterparty={(next) => { state.setFormError(null); state.setFormCounterparty(next); }}
        onSetFormAmount={(next) => { state.setFormError(null); state.setFormAmount(next); }}
        onSetFormDueDate={(next) => { state.setFormError(null); state.setFormDueDate(next); }}
        onSetFormNotes={(next) => { state.setFormError(null); state.setFormNotes(next); }}
        onClearLinkedExpense={() => { state.setFormError(null); state.setFormExpenseId(null); }}
        onOpenExpensePicker={() => {
          state.setPickerMode('LINK');
          state.setShowExpensePicker(true);
        }}
        onToggleReminderEnabled={() => state.setFormReminderEnabled((v) => !v)}
        onSetReminderFrequency={state.setFormReminderFrequency}
        onSetReminderTime={state.setFormReminderTime}
        onSetReminderDate={state.setFormReminderDate}
      />

      <LoanExpensePickerModal
        visible={state.showExpensePicker}
        expenses={expenses}
        colors={c}
        currSymbol={currSymbol}
        initialFilterTab={state.pickerMode === 'CONVERT' ? 'LOAN' : 'ALL'}
        title={state.pickerMode === 'CONVERT' ? 'Convert loan transactions' : 'Link past expense'}
        subtitle={
          state.pickerMode === 'CONVERT'
            ? 'Pick a Loan-tagged transaction to convert into a peer loan'
            : 'Connect a bill split or loan expense'
        }
        onClose={() => state.setShowExpensePicker(false)}
        onSelectExpense={state.handleSelectExpense}
      />
    </View>
  );
});

LoansSection.displayName = 'LoansSection';
