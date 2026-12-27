/** Mutation handlers (delete, pause, deposit, edit) for recurring expenses, incomes, and goals. */
import * as Haptics from 'expo-haptics';
import { apiRequest, ApiError } from '../../services/api';
import { toLocalDateString } from '../../utils/date';
import {
  RecurringIncome,
  RecurringSavingsGoal,
  Subscription,
} from '../../components/subscriptions/subscriptionsTypes';

interface SubscriptionMutationDeps {
  userId: string | null;
  currSym: string;
  router: { push: (href: { pathname: string; params: Record<string, string> }) => void };
  showAlert: (
    title: string,
    message: string,
    buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
    type?: 'info' | 'success' | 'error' | 'warning' | 'destructive'
  ) => void;
  subscriptions: Subscription[];
  setSubscriptions: React.Dispatch<React.SetStateAction<Subscription[]>>;
  recurringIncomes: RecurringIncome[];
  setRecurringIncomes: React.Dispatch<React.SetStateAction<RecurringIncome[]>>;
  recurringSavings: RecurringSavingsGoal[];
  setRecurringSavings: React.Dispatch<React.SetStateAction<RecurringSavingsGoal[]>>;
  setDepositModalGoal: React.Dispatch<React.SetStateAction<RecurringSavingsGoal | null>>;
  refreshAll: () => Promise<void>;
}

export function createSubscriptionMutations(deps: SubscriptionMutationDeps) {
  const {
    userId,
    currSym,
    router,
    showAlert,
    subscriptions,
    setSubscriptions,
    recurringIncomes,
    setRecurringIncomes,
    recurringSavings,
    setRecurringSavings,
    setDepositModalGoal,
    refreshAll,
  } = deps;

  const handleDeleteSubscription = (sub: Subscription) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Cancel Subscription?',
      `Are you sure you want to stop tracking "${sub.description}"? Past transactions won't be deleted.`,
      [
        { text: 'Keep It', style: 'cancel' },
        {
          text: 'Cancel Plan',
          style: 'destructive',
          onPress: async () => {
            const snapshot = subscriptions;
            setSubscriptions((prev) => prev.filter((s) => s.id !== sub.id));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            try {
              await apiRequest(`/expenses/recurring/${sub.id}`, { method: 'DELETE' });
            } catch (e: unknown) {
              setSubscriptions(snapshot);
              const msg = e instanceof ApiError ? e.message : 'Could not delete subscription.';
              showAlert('Cancellation Error', msg);
            }
          },
        },
      ]
    );
  };

  const handleDeleteIncome = (inc: RecurringIncome) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Delete Recurring Income?',
      `Are you sure you want to remove recurring income "${inc.source}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Income',
          style: 'destructive',
          onPress: async () => {
            const snapshot = recurringIncomes;
            setRecurringIncomes((prev) => prev.filter((i) => i.id !== inc.id));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            try {
              await apiRequest(`/incomes/${inc.id}/user/${userId}`, { method: 'DELETE' });
            } catch (e: unknown) {
              setRecurringIncomes(snapshot);
              const msg = e instanceof ApiError ? e.message : 'Could not delete income stream.';
              showAlert('Delete Error', msg, undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  const handleEditIncome = (inc: RecurringIncome) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({
      pathname: '/(tabs)/add-expense',
      params: {
        editType: 'income',
        editId: String(inc.id),
        editSource: inc.source,
        editAmount: String(inc.amount),
        editDate: inc.incomeDate || toLocalDateString(),
        editDescription: inc.description || '',
        editIsRecurring: 'true',
        editFrequency: inc.frequency || 'MONTHLY',
        editIntervalDays: String(inc.intervalDays || '1'),
        editKind: inc.kind || '',
        editCountsToward: inc.countsTowardMonth || '',
        editReimbursedCategoryId: inc.reimbursedCategoryId != null ? String(inc.reimbursedCategoryId) : '',
      },
    });
  };

  const handleDeleteSavingsGoal = (goal: RecurringSavingsGoal) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    showAlert(
      'Delete Chit / Savings Plan?',
      `Are you sure you want to remove "${goal.name}"? Accumulated progress will be cleared.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Plan',
          style: 'destructive',
          onPress: async () => {
            const snapshot = recurringSavings;
            setRecurringSavings((prev) => prev.filter((g) => g.id !== goal.id));
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            try {
              await apiRequest(`/savings/goals/${goal.id}/user/${userId}`, { method: 'DELETE' });
            } catch (e: unknown) {
              setRecurringSavings(snapshot);
              const msg = e instanceof ApiError ? e.message : 'Could not delete savings goal.';
              showAlert('Delete Error', msg, undefined, 'error');
            }
          },
        },
      ],
      'destructive'
    );
  };

  const handleEditSavingsGoal = (goal: RecurringSavingsGoal) => {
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
        editIsRecurring: String(goal.isRecurring !== false),
        editRecurringAmount: String(goal.recurringAmount || ''),
        editFrequency: goal.frequency || 'MONTHLY',
        editIntervalDays: String(goal.intervalDays || '30'),
      },
    });
  };

  const handleDepositSubmit = async (goal: RecurringSavingsGoal, amount: number) => {
    try {
      await apiRequest(`/savings/goals/${goal.id}/deposit/user/${userId}?amount=${amount}`, {
        method: 'POST',
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert(
        'Installment Deposited',
        `Successfully contributed ${currSym}${amount.toLocaleString()} to ${goal.name}.`,
        undefined,
        'success'
      );
      setDepositModalGoal(null);
      void refreshAll();
    } catch (e: unknown) {
      const msg = e instanceof ApiError ? e.message : 'Could not record installment deposit.';
      showAlert('Deposit Failed', msg, undefined, 'error');
      throw e;
    }
  };

  return {
    handleDeleteSubscription,
    handleDeleteIncome,
    handleEditIncome,
    handleDeleteSavingsGoal,
    handleEditSavingsGoal,
    handleDepositSubmit,
  };
}
