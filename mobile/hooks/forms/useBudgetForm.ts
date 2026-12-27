/**
 * @module hooks/useBudgetForm
 * @description Stateful form hook (`useBudgetForm`) managing category budget validation,
 * period selection, edit hydration, and repository submission.
 *
 * @example
 * ```ts
 * const budgetForm = useBudgetForm({ existingBudget, onSuccess: () => router.back() });
 * ```
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { ApiError } from '../../services/api';
import { budgetRepository } from '../../services/repositories';
import {
  ExistingBudgetItem,
  UseBudgetFormOptions,
  mapBudgetApiValidationErrors,
  resolveBudgetErrorMessage,
  validateBudgetForm,
} from './budgetFormValidation';

export type { ExistingBudgetItem, UseBudgetFormOptions };

/** Stateful form hook managing category budget validation, period selection, and persistence. */
export function useBudgetForm({
  userId,
  categories,
  isEditMode,
  initialParams,
  onSuccess,
  showAlert,
}: UseBudgetFormOptions) {
  const [budgetCategoryId, setBudgetCategoryId] = useState<number | null>(
    initialParams?.categoryId ? Number(initialParams.categoryId) : null
  );
  const [budgetLimit, setBudgetLimit] = useState(initialParams?.amount || '');
  const [budgetPeriod, setBudgetPeriod] = useState<string>(initialParams?.period || 'MONTHLY');
  const [budgetIntervalDays, setBudgetIntervalDays] = useState<string>(
    initialParams?.intervalDays || '30'
  );
  const [existingBudgets, setExistingBudgets] = useState<ExistingBudgetItem[]>([]);
  const [isLoadingBudgets, setIsLoadingBudgets] = useState<boolean>(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // Default to first category if unselected
  const [prevCategories, setPrevCategories] = useState(categories);
  if (prevCategories !== categories) {
    setPrevCategories(categories);
    if (!budgetCategoryId && categories.length > 0) {
      setBudgetCategoryId(categories[0].id);
    }
  }

  const [prevParams, setPrevParams] = useState(initialParams);
  if (prevParams !== initialParams) {
    setPrevParams(initialParams);
    if (initialParams) {
      if (initialParams.categoryId !== undefined) {
        setBudgetCategoryId(initialParams.categoryId ? Number(initialParams.categoryId) : null);
      }
      if (initialParams.amount !== undefined) setBudgetLimit(initialParams.amount);
      if (initialParams.period !== undefined) setBudgetPeriod(initialParams.period || 'MONTHLY');
      if (initialParams.intervalDays !== undefined) setBudgetIntervalDays(initialParams.intervalDays || '30');
    }
  }

  const loadExistingBudgets = useCallback(async () => {
    if (!userId) return;
    try {
      setIsLoadingBudgets(true);
      const data = await budgetRepository.getStatusByUserId(userId, { skipCache: true });
      if (Array.isArray(data)) {
        setExistingBudgets(data as unknown as ExistingBudgetItem[]);
      }
    } catch {
      // ignore
    } finally {
      setIsLoadingBudgets(false);
    }
  }, [userId]);

  useEffect(() => {
    let active = true;
    if (userId) {
      budgetRepository.getStatusByUserId(userId)
        .then((data) => {
          if (active && Array.isArray(data)) {
            setExistingBudgets(data as unknown as ExistingBudgetItem[]);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [userId]);

  const [submitError, setSubmitError] = useState<string | null>(null);

  const resetForm = useCallback(() => {
    setBudgetLimit('');
    setBudgetPeriod('MONTHLY');
    setBudgetIntervalDays('30');
    setErrors({});
    setSubmitError(null);
  }, []);

  const handleDeleteBudgetFromList = useCallback(
    (b: ExistingBudgetItem) => {
      if (!userId) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      showAlert(
        'Delete Category Budget?',
        `Are you sure you want to remove the spending limit for ${b.categoryName || 'this category'}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete Budget',
            style: 'destructive',
            onPress: async () => {
              try {
                if (b.budgetId) {
                  await budgetRepository.deleteById(b.budgetId);
                } else {
                  await budgetRepository.deleteByUserAndCategory(userId, b.categoryId);
                }
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                showAlert(
                  'Budget Deleted',
                  'Category spending cap removed successfully.',
                  undefined,
                  'success'
                );
                void loadExistingBudgets();
              } catch (e: unknown) {
                const msg = resolveBudgetErrorMessage(e, 'Could not delete budget.');
                setSubmitError(msg);
                showAlert('Delete Failed', msg, undefined, 'error');
              }
            },
          },
        ],
        'destructive'
      );
    },
    [userId, loadExistingBudgets, showAlert]
  );

  const handleSaveBudget = useCallback(async () => {
    if (submittingRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const { fieldErrors, parsedLimit, parsedIntervalDays } = validateBudgetForm({
      budgetCategoryId,
      budgetLimit,
      budgetPeriod,
      budgetIntervalDays,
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
    if (!userId || budgetCategoryId == null) return;
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      await budgetRepository.setBudget(userId, {
        categoryId: budgetCategoryId,
        limitAmount: parsedLimit,
        period: budgetPeriod,
        ...(budgetPeriod === 'CUSTOM' ? { intervalDays: parsedIntervalDays } : {}),
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert(
        isEditMode ? 'Budget Updated' : 'Budget Saved',
        'Category spending cap saved successfully.',
        [
          {
            text: 'OK',
            onPress: () => {
              void loadExistingBudgets();
              if (isEditMode) onSuccess();
            },
          },
        ],
        'success'
      );
      if (!isEditMode) {
        setBudgetLimit('');
      }
    } catch (e: unknown) {
      if (e instanceof ApiError) {
        const mapped = mapBudgetApiValidationErrors(e.validationErrors);
        if (Object.keys(mapped).length > 0) setErrors(mapped);
      }
      const msg = resolveBudgetErrorMessage(e, 'Could not save category budget.');
      setSubmitError(msg);
      showAlert('Budget Error', msg);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    budgetCategoryId,
    budgetLimit,
    budgetPeriod,
    budgetIntervalDays,
    isEditMode,
    userId,
    loadExistingBudgets,
    onSuccess,
    showAlert,
  ]);

  return {
    budgetCategoryId,
    setBudgetCategoryId,
    budgetLimit,
    setBudgetLimit,
    budgetPeriod,
    setBudgetPeriod,
    budgetIntervalDays,
    setBudgetIntervalDays,
    existingBudgets,
    isLoadingBudgets,
    loadExistingBudgets,
    errors,
    setErrors,
    submitError,
    setSubmitError,
    isSubmitting,
    handleSaveBudget,
    handleDeleteBudgetFromList,
    resetForm,
  };
}
