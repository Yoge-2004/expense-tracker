/**
 * @module hooks/useSavingsGoalForm
 * @description Stateful form hook (`useSavingsGoalForm`) managing savings goal target amounts,
 * target dates, initial deposits, and repository submission.
 *
 * @example
 * ```ts
 * const goalForm = useSavingsGoalForm({ onSuccess: () => router.back() });
 * ```
 */
import { useState, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { ApiError } from '../../services/api';
import { savingsGoalRepository } from '../../services/repositories';
import { AlertButton, AlertType } from '../../context/alert/AlertContext';
import { toLocalDateString } from '../../utils/date';

export interface UseSavingsGoalFormOptions {
  userId: string | number | null;
  currSymbol: string;
  isEditMode: boolean;
  editId?: string;
  initialParams?: {
    name?: string;
    targetAmount?: string;
    currentAmount?: string;
    targetDate?: string;
    isRecurring?: boolean;
    recurringAmount?: string;
    frequency?: string;
    intervalDays?: string;
  };
  onSuccess: () => void;
  showAlert: (title: string, message?: string, buttons?: AlertButton[], type?: AlertType) => void;
}

/** Stateful form hook managing savings goal targets, deadlines, and submission. */
export function useSavingsGoalForm({
  userId,
  isEditMode,
  editId,
  initialParams,
  onSuccess,
  showAlert,
}: UseSavingsGoalFormOptions) {
  const defaultTargetDate = new Date();
  defaultTargetDate.setMonth(defaultTargetDate.getMonth() + 6);

  const [goalName, setGoalName] = useState(initialParams?.name || '');
  const [goalTargetAmount, setGoalTargetAmount] = useState(initialParams?.targetAmount || '');
  const [goalInitialAmount, setGoalInitialAmount] = useState(initialParams?.currentAmount || '');
  const [goalTargetDate, setGoalTargetDate] = useState(
    initialParams?.targetDate || toLocalDateString(defaultTargetDate)
  );
  const [goalIsRecurring, setGoalIsRecurring] = useState(initialParams?.isRecurring || false);
  const [goalRecurringAmount, setGoalRecurringAmount] = useState(initialParams?.recurringAmount || '');
  const [goalFrequency, setGoalFrequency] = useState(initialParams?.frequency || 'MONTHLY');
  const [goalIntervalDays, setGoalIntervalDays] = useState(initialParams?.intervalDays || '30');

  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [prevParams, setPrevParams] = useState(initialParams);
  if (prevParams !== initialParams) {
    setPrevParams(initialParams);
    if (initialParams) {
      if (initialParams.name !== undefined) setGoalName(initialParams.name);
      if (initialParams.targetAmount !== undefined) setGoalTargetAmount(initialParams.targetAmount);
      if (initialParams.currentAmount !== undefined) setGoalInitialAmount(initialParams.currentAmount);
      if (initialParams.targetDate !== undefined) setGoalTargetDate(initialParams.targetDate);
      if (initialParams.isRecurring !== undefined) setGoalIsRecurring(initialParams.isRecurring);
      if (initialParams.recurringAmount !== undefined)
        setGoalRecurringAmount(initialParams.recurringAmount);
      if (initialParams.frequency !== undefined) setGoalFrequency(initialParams.frequency);
      if (initialParams.intervalDays !== undefined) setGoalIntervalDays(initialParams.intervalDays);
    }
  }

  const [submitError, setSubmitError] = useState<string | null>(null);

  const resetForm = useCallback(() => {
    setGoalName('');
    setGoalTargetAmount('');
    setGoalInitialAmount('');
    const newTarget = new Date();
    newTarget.setMonth(newTarget.getMonth() + 6);
    setGoalTargetDate(toLocalDateString(newTarget));
    setGoalIsRecurring(false);
    setGoalRecurringAmount('');
    setGoalFrequency('MONTHLY');
    setGoalIntervalDays('30');
    setSubmitError(null);
  }, [
    setGoalName,
    setGoalTargetAmount,
    setGoalInitialAmount,
    setGoalTargetDate,
    setGoalIsRecurring,
    setGoalRecurringAmount,
    setGoalFrequency,
    setGoalIntervalDays,
  ]);

  const handleSaveSavingsGoal = useCallback(async () => {
    if (submittingRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (!goalName.trim()) {
      const msg = 'Please provide a name for this savings milestone.';
      setSubmitError(msg);
      showAlert('Validation Error', msg);
      return;
    }
    const numTarget = Number.parseFloat(goalTargetAmount);
    if (Number.isNaN(numTarget) || numTarget <= 0) {
      const msg = 'Please enter a valid positive target amount.';
      setSubmitError(msg);
      showAlert('Validation Error', msg);
      return;
    }
    const numCurrent = Number.parseFloat(goalInitialAmount || '0') || 0;
    const numRecurring = goalIsRecurring ? Number.parseFloat(goalRecurringAmount || '0') || 0 : 0;
    if (goalIsRecurring && numRecurring <= 0) {
      const msg = 'Please specify a valid positive installment amount for your Chit/RD.';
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
      const payload = {
        name: goalName.trim(),
        targetAmount: numTarget,
        currentAmount: numCurrent,
        targetDate: goalTargetDate,
        isRecurring: goalIsRecurring,
        recurringAmount: goalIsRecurring ? numRecurring : null,
        frequency: goalIsRecurring ? goalFrequency : null,
        intervalDays:
          goalIsRecurring && goalFrequency === 'CUSTOM'
            ? Number.parseInt(goalIntervalDays, 10) || 30
            : null,
        nextDueDate: goalIsRecurring ? toLocalDateString() : null,
      };

      if (isEditMode && editId) {
        await savingsGoalRepository.update(editId, userId, payload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert('Goal Updated!', 'Savings milestone updated successfully.', [
          { text: 'View Dashboard', onPress: onSuccess },
        ]);
      } else {
        await savingsGoalRepository.create(userId, payload);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert(
          'Goal Configured!',
          goalIsRecurring
            ? 'Recurring Chit / RD plan activated successfully.'
            : 'Savings milestone configured successfully.',
          [{ text: 'View Dashboard', onPress: onSuccess }]
        );
      }
      resetForm();
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : (e instanceof Error ? e.message : 'Could not save savings goal.');
      setSubmitError(msg);
      showAlert('Save Error', msg);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    goalName,
    goalTargetAmount,
    goalInitialAmount,
    goalIsRecurring,
    goalRecurringAmount,
    goalTargetDate,
    goalFrequency,
    goalIntervalDays,
    isEditMode,
    editId,
    userId,
    onSuccess,
    resetForm,
    showAlert,
  ]);

  return {
    goalName,
    setGoalName,
    goalTargetAmount,
    setGoalTargetAmount,
    goalInitialAmount,
    setGoalInitialAmount,
    goalTargetDate,
    setGoalTargetDate,
    goalIsRecurring,
    setGoalIsRecurring,
    goalRecurringAmount,
    setGoalRecurringAmount,
    goalFrequency,
    setGoalFrequency,
    goalIntervalDays,
    setGoalIntervalDays,
    focusedField,
    setFocusedField,
    errors: {} as Record<string, string>,
    submitError,
    setSubmitError,
    isSubmitting,
    handleSaveSavingsGoal,
    resetForm,
  };
}
