import { useMemo, useState } from 'react';
import * as Haptics from 'expo-haptics';
import {
  LoanAdjustment, createLoan, updateLoan, toggleSettleLoan, deleteLoan, getLoanMetrics,
} from '../../services/loans';
import { scheduleLoanReminders } from '../../services/notifications/alerts/notifications';
import { toLocalDateString } from '../../utils/date';
import {
  LoanExpenseCandidate, LoanFilterTab, LoansSectionProps, ReminderFrequency,
} from './loansTypes';

type LoansStateInput = Pick<
  LoansSectionProps,
  'userId' | 'currSymbol' | 'loans' | 'expenses' | 'setLoans' | 'setLoanMetrics' | 'showAlert'
>;

/** Encapsulates filter/form state and CRUD mutations for LoansSection (SRP). */
export function useLoansSectionState({
  userId, currSymbol, loans, expenses = [], setLoans, setLoanMetrics, showAlert,
}: LoansStateInput) {
  const [activeFilter, setActiveFilter] = useState<LoanFilterTab>('ALL');
  const [modalVisible, setModalVisible] = useState(false);
  const [editingLoan, setEditingLoan] = useState<LoanAdjustment | null>(null);
  const [formType, setFormType] = useState<'LENT' | 'BORROWED'>('LENT');
  const [formCounterparty, setFormCounterparty] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formExpenseId, setFormExpenseId] = useState<number | null>(null);
  const [formReminderEnabled, setFormReminderEnabled] = useState(false);
  const [formReminderDate, setFormReminderDate] = useState('');
  const [formReminderTime, setFormReminderTime] = useState('10:00');
  const [formReminderFrequency, setFormReminderFrequency] = useState<ReminderFrequency>('DAILY');
  const [showExpensePicker, setShowExpensePicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<'LINK' | 'CONVERT'>('LINK');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loanCategoryExpenses = useMemo(
    () =>
      expenses.filter((e) => {
        const cat = (e.categoryName || '').toLowerCase();
        const desc = (e.description || '').toLowerCase();
        return cat.includes('loan') || cat.includes('borrow') || desc.includes('loan to') || desc.includes('loan from');
      }),
    [expenses]
  );

  const filteredLoans = useMemo(
    () =>
      loans.filter((item) => {
        if (activeFilter === 'LENT') return item.type === 'LENT';
        if (activeFilter === 'BORROWED') return item.type === 'BORROWED';
        if (activeFilter === 'PENDING') return !item.isSettled;
        return true;
      }),
    [loans, activeFilter]
  );

  const selectedExpenseObj = useMemo(
    () => (formExpenseId ? expenses.find((e) => e.id === formExpenseId) || null : null),
    [formExpenseId, expenses]
  );

  const refreshMetrics = async () => {
    if (!userId) return;
    try {
      setLoanMetrics(await getLoanMetrics(userId));
    } catch {
      // Non-critical background refresh failure
    }
  };

  const syncAfterMutation = async (nextList: LoanAdjustment[]) => {
    setLoans(nextList);
    scheduleLoanReminders(nextList, currSymbol).catch(() => {});
    await refreshMetrics();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const handleOpenAddModal = (initialExpense?: LoanExpenseCandidate) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setEditingLoan(null);
    setFormType('LENT');
    setFormError(null);
    setFormExpenseId(initialExpense ? initialExpense.id : null);
    setFormCounterparty('');
    setFormAmount(initialExpense ? String(initialExpense.amount || '') : '');
    setFormDueDate('');
    setFormNotes(initialExpense ? `Split for: ${initialExpense.description || 'Expense'}` : '');
    setFormReminderEnabled(false);
    setFormReminderDate('');
    setFormReminderTime('10:00');
    setFormReminderFrequency('DAILY');
    setShowExpensePicker(false);
    setPickerMode('LINK');
    setModalVisible(true);
  };

  const handleOpenConvertPicker = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (loanCategoryExpenses.length === 1) {
      handleOpenAddModal(loanCategoryExpenses[0]);
      return;
    }
    setPickerMode('CONVERT');
    setShowExpensePicker(true);
  };

  const handleOpenEditModal = (loan: LoanAdjustment) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setEditingLoan(loan);
    setFormType(loan.type);
    setFormError(null);
    setFormCounterparty(loan.counterparty);
    setFormAmount(String(loan.amount));
    setFormDueDate(loan.dueDate || '');
    setFormNotes(loan.notes || '');
    setFormExpenseId(loan.expenseId || null);
    setFormReminderEnabled(Boolean(loan.reminderEnabled));
    setFormReminderDate(loan.reminderDate || '');
    setFormReminderTime(loan.reminderTime || '10:00');
    setFormReminderFrequency((loan.reminderFrequency as ReminderFrequency) || 'DAILY');
    setShowExpensePicker(false);
    setPickerMode('LINK');
    setModalVisible(true);
  };

  const handleSelectExpense = (exp: LoanExpenseCandidate) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (pickerMode === 'CONVERT') {
      handleOpenAddModal(exp);
      return;
    }
    setFormError(null);
    setFormExpenseId(exp.id);
    if (!formAmount) setFormAmount(String(exp.amount));
    if (!formNotes) setFormNotes(`Split from: ${exp.description || 'Expense'}`);
    setShowExpensePicker(false);
  };

  const handleToggleSettle = async (loan: LoanAdjustment) => {
    if (!userId) return;
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      const updated = await toggleSettleLoan(loan.id, userId);
      await syncAfterMutation(loans.map((l) => (l.id === loan.id ? updated : l)));
      showAlert(
        updated.isSettled ? 'Marked Settled' : 'Reopened Adjustment',
        `Adjustment with ${loan.counterparty} marked as ${updated.isSettled ? 'settled' : 'pending'}.`,
        undefined,
        'success'
      );
    } catch (e: unknown) {
      showAlert('Error', e instanceof Error ? e.message : 'Could not update settlement status.', undefined, 'error');
    }
  };

  const handleDelete = (loan: LoanAdjustment) => {
    if (!userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Delete Adjustment?',
      `Are you sure you want to delete ${loan.type === 'LENT' ? 'lent record for' : 'borrowed record from'} ${loan.counterparty} (${currSymbol}${Number(loan.amount).toLocaleString()})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteLoan(loan.id, userId);
              await syncAfterMutation(loans.filter((l) => l.id !== loan.id));
              showAlert('Deleted', 'Record removed successfully.', undefined, 'success');
            } catch (e: unknown) {
              showAlert('Delete Failed', e instanceof Error ? e.message : 'Could not delete record.', undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  const handleSave = async () => {
    if (!userId) return;
    const name = formCounterparty.trim();
    const amt = Number.parseFloat(formAmount);
    if (!name) {
      setFormError('Please enter a friend or contact name.');
      return;
    }
    if (Number.isNaN(amt) || amt <= 0) {
      setFormError('Please enter a valid amount greater than 0.');
      return;
    }

    setFormError(null);
    setIsSubmitting(true);
    try {
      const payload = {
        counterparty: name,
        type: formType,
        amount: amt,
        adjustmentDate: editingLoan?.adjustmentDate || toLocalDateString(),
        dueDate: formDueDate.trim() || undefined,
        notes: formNotes.trim() || undefined,
        expenseId: formExpenseId || undefined,
        reminderEnabled: formReminderEnabled,
        reminderDate: formReminderDate.trim() || formDueDate.trim() || undefined,
        reminderTime: formReminderTime.trim() || '10:00',
        reminderFrequency: formReminderFrequency,
      };

      if (editingLoan) {
        const updated = await updateLoan(editingLoan.id, userId, payload);
        await syncAfterMutation(loans.map((l) => (l.id === editingLoan.id ? updated : l)));
        showAlert('Updated', 'Peer adjustment updated successfully.', undefined, 'success');
      } else {
        const created = await createLoan(userId, payload);
        await syncAfterMutation([created, ...loans]);
        showAlert('Created', 'New peer adjustment recorded.', undefined, 'success');
      }
      setFormError(null);
      setModalVisible(false);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Could not save peer adjustment.';
      setFormError(msg);
      showAlert('Error', msg, undefined, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    activeFilter, setActiveFilter, modalVisible, setModalVisible, editingLoan,
    formType, setFormType, formCounterparty, setFormCounterparty, formAmount, setFormAmount,
    formDueDate, setFormDueDate, formNotes, setFormNotes, formExpenseId, setFormExpenseId,
    formReminderEnabled, setFormReminderEnabled, formReminderDate, setFormReminderDate,
    formReminderTime, setFormReminderTime, formReminderFrequency, setFormReminderFrequency,
    showExpensePicker, setShowExpensePicker, pickerMode, setPickerMode, isSubmitting, formError, setFormError,
    loanCategoryExpenses, filteredLoans, selectedExpenseObj,
    handleOpenAddModal, handleOpenConvertPicker, handleOpenEditModal, handleSelectExpense,
    handleToggleSettle, handleDelete, handleSave,
  };
}
