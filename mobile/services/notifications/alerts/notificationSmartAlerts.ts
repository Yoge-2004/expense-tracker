/**
 * @file notificationSmartAlerts.ts
 * @description Milestone alerts, smart due/month-end reminder delegation, and recorded-transaction
 * confirmation notifications extracted from {@link ./notifications} for SRP and DIP.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { createSmartReminderScheduler } from './notificationSmartScheduler';
import { getActiveNotificationAccentColor } from '../notificationThemeColor';

const TRANSACTION_ALERTS_KEY = 'expense_tracker_transaction_alerts_enabled';

export interface RecordedTransaction {
  /** DEBIT for an expense, CREDIT for income. */
  kind: 'DEBIT' | 'CREDIT';
  amount: number;
  currency?: string;
  /** Category for a debit, source for a credit. */
  label: string;
  /** Description or note. */
  detail?: string;
}

/** Injected runtime dependencies for smart reminders & milestone alerts (DIP). */
export interface NotificationAlertsDeps {
  isExpoGo: boolean;
  Notifications: typeof NotificationsType | null;
  remindersChannelId: string;
  debitChannelId: string;
  customNotificationSound: string;
  serverPushActive: () => Promise<boolean>;
  requestNotificationPermissions: () => Promise<boolean>;
  resolveNotificationSound: () => Promise<string | boolean | undefined>;
  formatNotificationAmount: (amount: string | number | null | undefined, currency?: string, fixedDecimals?: number) => string;
}

/** Creates the smart-reminders and milestone-alerts controller bound to injected runtime deps. */
export function createSmartAlertsController(deps: NotificationAlertsDeps) {
  const {
    isExpoGo,
    Notifications,
    remindersChannelId,
    debitChannelId: DEBIT_CHANNEL_ID,
    customNotificationSound: CUSTOM_NOTIFICATION_SOUND,
    serverPushActive,
    requestNotificationPermissions,
    resolveNotificationSound,
    formatNotificationAmount,
  } = deps;

  const smartScheduler = createSmartReminderScheduler({
    isExpoGo,
    Notifications,
    remindersChannelId,
    requestNotificationPermissions,
    resolveNotificationSound,
  });

  async function notifySalaryCredit(amount: number, currency: string = '₹', source: string = 'Salary'): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    try {
      if (!(await requestNotificationPermissions())) return false;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `${source} Credited: ${formatNotificationAmount(amount, currency)}`,
          body: 'Your earnings have landed. Allocate to savings goals, SIPs, and fixed commitments before spending begins!',
          sound: await resolveNotificationSound(),
          color: getActiveNotificationAccentColor(),
          data: { appInternal: true, screen: '/(tabs)/index', tab: 'incomes' },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to trigger salary notification:', error);
      return false;
    }
  }

  async function notifyBudgetThresholdAlert(
    categoryName: string,
    percentSpent: number,
    remainingAmt: number,
    currency: string = '₹'
  ): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (await serverPushActive()) return false;
    try {
      if (!(await requestNotificationPermissions())) return false;
      const isExceeded = percentSpent >= 100;
      const title = isExceeded
        ? `Budget Exceeded: ${categoryName}`
        : `Budget Warning: ${categoryName} (${Math.round(percentSpent)}%)`;
      const body = isExceeded
        ? `You have exceeded your limit for ${categoryName} by ${formatNotificationAmount(Math.abs(remainingAmt), currency)}.`
        : `You have used ${Math.round(percentSpent)}% of your ${categoryName} budget. Remaining buffer: ${formatNotificationAmount(remainingAmt, currency)}.`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: await resolveNotificationSound(),
          color: getActiveNotificationAccentColor(),
          data: { appInternal: true, screen: '/(tabs)/index' },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to trigger budget alert:', error);
      return false;
    }
  }

  async function notifySubscriptionDue(
    subscriptionName: string,
    amount: number,
    dueDate: string,
    currency: string = '₹'
  ): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (await serverPushActive()) return false;
    try {
      if (!(await requestNotificationPermissions())) return false;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Upcoming Renewal: ${subscriptionName}`,
          body: `${subscriptionName} (${formatNotificationAmount(amount, currency, 2)}) is scheduled to renew on ${dueDate}. Review or ensure adequate balance.`,
          sound: await resolveNotificationSound(),
          color: getActiveNotificationAccentColor(),
          data: { appInternal: true, screen: '/(tabs)/subscriptions' },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to trigger subscription notification:', error);
      return false;
    }
  }

  async function notifySavingsGoalMilestone(
    goalName: string,
    progressPercent: number,
    savedAmount: number,
    targetAmount: number,
    currency: string = '₹'
  ): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (await serverPushActive()) return false;
    try {
      if (!(await requestNotificationPermissions())) return false;
      const isComplete = progressPercent >= 100;
      const title = isComplete
        ? `Goal Accomplished: ${goalName}!`
        : `Milestone Reached: ${goalName} (${progressPercent}%)`;
      const body = isComplete
        ? `Congratulations! You have reached 100% of your target: ${formatNotificationAmount(savedAmount, currency)}.`
        : `Great progress! You have saved ${formatNotificationAmount(savedAmount, currency)} of ${formatNotificationAmount(targetAmount, currency)} (${progressPercent}%).`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: await resolveNotificationSound(),
          color: getActiveNotificationAccentColor(),
          data: { appInternal: true, screen: '/(tabs)/index' },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to trigger savings milestone notification:', error);
      return false;
    }
  }

  async function getTransactionAlertsEnabled(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(TRANSACTION_ALERTS_KEY);
      return value === null ? true : value === 'true';
    } catch {
      return true;
    }
  }

  async function setTransactionAlertsEnabled(enabled: boolean): Promise<void> {
    await AsyncStorage.setItem(TRANSACTION_ALERTS_KEY, String(enabled));
  }

  async function notifyTransactionRecorded(transaction: RecordedTransaction): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    try {
      if (!(await getTransactionAlertsEnabled())) return false;
      if (!(await requestNotificationPermissions())) return false;

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(DEBIT_CHANNEL_ID, {
          name: 'Instant Debit & Transaction Alerts',
          description: 'Real-time alerts when debit/payment transactions occur.',
          importance: Notifications.AndroidImportance.MAX,
          sound: CUSTOM_NOTIFICATION_SOUND,
          vibrationPattern: [0, 200, 100, 200],
          enableVibrate: true,
          showBadge: true,
        }).catch(() => {});
      }

      const currency = transaction.currency ?? '₹';
      const amountText = formatNotificationAmount(transaction.amount, currency);
      const isDebit = transaction.kind === 'DEBIT';
      const body = [transaction.label, transaction.detail].filter((part) => part && part.trim()).join(' · ');

      await Notifications.scheduleNotificationAsync({
        content: {
          title: isDebit ? `Debit recorded: ${amountText}` : `Credit recorded: ${amountText}`,
          body: body || (isDebit ? 'Expense saved.' : 'Income saved.'),
          sound: await resolveNotificationSound(),
          color: getActiveNotificationAccentColor(),
          data: { appInternal: true, screen: '/(tabs)' },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to show transaction confirmation:', error);
      return false;
    }
  }

  return {
    notifySalaryCredit,
    notifyBudgetThresholdAlert,
    notifySubscriptionDue,
    notifySavingsGoalMilestone,
    ...smartScheduler,
    getTransactionAlertsEnabled,
    setTransactionAlertsEnabled,
    notifyTransactionRecorded,
  };
}
