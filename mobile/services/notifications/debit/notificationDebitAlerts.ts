/**
 * @file notificationDebitAlerts.ts
 * @description Local push alert emitters for instant debit confirmations and
 * batch capture summaries extracted from {@link ./notificationDebitPipeline} (SRP).
 */
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import type { ParsedTransaction } from '../../receipts/debitParser';
import { getActiveNotificationAccentColor } from '../notificationThemeColor';

export interface DebitAlertDeps {
  isExpoGo: boolean;
  Notifications: typeof NotificationsType | null;
  debitChannelId: string;
  customNotificationSound: string;
  requestNotificationPermissions: () => Promise<boolean>;
  resolveNotificationSound: () => Promise<string | boolean | undefined>;
  formatNotificationAmount: (
    amount: string | number | null | undefined,
    currency?: string,
    fixedDecimals?: number
  ) => string;
}

export function createDebitAlertEmitters(deps: DebitAlertDeps) {
  const {
    isExpoGo,
    Notifications,
    debitChannelId: DEBIT_CHANNEL_ID,
    customNotificationSound: CUSTOM_NOTIFICATION_SOUND,
    requestNotificationPermissions,
    resolveNotificationSound,
    formatNotificationAmount,
  } = deps;

  /** Triggers an immediate local push notification for a detected debit / financial transaction. */
  async function notifyInstantDebit(transaction: ParsedTransaction, autoAdded = false): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;

    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(DEBIT_CHANNEL_ID, {
          name: 'Instant Debit & Transaction Alerts',
          description: 'Real-time alerts when debit/payment transactions occur.',
          importance: Notifications.AndroidImportance.MAX,
          sound: CUSTOM_NOTIFICATION_SOUND,
          vibrationPattern: [0, 200, 100, 200],
          lightColor: '#E05D5D',
          enableVibrate: true,
          showBadge: true,
        }).catch(() => {});
      }

      const formattedAmt = formatNotificationAmount(transaction.amount, transaction.currency, 2);
      const merchant = (transaction.merchant || '').trim();
      const isDebit = transaction.direction === 'DEBIT';
      const title = isDebit
        ? merchant
          ? `${formattedAmt} at ${merchant}`
          : `Spent ${formattedAmt}`
        : merchant
          ? `Received ${formattedAmt} from ${merchant}`
          : `Received ${formattedAmt}`;

      const tailStr = transaction.accountTail ? ` · ending ${transaction.accountTail}` : '';
      const body = isDebit
        ? autoAdded
          ? `Logged to your spending${tailStr}. Tap to edit or pick a category.`
          : `Looks like a new charge${tailStr}. Tap to save it.`
        : autoAdded
          ? `Added to your income${tailStr}. Tap to review.`
          : `Looks like a new deposit${tailStr}. Tap to confirm.`;

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: await resolveNotificationSound(),
          color: getActiveNotificationAccentColor(),
          data: {
            appInternal: true,
            screen: '/(tabs)/index',
            amount: transaction.amount,
            merchant: transaction.merchant,
            direction: transaction.direction,
          },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });

      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to trigger instant debit notification:', error);
      return false;
    }
  }

  /** Emits a single clean summary notification when catching up multiple captured transactions. */
  async function notifyCapturedBatchSummary(expenseCount: number, incomeCount: number): Promise<boolean> {
    const total = expenseCount + incomeCount;
    if (total <= 0 || isExpoGo || !Notifications) return false;
    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

      const parts: string[] = [];
      if (expenseCount > 0) parts.push(`${expenseCount} ${expenseCount === 1 ? 'expense' : 'expenses'}`);
      if (incomeCount > 0) parts.push(`${incomeCount} ${incomeCount === 1 ? 'income' : 'incomes'}`);

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Caught up on ${total} ${total === 1 ? 'entry' : 'entries'}`,
          body: `Added ${parts.join(' and ')} from your recent bank alerts.`,
          sound: await resolveNotificationSound(),
          color: getActiveNotificationAccentColor(),
          data: { appInternal: true, screen: '/(tabs)/index' },
          ...(Platform.OS === 'android' ? { channelId: DEBIT_CHANNEL_ID } : {}),
        },
        trigger: null,
      });
      return true;
    } catch (error) {
      console.warn('[Notifications] Failed to emit batch capture summary:', error);
      return false;
    }
  }

  return { notifyInstantDebit, notifyCapturedBatchSummary };
}
