/**
 * @file useAddExpenseScreen.ts
 * @description Encapsulates route-param hydration, form hooks, logging momentum,
 * keyboard shortcuts, and modal state for AddExpenseScreen (SRP).
 */

import { useState, useCallback, useMemo, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useScreenFocused } from '../useScreenFocused';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../context/auth/AuthContext';
import { useAlert } from '../../context/alert/AlertContext';
import { getCurrencySymbol } from '../../services/currency';
import { Colors } from '../../constants/theme';
import { useCategories } from '../categories/useCategories';
import { useExpenseForm } from './useExpenseForm';
import { useIncomeForm } from './useIncomeForm';
import { useSavingsGoalForm } from './useSavingsGoalForm';
import { useBudgetForm } from './useBudgetForm';
import { useKeyboardShortcuts } from '../desktop/useDesktopInteractions';
import { LoggingMomentum, computeLoggingMomentum } from '../../utils/insights/loggingMomentum';
import { AddRecordTab } from '../../components/forms/expense/AddExpenseSidePanel';

export type CalendarTarget = 'expense' | 'income' | 'savings';

type AddExpenseParams = {
  editType?: AddRecordTab;
  editId?: string;
  editDescription?: string;
  editAmount?: string;
  editCategoryId?: string;
  editDate?: string;
  editSource?: string;
  editIsRecurring?: string;
  editFrequency?: string;
  editIntervalDays?: string;
  editKind?: string;
  editCountsToward?: string;
  editReimbursedCategoryId?: string;
  editName?: string;
  editTargetAmount?: string;
  editCurrentAmount?: string;
  editTargetDate?: string;
  editRecurringAmount?: string;
  editPeriod?: string;
  amount?: string;
  description?: string;
  merchant?: string;
  categoryId?: string;
};

const EMPTY_PARAMS: Record<keyof AddExpenseParams, string> = {
  editId: '', editType: '', editDescription: '', editAmount: '', editCategoryId: '',
  editDate: '', editSource: '', editIsRecurring: '', editFrequency: '', editIntervalDays: '',
  editKind: '', editCountsToward: '', editReimbursedCategoryId: '', editName: '',
  editTargetAmount: '', editCurrentAmount: '', editTargetDate: '', editRecurringAmount: '',
  editPeriod: '', amount: '', description: '', merchant: '', categoryId: '',
};

const VALID_FREQUENCIES = new Set(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM']);

export function useAddExpenseScreen() {
  const { userId, theme, currency, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const router = useRouter();
  const params = useLocalSearchParams<AddExpenseParams>();

  const isEditMode = Boolean(params.editId && params.editId !== 'undefined' && params.editId !== '');
  const [activeTab, setActiveTab] = useState<AddRecordTab>(() => params.editType || 'expense');
  const [prevEditType, setPrevEditType] = useState(params.editType);
  if (params.editType !== prevEditType) {
    setPrevEditType(params.editType);
    if (params.editType) setActiveTab(params.editType);
  }

  const categoriesState = useCategories(userId);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarTarget, setCalendarTarget] = useState<CalendarTarget>('expense');
  const [momentum, setMomentum] = useState<LoggingMomentum | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void AsyncStorage.getItem(`expense_cache_v4_${userId}`)
      .catch(() => null)
      .then((cacheRaw) => {
        if (!active) return;
        try {
          if (!cacheRaw) {
            setMomentum(computeLoggingMomentum([]));
            return;
          }
          const parsed = JSON.parse(cacheRaw) as
            | { expenses?: { expenseDate?: string; date?: string }[]; incomes?: { incomeDate?: string; date?: string }[] }
            | { expenseDate?: string; date?: string }[];
          const expList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.expenses) ? parsed.expenses : [];
          const incList = !Array.isArray(parsed) && Array.isArray(parsed?.incomes) ? parsed.incomes : [];
          const dates = [
            ...expList.map((e) => e.expenseDate || e.date),
            ...incList.map((i) => i.incomeDate || i.date),
          ];
          setMomentum(computeLoggingMomentum(dates));
        } catch {
          setMomentum(null);
        }
      });
    return () => { active = false; };
  }, [userId]);

  const currSymbol = getCurrencySymbol(currency);
  const colors = themeColors || Colors[theme];
  const handleSuccessNavigate = useCallback(() => { router.replace('/(tabs)'); }, [router]);

  const expenseInitialParams = useMemo(() => ({
    description: params.editDescription || params.description || params.merchant || '',
    amount: params.editAmount || params.amount || '',
    categoryId: params.editCategoryId || params.categoryId,
    date: params.editDate,
    isRecurring:
      params.editIsRecurring === 'true' || params.editIsRecurring === '1'
        ? true
        : params.editIsRecurring === 'false' || params.editIsRecurring === '0'
        ? false
        : undefined,
  }), [params.editDescription, params.description, params.merchant, params.editAmount, params.amount, params.editCategoryId, params.categoryId, params.editDate, params.editIsRecurring]);

  const expenseForm = useExpenseForm({
    userId, currSymbol, categories: categoriesState.categories,
    isEditMode: isEditMode && (!params.editType || params.editType === 'expense'),
    editId: params.editId, initialParams: expenseInitialParams,
    onSuccess: handleSuccessNavigate, showAlert,
  });

  const incomeInitialParams = useMemo(() => ({
    source: params.editSource,
    amount: params.editAmount,
    date: params.editDate,
    description: params.editDescription,
    isRecurring: params.editIsRecurring === 'true' || params.editIsRecurring === '1',
    frequency: params.editFrequency && VALID_FREQUENCIES.has(params.editFrequency)
      ? (params.editFrequency as 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM')
      : undefined,
    intervalDays: params.editIntervalDays,
    kind: params.editKind,
    countsToward: params.editCountsToward,
    reimbursedCategoryId: params.editReimbursedCategoryId ? Number(params.editReimbursedCategoryId) : null,
  }), [params.editSource, params.editAmount, params.editDate, params.editDescription, params.editIsRecurring, params.editFrequency, params.editIntervalDays, params.editKind, params.editCountsToward, params.editReimbursedCategoryId]);

  const incomeForm = useIncomeForm({
    userId, currSymbol, isEditMode: isEditMode && params.editType === 'income',
    editId: params.editId, initialParams: incomeInitialParams,
    onSuccess: handleSuccessNavigate, showAlert,
  });

  const savingsInitialParams = useMemo(() => ({
    name: params.editName,
    targetAmount: params.editTargetAmount,
    currentAmount: params.editCurrentAmount,
    targetDate: params.editTargetDate,
    isRecurring: params.editIsRecurring === 'true' || params.editIsRecurring === '1',
    recurringAmount: params.editRecurringAmount,
    frequency: params.editFrequency,
    intervalDays: params.editIntervalDays,
  }), [params.editName, params.editTargetAmount, params.editCurrentAmount, params.editTargetDate, params.editIsRecurring, params.editRecurringAmount, params.editFrequency, params.editIntervalDays]);

  const savingsGoalForm = useSavingsGoalForm({
    userId, currSymbol, isEditMode: isEditMode && params.editType === 'savings',
    editId: params.editId, initialParams: savingsInitialParams,
    onSuccess: handleSuccessNavigate, showAlert,
  });

  const budgetInitialParams = useMemo(() => ({
    categoryId: params.editCategoryId,
    amount: params.editAmount,
    period: params.editPeriod,
    intervalDays: params.editIntervalDays,
  }), [params.editCategoryId, params.editAmount, params.editPeriod, params.editIntervalDays]);

  const budgetForm = useBudgetForm({
    userId, categories: categoriesState.categories,
    isEditMode: isEditMode && params.editType === 'budget',
    editId: params.editId, initialParams: budgetInitialParams,
    onSuccess: handleSuccessNavigate, showAlert,
  });

  const resetToAddNew = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.setParams(EMPTY_PARAMS);
    expenseForm.resetForm();
    incomeForm.resetForm();
    savingsGoalForm.resetForm();
    budgetForm.resetForm();
  }, [router, expenseForm, incomeForm, savingsGoalForm, budgetForm]);

  const openCalendar = useCallback((target: CalendarTarget) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setCalendarTarget(target);
    setShowCalendarModal(true);
  }, []);

  const handleSelectDate = useCallback((selectedDate: string) => {
    if (calendarTarget === 'income') {
      incomeForm.setIncomeDate(selectedDate);
    } else if (calendarTarget === 'savings') {
      savingsGoalForm.setGoalTargetDate(selectedDate);
    } else {
      expenseForm.setExpenseDate(selectedDate);
      if (expenseForm.errors.date) {
        expenseForm.setErrors((prev) => ({ ...prev, date: '' }));
      }
    }
    setShowCalendarModal(false);
  }, [calendarTarget, expenseForm, incomeForm, savingsGoalForm]);

  const isScreenFocused = useScreenFocused();
  const addShortcuts = useMemo(() => [
    { key: '1', handler: () => { if (!isEditMode) setActiveTab('expense'); } },
    { key: '2', handler: () => { if (!isEditMode) setActiveTab('income'); } },
    { key: '3', handler: () => { if (!isEditMode) setActiveTab('savings'); } },
    { key: '4', handler: () => { if (!isEditMode) setActiveTab('budget'); } },
    { key: 'c', alt: true, handler: () => setShowCategoryModal(true) },
    {
      key: 'Enter', mod: true, allowInInput: true,
      handler: () => {
        if (activeTab === 'expense') void expenseForm.handleSaveExpense();
        else if (activeTab === 'income') void incomeForm.handleSaveIncome();
        else if (activeTab === 'savings') void savingsGoalForm.handleSaveSavingsGoal();
        else void budgetForm.handleSaveBudget();
      },
    },
  ], [activeTab, budgetForm, expenseForm, incomeForm, isEditMode, savingsGoalForm]);

  useKeyboardShortcuts(addShortcuts, isScreenFocused);

  return {
    theme, currency, currSymbol, colors, params, isEditMode,
    activeTab, setActiveTab, momentum,
    ...categoriesState,
    expenseForm, incomeForm, savingsGoalForm, budgetForm,
    showCategoryModal, setShowCategoryModal,
    showCalendarModal, setShowCalendarModal, calendarTarget,
    resetToAddNew, openCalendar, handleSelectDate,
  };
}
