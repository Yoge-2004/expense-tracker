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
import { useState, useEffect, useCallback } from 'react';
import * as Haptics from 'expo-haptics';
import { ApiError } from '../services/api';
import { budgetRepository } from '../services/repositories';
import { AlertButton, AlertType } from '../context/AlertContext';

export interface ExistingBudgetItem {
  budgetId?: number | string;
  categoryId: number | string;
  categoryName?: string;
  limit?: number | string;
  amount?: number | string;
  spent?: number | string;
  percentage?: number;
  period?: string;
  intervalDays?: number | string | null;
  [key: string]: unknown;
}

export interface UseBudgetFormOptions {
  userId: string | number | null;
  categories: { id: number; name: string }[];
  isEditMode: boolean;
  editId?: string;
  initialParams?: {
    categoryId?: string;
    amount?: string;
    period?: string;
    intervalDays?: string;
  };
  onSuccess: () => void;
  showAlert: (title: string, message?: string, buttons?: AlertButton[], type?: AlertType) => void;
}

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
                const msg = e instanceof ApiError ? e.message : (e instanceof Error ? e.message : 'Could not delete budget.');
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
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const fieldErrors: Record<string, string> = {};

    if (!budgetCategoryId) {
      fieldErrors.budgetCategory = 'Please select a category for this budget.';
    }

    const cleanLimit = budgetLimit.trim();
    if (!cleanLimit) {
      fieldErrors.budgetLimit = 'Budget limit amount is required.';
    } else {
      const numLimit = Number.parseFloat(cleanLimit);
      if (Number.isNaN(numLimit) || numLimit <= 0) {
        fieldErrors.budgetLimit = 'Please enter a valid positive budget amount.';
      } else if (numLimit > 100000000) {
        fieldErrors.budgetLimit = 'Budget cap cannot exceed 100,000,000.';
      }
    }

    const parsedIntervalDays = Number.parseInt(budgetIntervalDays.trim(), 10);
    if (budgetPeriod === 'CUSTOM') {
      if (Number.isNaN(parsedIntervalDays) || parsedIntervalDays <= 0 || parsedIntervalDays > 365) {
        fieldErrors.budgetIntervalDays = 'Please enter a valid number of days (1–365).';
      }
    }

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
    setIsSubmitting(true);

    try {
      const numLimit = Number.parseFloat(cleanLimit);
      await budgetRepository.setBudget(userId, {
        categoryId: budgetCategoryId,
        limitAmount: numLimit,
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
      const isApiErr = e instanceof ApiError;
      if (isApiErr && e.validationErrors) {
        const mapped: Record<string, string> = {};
        if (e.validationErrors.categoryId || e.validationErrors.category) {
          mapped.budgetCategory = e.validationErrors.categoryId || e.validationErrors.category;
        }
        if (e.validationErrors.limitAmount || e.validationErrors.amount) {
          mapped.budgetLimit = e.validationErrors.limitAmount || e.validationErrors.amount;
        }
        if (e.validationErrors.intervalDays) {
          mapped.budgetIntervalDays = e.validationErrors.intervalDays;
        }
        if (Object.keys(mapped).length > 0) setErrors(mapped);
      }
      const msg = isApiErr ? e.message : (e instanceof Error ? e.message : 'Could not save category budget.');
      setSubmitError(msg);
      showAlert('Budget Error', msg);
    } finally {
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
