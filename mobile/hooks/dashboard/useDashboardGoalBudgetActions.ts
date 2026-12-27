/**
 * @file useDashboardGoalBudgetActions.ts
 * @description Edit-navigation and delete-confirmation handlers for savings goals and category budgets (SRP).
 */
import type { Dispatch, SetStateAction } from 'react';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { useAlert } from '../../context/alert/AlertContext';
import { apiRequest, ApiError } from '../../services/api';
import type { SavingsGoalItem } from '../../components/dashboard/metrics/SavingsGoalsSection';
import type { BudgetStatus } from './useDashboardData';

interface UseDashboardGoalBudgetActionsParams {
  userId: string | null;
  currSymbol: string;
  fetchData: (silent?: boolean) => Promise<void>;
  setSavingsGoals: Dispatch<SetStateAction<SavingsGoalItem[]>>;
  setBudgets: Dispatch<SetStateAction<BudgetStatus[]>>;
}

/** Provides goal and budget edit/delete actions for the dashboard screen. */
export function useDashboardGoalBudgetActions({
  userId,
  currSymbol,
  fetchData,
  setSavingsGoals,
  setBudgets,
}: UseDashboardGoalBudgetActionsParams) {
  const { showAlert } = useAlert();
  const router = useRouter();

  const handleGoalEdit = (goal: SavingsGoalItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({
      pathname: '/(tabs)/add-expense',
      params: {
        editType: 'savings',
        editId: String(goal.id),
        editName: goal.name,
        editTargetAmount: String(goal.targetAmount),
        editCurrentAmount: String(goal.currentAmount),
        editTargetDate: goal.targetDate || '',
        editIsRecurring: String(goal.isRecurring || false),
        editRecurringAmount: String(goal.recurringAmount || ''),
        editFrequency: goal.frequency || 'MONTHLY',
        editIntervalDays: String(goal.intervalDays || '30'),
      },
    });
  };

  const handleGoalDelete = (goal: SavingsGoalItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Delete Savings Goal?',
      `Are you sure you want to remove "${goal.name}"? Accumulated progress (${currSymbol}${Number(goal.currentAmount || 0).toLocaleString()}) will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Goal',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiRequest(`/savings/goals/${goal.id}/user/${userId}`, { method: 'DELETE' });
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              setSavingsGoals((prev) => prev.filter((g) => g.id !== goal.id));
              showAlert('Deleted', 'Savings goal removed successfully.', undefined, 'success');
              void fetchData(true);
            } catch (e: unknown) {
              const msg = e instanceof ApiError ? e.message : 'Could not delete savings goal.';
              showAlert('Delete Failed', msg, undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  const handleBudgetEdit = (b: BudgetStatus) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({
      pathname: '/(tabs)/add-expense',
      params: {
        editType: 'budget',
        editId: String(b.budgetId || b.categoryId),
        editCategoryId: String(b.categoryId),
        editAmount: String(b.limit ?? b.amount ?? ''),
        editPeriod: b.period || 'MONTHLY',
        editIntervalDays: String(b.intervalDays || '30'),
      },
    });
  };

  const handleBudgetDelete = (b: BudgetStatus) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Delete Category Budget?',
      `Are you sure you want to remove the spending limit for ${b.categoryName}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Budget',
          style: 'destructive',
          onPress: async () => {
            try {
              if (b.budgetId) {
                await apiRequest(`/expenses/budget/${b.budgetId}`, { method: 'DELETE' });
              } else {
                await apiRequest(`/expenses/budget/user/${userId}/category/${b.categoryId}`, { method: 'DELETE' });
              }
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              setBudgets((prev) =>
                prev.filter((item) => (item.budgetId ? item.budgetId !== b.budgetId : item.categoryId !== b.categoryId))
              );
              showAlert('Budget Deleted', 'Category spending cap removed successfully.', undefined, 'success');
              void fetchData(true);
            } catch (e: unknown) {
              const msg = e instanceof ApiError ? e.message : 'Could not delete category budget.';
              showAlert('Delete Failed', msg, undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  return {
    handleGoalEdit,
    handleGoalDelete,
    handleBudgetEdit,
    handleBudgetDelete,
  };
}
