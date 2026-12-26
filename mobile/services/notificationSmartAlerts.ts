/**
 * @file notificationSmartAlerts.ts
 * @description Milestone alerts, smart due/month-end reminder scheduler, and recorded-transaction
 * confirmation notifications extracted from {@link ./notifications} for SRP and DIP.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { planDueReminders, planMonthEndReminders, ReminderSources, REMINDER_ID_PREFIX } from '../utils/reminderPlan';
import { pickMorningCopy, pickWeeklyReviewCopy } from '../utils/naturalReminders';

const SMART_REMINDERS_KEY = 'expense_tracker_smart_reminders_enabled';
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
    remindersChannelId: REMINDERS_CHANNEL_ID,
    debitChannelId: DEBIT_CHANNEL_ID,
    customNotificationSound: CUSTOM_NOTIFICATION_SOUND,
    serverPushActive,
    requestNotificationPermissions,
    resolveNotificationSound,
    formatNotificationAmount,
  } = deps;

  /**
   * Triggers a push notification when Salary or a major income stream is received.
   */
  async function notifySalaryCredit(amount: number, currency: string = '₹', source: string = 'Salary'): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `${source} Credited: ${formatNotificationAmount(amount, currency)}`,
          body: 'Your earnings have landed. Allocate to savings goals, SIPs, and fixed commitments before spending begins!',
          sound: await resolveNotificationSound(),
          color: '#D4AF37',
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

  /**
   * Triggers a push notification when a category budget crosses 80% or 100%.
   */
  async function notifyBudgetThresholdAlert(categoryName: string, percentSpent: number, remainingAmt: number, currency: string = '₹'): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (await serverPushActive()) return false;
    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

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
          color: '#D4AF37',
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

  /**
   * Triggers a reminder 2 days before a recurring subscription renews.
   */
  async function notifySubscriptionDue(subscriptionName: string, amount: number, dueDate: string, currency: string = '₹'): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (await serverPushActive()) return false;
    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Upcoming Renewal: ${subscriptionName}`,
          body: `${subscriptionName} (${formatNotificationAmount(amount, currency, 2)}) is scheduled to renew on ${dueDate}. Review or ensure adequate balance.`,
          sound: await resolveNotificationSound(),
          color: '#D4AF37',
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

  /**
   * Triggers a milestone celebration notification when a savings goal milestone is hit.
   */
  async function notifySavingsGoalMilestone(goalName: string, progressPercent: number, savedAmount: number, targetAmount: number, currency: string = '₹'): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (await serverPushActive()) return false;
    try {
      const hasPermission = await requestNotificationPermissions();
      if (!hasPermission) return false;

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
          color: '#D4AF37',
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

  // ---------------------------------------------------------------------------------------------------
  // More on-device reminders, scheduled the same way as the 1:30 PM and 8:30 PM ones (no server needed)
  // ---------------------------------------------------------------------------------------------------


  /** Serialises scheduling runs so a launch-time run and a data-refresh run never cancel each other's work. */
  let smartQueue: Promise<unknown> = Promise.resolve();

  /** Repeating reminders at natural, non-clockwork times with varied copy. */
  function fixedSmartReminders() {
    if (!Notifications) return [];
    const types = Notifications.SchedulableTriggerInputTypes;
    const now = new Date();
    const morning = pickMorningCopy(now);
    const weekly = pickWeeklyReviewCopy(now);
    return [
      {
        id: `${REMINDER_ID_PREFIX}morning`,
        title: morning.title,
        body: morning.body,
        trigger: { type: types.DAILY, hour: 9, minute: 17 },
      },
      {
        id: `${REMINDER_ID_PREFIX}weekly_review`,
        title: weekly.title,
        body: weekly.body,
        trigger: { type: types.WEEKLY, weekday: 1, hour: 19, minute: 22 }, // Sunday evening
      },
      {
        id: `${REMINDER_ID_PREFIX}month_start`,
        title: 'New month, clean slate',
        body: 'Tune your budgets for the month ahead and log income as it lands.',
        trigger: { type: types.MONTHLY, day: 1, hour: 9, minute: 41 },
      },
    ];
  }

  async function scheduleSmart(id: string, title: string, body: string, screen: string, trigger: Record<string, unknown>) {
    if (!Notifications) return;
    await Notifications.scheduleNotificationAsync({
      identifier: id, // a stable id: scheduling again replaces the reminder instead of duplicating it
      content: { title, body, sound: await resolveNotificationSound(), color: '#D4AF37', data: { appInternal: true, screen } },
      trigger: (Platform.OS === 'android' ? { ...trigger, channelId: REMINDERS_CHANNEL_ID } : trigger) as NotificationsType.NotificationTriggerInput,
    });
  }

  async function cancelSmartMatching(keep: Set<string>, preserveLoans = false): Promise<void> {
    if (!Notifications) return;
    const loanPrefix = `${REMINDER_ID_PREFIX}loan_`;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      scheduled
        .filter((n: NotificationsType.NotificationRequest) => {
          if (typeof n.identifier !== 'string' || !n.identifier.startsWith(REMINDER_ID_PREFIX)) return false;
          if (preserveLoans && n.identifier.startsWith(loanPrefix)) return false;
          return !keep.has(n.identifier);
        })
        .map((n: NotificationsType.NotificationRequest) => Notifications!.cancelScheduledNotificationAsync(n.identifier).catch(() => { }))
    );
  }

  async function runSmartSchedule(sources?: ReminderSources): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (!(await getSmartRemindersEnabled())) return false;
    if (!(await requestNotificationPermissions())) return false;

    const fixed = fixedSmartReminders();
    const dated = sources ? planDueReminders(sources) : null;
    const monthEnds = planMonthEndReminders();

    await Notifications.cancelScheduledNotificationAsync(`${REMINDER_ID_PREFIX}month_end`).catch(() => { });

    if (dated) {
      await cancelSmartMatching(new Set([
        ...fixed.map((f) => f.id),
        ...monthEnds.map((r) => r.id),
        ...dated.map((r) => r.id),
      ]), true);
    }
    for (const f of fixed) {
      await scheduleSmart(f.id, f.title, f.body, '/(tabs)', f.trigger);
    }
    for (const r of [...monthEnds, ...(dated ?? [])]) {
      await scheduleSmart(r.id, r.title, r.body, r.screen, {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: r.date,
      });
    }
    return true;
  }

  /**
   * Schedules the extra reminders: a morning plan, a Sunday-evening review, month start and month end at
   * fixed times, plus (when `sources` is given) bills, salary and savings top-ups on their due dates.
   * Safe to call as often as the data changes. Returns true when they are scheduled.
   */
  function scheduleSmartReminders(sources?: ReminderSources): Promise<boolean> {
    const run = smartQueue.then(() => runSmartSchedule(sources));
    smartQueue = run.catch(() => false);
    return run.catch((error) => {
      console.warn('[Notifications] Failed to schedule reminders:', error);
      return false;
    });
  }

  /** Whether the extra reminders are switched on (they are by default, like the daily ones). */
  async function getSmartRemindersEnabled(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(SMART_REMINDERS_KEY);
      return value === null ? true : value === 'true';
    } catch {
      return true;
    }
  }

  /** Switches the extra reminders on; returns false (and stays off) when permission is refused. */
  async function enableSmartReminders(sources?: ReminderSources): Promise<boolean> {
    await AsyncStorage.setItem(SMART_REMINDERS_KEY, 'true');
    const scheduled = await scheduleSmartReminders(sources);
    if (!scheduled) await AsyncStorage.setItem(SMART_REMINDERS_KEY, 'false').catch(() => { });
    return scheduled;
  }

  /** Switches the extra reminders off and removes every one that is scheduled. */
  async function disableSmartReminders(): Promise<void> {
    await AsyncStorage.setItem(SMART_REMINDERS_KEY, 'false');
    if (isExpoGo || !Notifications) return;
    const run = smartQueue.then(() => cancelSmartMatching(new Set()));
    smartQueue = run.catch(() => undefined);
    await run.catch((error) => console.warn('[Notifications] Failed to cancel reminders:', error));
  }

  // ---------------------------------------------------------------------------------------------------
  // Confirmation when you record a debit (expense) or a credit (income)
  // ---------------------------------------------------------------------------------------------------


  /** Whether a notification is shown each time you record an expense or income (on by default). */
  async function getTransactionAlertsEnabled(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(TRANSACTION_ALERTS_KEY);
      return value === null ? true : value === 'true';
    } catch {
      return true;
    }
  }

  /** Enables or disables instant local alerts for captured debit/credit transactions. */
  async function setTransactionAlertsEnabled(enabled: boolean): Promise<void> {
    await AsyncStorage.setItem(TRANSACTION_ALERTS_KEY, String(enabled));
  }


  /**
   * Shows a notification right after you record a debit (expense) or a credit (income), so every entry is
   * confirmed with its amount. Only for new entries; edits do not notify. Returns true when it was shown.
   */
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
        }).catch(() => { });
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
          color: '#D4AF37',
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
    scheduleSmartReminders,
    getSmartRemindersEnabled,
    enableSmartReminders,
    disableSmartReminders,
    getTransactionAlertsEnabled,
    setTransactionAlertsEnabled,
    notifyTransactionRecorded,
  };
}
