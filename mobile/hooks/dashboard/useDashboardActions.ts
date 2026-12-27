/**
 * @file useDashboardActions.ts
 * @description Transaction CRUD mutation dialogs, loan-split linking, and edit-navigation handlers
 * extracted from {@link ./useDashboardData} for SRP. Composes {@link ./useDashboardGoalBudgetActions}.
 */
import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';

import { useAlert } from '../../context/alert/AlertContext';
import { apiRequest, ApiError } from '../../services/api';
import type { SavingsGoalItem } from '../../components/dashboard/metrics/SavingsGoalsSection';
import type { UnifiedTxItem } from '../../components/dashboard/dashboardTypes';
import type { LoanAdjustment, LoanMetrics } from '../../services/loans';
import type { BudgetStatus, Expense, Income } from './useDashboardData';
import { toLocalDateString } from '../../utils/date';
import { useDashboardGoalBudgetActions } from './useDashboardGoalBudgetActions';

interface UseDashboardActionsParams {
  userId: string | null;
  currSymbol: string;
  fetchData: (silent?: boolean) => Promise<void>;
  setExpenses: Dispatch<SetStateAction<Expense[]>>;
  setIncomes: Dispatch<SetStateAction<Income[]>>;
  setSavingsGoals: Dispatch<SetStateAction<SavingsGoalItem[]>>;
  setBudgets: Dispatch<SetStateAction<BudgetStatus[]>>;
  setLoans: Dispatch<SetStateAction<LoanAdjustment[]>>;
  setLoanMetrics: Dispatch<SetStateAction<LoanMetrics | null>>;
}

export function useDashboardActions({
  userId,
  currSymbol,
  fetchData,
  setExpenses,
  setIncomes,
  setSavingsGoals,
  setBudgets,
  setLoans,
  setLoanMetrics,
}: UseDashboardActionsParams) {
  const { showAlert } = useAlert();
  const router = useRouter();

  const { handleGoalEdit, handleGoalDelete, handleBudgetEdit, handleBudgetDelete } =
    useDashboardGoalBudgetActions({
      userId,
      currSymbol,
      fetchData,
      setSavingsGoals,
      setBudgets,
    });

  const handleTransactionEdit = (tx: UnifiedTxItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (tx.type === 'expense') {
      router.push({
        pathname: '/(tabs)/add-expense',
        params: {
          editType: 'expense',
          editId: String(tx.id),
          editDescription: tx.expenseRaw?.description || tx.title,
          editAmount: String(tx.expenseRaw?.amount || tx.amount),
          editCategoryId: String(tx.expenseRaw?.categoryId || ''),
          editDate: tx.expenseRaw?.expenseDate || tx.date,
          editIsRecurring: String(Boolean(tx.expenseRaw?.isRecurring || tx.expenseRaw?.recurring)),
        },
      });
    } else {
      router.push({
        pathname: '/(tabs)/add-expense',
        params: {
          editType: 'income',
          editId: String(tx.id),
          editSource: tx.incomeRaw?.source || tx.title,
          editAmount: String(tx.incomeRaw?.amount || tx.amount),
          editDate: tx.incomeRaw?.incomeDate || tx.date,
          editDescription: tx.incomeRaw?.description || '',
          editIsRecurring: String(tx.incomeRaw?.isRecurring || false),
          editFrequency: tx.incomeRaw?.frequency || 'MONTHLY',
          editIntervalDays: String(tx.incomeRaw?.intervalDays || '1'),
          editKind: tx.incomeRaw?.kind || '',
          editCountsToward: tx.incomeRaw?.countsTowardMonth || '',
          editReimbursedCategoryId: String(tx.incomeRaw?.reimbursedCategoryId || ''),
        },
      });
    }
  };

  const handleTransactionDelete = (tx: UnifiedTxItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const isIncome = tx.type === 'income';
    showAlert(
      `Delete ${isIncome ? 'Income' : 'Expense'}?`,
      `Are you sure you want to delete "${tx.title}" (${isIncome ? '+' : '-'}${currSymbol}${Number(tx.amount || 0).toLocaleString()})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              if (isIncome) {
                await apiRequest(`/incomes/${tx.id}/user/${userId}`, { method: 'DELETE' });
                setIncomes((prev) => prev.filter((i) => i.id !== tx.id));
              } else {
                await apiRequest(`/expenses/${tx.id}/user/${userId}`, { method: 'DELETE' });
                setExpenses((prev) => prev.filter((e) => e.id !== tx.id));
              }
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              showAlert('Deleted', `${isIncome ? 'Income' : 'Expense'} record removed successfully.`, undefined, 'success');
              void fetchData(true);
            } catch (e: unknown) {
              const msg = e instanceof ApiError ? e.message : `Could not delete ${isIncome ? 'income' : 'expense'} record.`;
              showAlert('Delete Failed', msg, undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  const handleTransactionPress = (tx: UnifiedTxItem) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const isIncome = tx.type === 'income';
    showAlert(
      `${isIncome ? 'Income' : 'Expense'} Actions`,
      `"${tx.title}" · ${isIncome ? '+' : '-'}${currSymbol}${Number(tx.amount || 0).toLocaleString()}`,
      [
        { text: 'Cancel', style: 'cancel' },
        ...(!isIncome && userId
          ? [
              {
                text: 'Split / Link to Loan',
                style: 'teal' as const,
                onPress: () => {
                  showAlert(
                    'Convert / Link to Loan',
                    `Convert "${tx.title}" (${currSymbol}${tx.amount}) into a loan / split record (peer, personal, or bank)?`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Create Loan',
                        style: 'teal' as const,
                        onPress: async () => {
                          try {
                            const { createLoan, getLoanMetrics } = await import('../../services/loans');
                            const created = await createLoan(userId, {
                              counterparty: 'Friend',
                              type: 'LENT',
                              amount: tx.amount,
                              adjustmentDate: tx.date || toLocalDateString(),
                              notes: `Split from: ${tx.title}`,
                              expenseId: tx.id,
                            });
                            setLoans((prev) => [created, ...prev]);
                            getLoanMetrics(userId).then((m) => setLoanMetrics(m)).catch(() => {});
                            showAlert(
                              'Loan Record Created',
                              `Created friend adjustment for ${tx.title}. Tap Edit under Loans to adjust counterparty or split amount.`,
                              undefined,
                              'success'
                            );
                          } catch (err: unknown) {
                            const msg = err instanceof Error && err.message ? err.message : 'Could not link expense to loan';
                            showAlert('Action Failed', msg, undefined, 'error');
                          }
                        },
                      },
                    ]
                  );
                },
              },
            ]
          : []),
        { text: 'Edit', onPress: () => handleTransactionEdit(tx) },
        { text: 'Delete', style: 'destructive', onPress: () => handleTransactionDelete(tx) },
      ]
    );
  };

  const rowActions = useRef({ press: handleTransactionPress, edit: handleTransactionEdit, remove: handleTransactionDelete });
  useEffect(() => {
    rowActions.current = { press: handleTransactionPress, edit: handleTransactionEdit, remove: handleTransactionDelete };
  });
  const onRowPress = useCallback((tx: UnifiedTxItem) => rowActions.current.press(tx), []);
  const onRowEdit = useCallback((tx: UnifiedTxItem) => rowActions.current.edit(tx), []);
  const onRowDelete = useCallback((tx: UnifiedTxItem) => rowActions.current.remove(tx), []);

  return {
    handleGoalEdit,
    handleGoalDelete,
    handleBudgetEdit,
    handleBudgetDelete,
    onRowPress,
    onRowEdit,
    onRowDelete,
  };
}
