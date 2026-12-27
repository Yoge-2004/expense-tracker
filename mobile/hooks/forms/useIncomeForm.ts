/**
 * @module hooks/useIncomeForm
 * @description Stateful form hook (`useIncomeForm`) handling income source validation,
 * income kind classification, recurrence setup, and API persistence.
 *
 * @example
 * ```ts
 * const incomeForm = useIncomeForm({ onSuccess: () => router.back() });
 * ```
 */
import { useRef, useState, useMemo, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { ApiError } from '../../services/api';
import { incomeRepository } from '../../services/repositories';
import { notifyTransactionRecorded } from '../../services/notifications/alerts/notifications';
import { IncomeKind, monthKey, monthLabel, shiftMonth } from '../../utils/insights/moneyFlow';
import { AlertButton, AlertType } from '../../context/alert/AlertContext';
import { toLocalDateString } from '../../utils/date';

export interface UseIncomeFormOptions {
  userId: string | number | null;
  currSymbol: string;
  isEditMode: boolean;
  editId?: string;
  initialParams?: {
    source?: string;
    amount?: string;
    date?: string;
    description?: string;
    isRecurring?: boolean;
    frequency?: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';
    intervalDays?: string;
    kind?: string;
    countsToward?: string;
    reimbursedCategoryId?: number | null;
  };
  onSuccess: () => void;
  showAlert: (title: string, message?: string, buttons?: AlertButton[], type?: AlertType) => void;
}

/** Stateful form hook managing income fields, kind classification, recurrence, and submission. */
export function useIncomeForm({
  userId,
  currSymbol,
  isEditMode,
  editId,
  initialParams,
  onSuccess,
  showAlert,
}: UseIncomeFormOptions) {
  const [incomeSource, setIncomeSource] = useState(initialParams?.source || '');
  const [incomeAmount, setIncomeAmount] = useState(initialParams?.amount || '');
  const [incomeDate, setIncomeDate] = useState(
    initialParams?.date || toLocalDateString()
  );
  const [incomeDesc, setIncomeDesc] = useState(initialParams?.description || '');
  const [incomeIsRecurring, setIncomeIsRecurring] = useState(initialParams?.isRecurring || false);
  const [incomeFrequency, setIncomeFrequency] = useState<
    'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM'
  >(initialParams?.frequency || 'MONTHLY');
  const [incomeIntervalDays, setIncomeIntervalDays] = useState(initialParams?.intervalDays || '1');
  const [incomeKind, setIncomeKind] = useState<'' | IncomeKind>(
    (initialParams?.kind as '' | IncomeKind) || ''
  );
  const [incomeCountsToward, setIncomeCountsToward] = useState(initialParams?.countsToward || '');
  const [incomeReimbursedCategoryId, setIncomeReimbursedCategoryId] = useState<number | null>(
    initialParams?.reimbursedCategoryId ?? null
  );

  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [prevParams, setPrevParams] = useState(initialParams);
  if (prevParams !== initialParams) {
    setPrevParams(initialParams);
    if (initialParams) {
      if (initialParams.source !== undefined) setIncomeSource(initialParams.source);
      if (initialParams.amount !== undefined) setIncomeAmount(initialParams.amount);
      if (initialParams.date !== undefined) setIncomeDate(initialParams.date);
      if (initialParams.description !== undefined) setIncomeDesc(initialParams.description);
      if (initialParams.isRecurring !== undefined) setIncomeIsRecurring(initialParams.isRecurring);
      if (initialParams.frequency !== undefined) setIncomeFrequency(initialParams.frequency);
      if (initialParams.intervalDays !== undefined) setIncomeIntervalDays(initialParams.intervalDays);
      if (initialParams.kind !== undefined) setIncomeKind((initialParams.kind as '' | IncomeKind) || '');
      if (initialParams.countsToward !== undefined) setIncomeCountsToward(initialParams.countsToward);
      if (initialParams.reimbursedCategoryId !== undefined)
        setIncomeReimbursedCategoryId(initialParams.reimbursedCategoryId);
    }
  }

  const incomeMonthOptions = useMemo(() => {
    const base = monthKey(incomeDate) || monthKey(new Date());
    const next = shiftMonth(base, 1);
    const previous = shiftMonth(base, -1);
    const options = [
      { value: '', label: `Same month (${monthLabel(base)})` },
      { value: next, label: `Next month (${monthLabel(next)})` },
      { value: previous, label: `Previous month (${monthLabel(previous)})` },
    ];
    if (incomeCountsToward && !options.some((o) => o.value === incomeCountsToward)) {
      options.push({ value: incomeCountsToward, label: monthLabel(incomeCountsToward) });
    }
    return options;
  }, [incomeDate, incomeCountsToward]);

  const [submitError, setSubmitError] = useState<string | null>(null);

  const resetForm = useCallback(() => {
    setIncomeSource('');
    setIncomeAmount('');
    setIncomeDate(toLocalDateString());
    setIncomeDesc('');
    setIncomeIsRecurring(false);
    setIncomeFrequency('MONTHLY');
    setIncomeIntervalDays('1');
    setIncomeKind('');
    setIncomeCountsToward('');
    setIncomeReimbursedCategoryId(null);
    setSubmitError(null);
  }, []);

  const handleSaveIncome = useCallback(async () => {
    if (submittingRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (!incomeSource.trim()) {
      const msg = 'Please provide the income source or payor name.';
      setSubmitError(msg);
      showAlert('Validation Error', msg);
      return;
    }
    const numAmt = Number.parseFloat(incomeAmount);
    if (Number.isNaN(numAmt) || numAmt <= 0) {
      const msg = 'Please enter a valid positive income amount.';
      setSubmitError(msg);
      showAlert('Validation Error', msg);
      return;
    }
    if (!userId) {
      const msg = 'User session missing.';
      setSubmitError(msg);
      showAlert('Error', msg);
      return;
    }
    setSubmitError(null);
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const nonAccountableOrReimb = incomeKind === 'REIMBURSEMENT' || incomeKind === 'CUSTODY';
      const payload = {
        source: incomeSource.trim(),
        amount: numAmt,
        incomeDate: incomeDate,
        description: incomeDesc.trim(),
        isRecurring: nonAccountableOrReimb ? false : incomeIsRecurring,
        frequency: !nonAccountableOrReimb && incomeIsRecurring ? incomeFrequency : null,
        intervalDays:
          !nonAccountableOrReimb && incomeIsRecurring && incomeFrequency === 'CUSTOM'
            ? Number.parseInt(incomeIntervalDays, 10) || 1
            : null,
        kind: incomeKind,
        countsTowardMonth: incomeKind === 'CUSTODY' ? '' : incomeCountsToward,
        reimbursedCategoryId: incomeKind === 'REIMBURSEMENT' ? incomeReimbursedCategoryId ?? 0 : 0,
      };

      if (isEditMode && editId) {
        await incomeRepository.update(editId, userId, payload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert('Updated!', 'Income stream updated successfully.', [
          { text: 'View Dashboard', onPress: onSuccess },
        ]);
      } else {
        await incomeRepository.create(userId, payload);
        notifyTransactionRecorded({
          kind: 'CREDIT',
          amount: numAmt,
          currency: currSymbol,
          label: incomeSource.trim(),
          detail: incomeDesc.trim() || undefined,
        }).catch(() => {});
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert('Recorded!', 'Income stream logged successfully.', [
          { text: 'View Dashboard', onPress: onSuccess },
        ]);
      }
      resetForm();
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : (e instanceof Error ? e.message : 'Could not save income record.');
      setSubmitError(msg);
      showAlert('Save Error', msg);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    incomeSource,
    incomeAmount,
    incomeDate,
    incomeDesc,
    incomeKind,
    incomeIsRecurring,
    incomeFrequency,
    incomeIntervalDays,
    incomeCountsToward,
    incomeReimbursedCategoryId,
    isEditMode,
    editId,
    userId,
    currSymbol,
    onSuccess,
    resetForm,
    showAlert,
  ]);

  return {
    incomeSource,
    setIncomeSource,
    incomeAmount,
    setIncomeAmount,
    incomeDate,
    setIncomeDate,
    incomeDesc,
    setIncomeDesc,
    incomeKind,
    setIncomeKind,
    incomeCountsToward,
    setIncomeCountsToward,
    incomeMonthOptions,
    incomeReimbursedCategoryId,
    setIncomeReimbursedCategoryId,
    incomeIsRecurring,
    setIncomeIsRecurring,
    incomeFrequency,
    setIncomeFrequency,
    incomeIntervalDays,
    setIncomeIntervalDays,
    focusedField,
    setFocusedField,
    submitError,
    setSubmitError,
    isSubmitting,
    handleSaveIncome,
    resetForm,
  };
}
