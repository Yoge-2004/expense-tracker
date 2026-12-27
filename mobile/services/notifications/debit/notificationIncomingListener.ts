/**
 * @file notificationIncomingListener.ts
 * @description On-device incoming notification listener with echo-prevention guards
 * extracted from {@link ./notificationDebitPipeline} (SRP).
 */
import type * as NotificationsType from 'expo-notifications';
import { parseFinancialMessage } from '../../receipts/debitParser';
import { REMINDER_ID_PREFIX } from '../../../utils/reminders/reminderPlan';
import { NATURAL_DAILY_PREFIX } from '../../../utils/reminders/naturalReminders';
import type { IncomingMessageOptions } from './notificationDebitPipeline';

const INTERNAL_ECHO_PATTERN =
  /Auto-Added (?:Debit|Expense|Income)|Debit recorded:|Credit recorded:|Synced \d+ Transactions?|Budget Warning:|Budget Exceeded:|Goal Accomplished:|Upcoming Renewal:|ExpenseTracker|Midday Expense Check|Daily Ledger Wrap-up|Recorded to your expenses automatically|Recorded to your ledger|Allocate to savings goals/i;

export interface IncomingListenerDeps {
  isExpoGo: boolean;
  Notifications: typeof NotificationsType | null;
  debitChannelId: string;
  remindersChannelId: string;
  alertsChannelId: string;
  onDebitMessage: (rawText: string, userId?: string | null, opts?: IncomingMessageOptions) => Promise<unknown>;
  onCreditMessage: (rawText: string, userId?: string | null, opts?: IncomingMessageOptions) => Promise<unknown>;
}

/**
 * Registers an on-device listener for incoming push/local notifications outside Expo Go
 * to auto-detect bank debit/credit alerts while guarding against internal app echoes.
 */
export function registerIncomingNotificationListenerWithDeps(
  deps: IncomingListenerDeps,
  userId?: string | null
) {
  const {
    isExpoGo,
    Notifications,
    debitChannelId,
    remindersChannelId,
    alertsChannelId,
    onDebitMessage,
    onCreditMessage,
  } = deps;

  if (isExpoGo || !Notifications) return null;
  try {
    const handleNotification = async (notification: NotificationsType.Notification) => {
      if (!notification) return;

      // 1. Guard against internal app-generated payloads
      const data = notification?.request?.content?.data;
      if (data && typeof data === 'object' && 'appInternal' in data && data.appInternal) return;

      const identifier = notification?.request?.identifier;
      if (
        typeof identifier === 'string' &&
        (identifier.startsWith(REMINDER_ID_PREFIX) ||
          identifier.startsWith('daily_') ||
          identifier.startsWith(NATURAL_DAILY_PREFIX))
      ) {
        return;
      }

      // 2. Guard against app channels
      const content = notification?.request?.content;
      const channelId =
        content && 'channelId' in content ? (content as { channelId?: string | null }).channelId : undefined;
      if (channelId === debitChannelId || channelId === remindersChannelId || channelId === alertsChannelId) {
        return;
      }

      // 3. Guard against internal notification keywords
      const title = notification?.request?.content?.title || '';
      const body = notification?.request?.content?.body || '';
      const fullText = `${title} ${body}`.trim();

      if (INTERNAL_ECHO_PATTERN.test(fullText) || !fullText) return;

      const parsed = parseFinancialMessage(fullText);
      if (!parsed.isFinancial) return;

      const rawDate =
        typeof notification.date === 'number' && Number.isFinite(notification.date) && notification.date > 0
          ? notification.date < 1e12
            ? notification.date * 1000
            : notification.date
          : undefined;
      const opts = rawDate ? { capturedAt: rawDate } : undefined;
      if (parsed.direction === 'DEBIT') {
        await onDebitMessage(fullText, userId, opts);
      } else if (parsed.direction === 'CREDIT') {
        await onCreditMessage(fullText, userId, opts);
      }
    };

    const subReceived = Notifications.addNotificationReceivedListener(handleNotification);
    const subResponse = Notifications.addNotificationResponseReceivedListener(
      (response: NotificationsType.NotificationResponse) => {
        if (response?.notification) {
          void handleNotification(response.notification);
        }
      }
    );

    // Capture a recent bank notification tapped while app was closed or backgrounded (ignore stale taps > 10m old)
    Notifications.getLastNotificationResponseAsync?.()
      .then((resp: NotificationsType.NotificationResponse | null) => {
        const notif = resp?.notification;
        if (!notif) return;
        const rawDate = typeof notif.date === 'number' ? (notif.date < 1e12 ? notif.date * 1000 : notif.date) : 0;
        if (rawDate > 0 && Date.now() - rawDate > 10 * 60_000) return;
        void handleNotification(notif);
      })
      .catch((e: unknown) => {
        console.debug('[Notifications] getLastNotificationResponse error:', e);
      });

    return {
      remove: () => {
        try {
          subReceived?.remove?.();
        } catch (e) {
          console.debug('[Notifications] subReceived removal error:', e);
        }
        try {
          subResponse?.remove?.();
        } catch (e) {
          console.debug('[Notifications] subResponse removal error:', e);
        }
      },
    };
  } catch (e) {
    console.warn('[Notifications] Failed to register incoming notification listener:', e);
    return null;
  }
}
