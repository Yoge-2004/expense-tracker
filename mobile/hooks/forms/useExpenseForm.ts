/**
 * @module hooks/useExpenseForm
 * @description Stateful form hook (`useExpenseForm`) handling expense creation/editing,
 * `isValidDateString` validation, ML category suggestion, and receipt OCR hydration.
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { ApiError } from '../../services/api';
import { expenseRepository } from '../../services/repositories';
import { ExpenseRequest } from '../../types/domain';
import { notifyTransactionRecorded } from '../../services/notifications/alerts/notifications';
import { AlertButton, AlertType } from '../../context/alert/AlertContext';
import { isValidCalendarDate, toLocalDateString } from '../../utils/date';
import { submitCategoryMlFeedback, useExpenseMlAssist } from '../expense/useExpenseMlAssist';
import {
  buildExpenseSaveMessage,
  mapExpenseValidationErrors,
  validateExpenseFormDraft,
} from '../expense/expenseFormValidation';
import { useExpenseIntakeActions } from '../expense/useExpenseIntakeActions';

export interface Category {
  id: number;
  name: string;
}

export const isValidDateString = isValidCalendarDate;

export interface UseExpenseFormOptions {
  userId: string | number | null;
  currSymbol: string;
  categories: Category[];
  isEditMode: boolean;
  editId?: string;
  initialParams?: {
    description?: string;
    amount?: string;
    categoryId?: string;
    date?: string;
    isRecurring?: boolean;
  };
  onSuccess: () => void;
  showAlert: (title: string, message?: string, buttons?: AlertButton[], type?: AlertType) => void;
}

/** Stateful form hook managing expense fields, receipt OCR hydration, ML categorization, and submission. */
export function useExpenseForm({
  userId,
  currSymbol,
  categories,
  isEditMode,
  editId,
  initialParams,
  onSuccess,
  showAlert,
}: UseExpenseFormOptions) {
  const [description, setDescription] = useState(initialParams?.description || '');
  const [amount, setAmount] = useState(initialParams?.amount || '');
  const [categoryId, setCategoryId] = useState<number | null>(
    initialParams?.categoryId ? Number(initialParams.categoryId) : null
  );
  const [expenseDate, setExpenseDate] = useState(initialParams?.date || toLocalDateString());
  const [isRecurring, setIsRecurring] = useState(initialParams?.isRecurring ?? false);
  const [frequency, setFrequency] = useState('MONTHLY');
  const [intervalDays, setIntervalDays] = useState('30');

  const userOverrodeCategory = useRef(false);
  const hasEditedDescriptionRef = useRef(false);

  const updateDescription = useCallback((next: string) => {
    hasEditedDescriptionRef.current = true;
    setDescription(next);
  }, []);

  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const [prevCategories, setPrevCategories] = useState(categories);
  if (prevCategories !== categories) {
    setPrevCategories(categories);
    if (!categoryId && categories.length > 0) setCategoryId(categories[0].id);
  }

  const [prevParams, setPrevParams] = useState(initialParams);
  if (prevParams !== initialParams) {
    setPrevParams(initialParams);
    if (initialParams) {
      if (initialParams.description !== undefined) setDescription(initialParams.description);
      if (initialParams.amount !== undefined) setAmount(initialParams.amount);
      if (initialParams.categoryId !== undefined) setCategoryId(Number(initialParams.categoryId));
      if (initialParams.date !== undefined) setExpenseDate(initialParams.date);
      if (initialParams.isRecurring !== undefined) setIsRecurring(initialParams.isRecurring);
    }
  }

  useEffect(() => {
    userOverrodeCategory.current = false;
    hasEditedDescriptionRef.current = false;
  }, [initialParams]);

  const {
    aiSuggestion, isAiClassifying, merchantSuggestions, setMerchantSuggestions,
    isMatchingMerchant, duplicateMatch, isCheckingDuplicates, resetMlState,
  } = useExpenseMlAssist({
    userId, description, amount, categories, isEditMode,
    userOverrodeCategory, hasEditedDescriptionRef, onAutoSelectCategory: setCategoryId,
  });

  const intake = useExpenseIntakeActions({
    description, currSymbol, categories, errors, hasEditedDescriptionRef,
    setDescription, setAmount, setCategoryId, setExpenseDate, setErrors, showAlert,
  });

  const applyMerchantSuggestion = useCallback((chosen: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    hasEditedDescriptionRef.current = true;
    setDescription(chosen);
    setMerchantSuggestions([]);
  }, [setMerchantSuggestions]);

  const toggleRecurring = useCallback((val: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsRecurring(val);
  }, []);

  const resetForm = useCallback(() => {
    setDescription('');
    setAmount('');
    setExpenseDate(toLocalDateString());
    setIsRecurring(false);
    resetMlState();
    userOverrodeCategory.current = false;
    hasEditedDescriptionRef.current = false;
    setErrors({});
    setSubmitError(null);
  }, [resetMlState]);

  const handleSaveExpense = useCallback(async () => {
    if (submittingRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const fieldErrors = validateExpenseFormDraft({
      description, amount, categoryId, expenseDate, isRecurring, frequency, intervalDays,
    });
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      const firstError = Object.values(fieldErrors)[0];
      setSubmitError(firstError);
      showAlert('Validation Error', firstError);
      return;
    }

    setErrors({});
    setSubmitError(null);
    if (!userId) {
      setSubmitError('User session missing.');
      showAlert('Error', 'User session missing.');
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const cleanDesc = description.trim();
      const numAmount = Number.parseFloat(amount.trim());

      if (isEditMode && editId) {
        await expenseRepository.update(editId, userId, {
          description: cleanDesc,
          amount: numAmount,
          categoryId: categoryId || undefined,
          expenseDate: expenseDate.trim(),
          isRecurring,
        });
        submitCategoryMlFeedback({ transactionId: String(editId), description: cleanDesc, aiSuggestion, categories, categoryId });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showAlert('Updated', 'Expense updated successfully.', [
          { text: 'OK', onPress: () => { resetForm(); onSuccess(); } },
        ]);
      } else {
        const payload: ExpenseRequest & { frequency?: string; intervalDays?: number } = {
          description: cleanDesc,
          amount: numAmount,
          categoryId: categoryId as number,
          expenseDate: expenseDate.trim(),
          isRecurring,
        };
        if (isRecurring) {
          payload.frequency = frequency;
          if (frequency === 'CUSTOM') payload.intervalDays = Number.parseInt(intervalDays.trim(), 10);
        }

        const savedExpense = isRecurring
          ? ((await expenseRepository.createRecurring(userId, payload)) as { id?: number | string } | null)
          : ((await expenseRepository.create(userId, payload)) as { id?: number | string } | null);

        if (savedExpense?.id) {
          submitCategoryMlFeedback({ transactionId: String(savedExpense.id), description: cleanDesc, aiSuggestion, categories, categoryId });
        }
        notifyTransactionRecorded({
          kind: 'DEBIT',
          amount: numAmount,
          currency: currSymbol,
          label: categories.find((cat) => cat.id === categoryId)?.name ?? 'Expense',
          detail: cleanDesc,
        }).catch(() => {});

        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        const saveMessage = await buildExpenseSaveMessage(userId, expenseDate);
        showAlert('Logged!', saveMessage, [{ text: 'View Dashboard', onPress: onSuccess }]);
        resetForm();
      }
    } catch (e: unknown) {
      const isApiErr = e instanceof ApiError;
      if (isApiErr && e.validationErrors) {
        const mapped = mapExpenseValidationErrors(e.validationErrors);
        if (Object.keys(mapped).length > 0) setErrors(mapped);
      }
      const msg = isApiErr ? e.message : (e instanceof Error ? e.message : 'Could not save expense transaction.');
      setSubmitError(msg);
      showAlert('Save Error', msg);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    description, amount, categoryId, expenseDate, isRecurring, frequency, intervalDays,
    isEditMode, editId, userId, currSymbol, categories, aiSuggestion, resetForm, onSuccess, showAlert,
  ]);

  return {
    description, setDescription: updateDescription, amount, setAmount,
    categoryId, setCategoryId, expenseDate, setExpenseDate,
    isRecurring, toggleRecurring, frequency, setFrequency, intervalDays, setIntervalDays,
    aiSuggestion, isAiClassifying, merchantSuggestions, isMatchingMerchant, applyMerchantSuggestion,
    duplicateMatch, isCheckingDuplicates, userOverrodeCategory,
    focusedField, setFocusedField, errors, setErrors, submitError, setSubmitError, isSubmitting,
    ...intake,
    handleSaveExpense, resetForm,
  };
}
