/**
 * @file notificationSmartScheduler.ts
 * @description Serialized on-device smart reminder scheduler (morning, weekly review, month-start,
 * month-end, and due-date reminders) extracted from {@link ./notificationSmartAlerts} (SRP).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import {
  planDueReminders,
  planMonthEndReminders,
  ReminderSources,
  REMINDER_ID_PREFIX,
} from '../../../utils/reminders/reminderPlan';
import { pickMorningCopy, pickWeeklyReviewCopy } from '../../../utils/reminders/naturalReminders';
import { getActiveNotificationAccentColor } from '../notificationThemeColor';

const SMART_REMINDERS_KEY = 'expense_tracker_smart_reminders_enabled';

export interface SmartReminderSchedulerDeps {
  isExpoGo: boolean;
  Notifications: typeof NotificationsType | null;
  remindersChannelId: string;
  requestNotificationPermissions: () => Promise<boolean>;
  resolveNotificationSound: () => Promise<string | boolean | undefined>;
}

/** Creates the serialized on-device smart reminder scheduler. */
export function createSmartReminderScheduler(deps: SmartReminderSchedulerDeps) {
  const {
    isExpoGo,
    Notifications,
    remindersChannelId: REMINDERS_CHANNEL_ID,
    requestNotificationPermissions,
    resolveNotificationSound,
  } = deps;

  /** Serializes scheduling runs so launch-time and data-refresh runs never cancel each other's work. */
  let smartQueue: Promise<unknown> = Promise.resolve();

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
        trigger: { type: types.WEEKLY, weekday: 1, hour: 19, minute: 22 },
      },
      {
        id: `${REMINDER_ID_PREFIX}month_start`,
        title: 'New month, clean slate',
        body: 'Tune your budgets for the month ahead and log income as it lands.',
        trigger: { type: types.MONTHLY, day: 1, hour: 9, minute: 41 },
      },
    ];
  }

  async function scheduleSmart(
    id: string,
    title: string,
    body: string,
    screen: string,
    trigger: Record<string, unknown>
  ) {
    if (!Notifications) return;
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: {
        title,
        body,
        sound: await resolveNotificationSound(),
        color: getActiveNotificationAccentColor(),
        data: { appInternal: true, screen },
      },
      trigger: (Platform.OS === 'android'
        ? { ...trigger, channelId: REMINDERS_CHANNEL_ID }
        : trigger) as NotificationsType.NotificationTriggerInput,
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
        .map((n: NotificationsType.NotificationRequest) =>
          Notifications!.cancelScheduledNotificationAsync(n.identifier).catch(() => {})
        )
    );
  }

  async function getSmartRemindersEnabled(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(SMART_REMINDERS_KEY);
      return value === null ? true : value === 'true';
    } catch {
      return true;
    }
  }

  async function runSmartSchedule(sources?: ReminderSources): Promise<boolean> {
    if (isExpoGo || !Notifications) return false;
    if (!(await getSmartRemindersEnabled())) return false;
    if (!(await requestNotificationPermissions())) return false;

    const fixed = fixedSmartReminders();
    const dated = sources ? planDueReminders(sources) : null;
    const monthEnds = planMonthEndReminders();

    await Notifications.cancelScheduledNotificationAsync(`${REMINDER_ID_PREFIX}month_end`).catch(() => {});

    if (dated) {
      await cancelSmartMatching(
        new Set([
          ...fixed.map((f) => f.id),
          ...monthEnds.map((r) => r.id),
          ...dated.map((r) => r.id),
        ]),
        true
      );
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

  function scheduleSmartReminders(sources?: ReminderSources): Promise<boolean> {
    const run = smartQueue.then(() => runSmartSchedule(sources));
    smartQueue = run.catch(() => false);
    return run.catch((error) => {
      console.warn('[Notifications] Failed to schedule reminders:', error);
      return false;
    });
  }

  async function enableSmartReminders(sources?: ReminderSources): Promise<boolean> {
    await AsyncStorage.setItem(SMART_REMINDERS_KEY, 'true');
    const scheduled = await scheduleSmartReminders(sources);
    if (!scheduled) await AsyncStorage.setItem(SMART_REMINDERS_KEY, 'false').catch(() => {});
    return scheduled;
  }

  async function disableSmartReminders(): Promise<void> {
    await AsyncStorage.setItem(SMART_REMINDERS_KEY, 'false');
    if (isExpoGo || !Notifications) return;
    const run = smartQueue.then(() => cancelSmartMatching(new Set()));
    smartQueue = run.catch(() => undefined);
    await run.catch((error) => console.warn('[Notifications] Failed to cancel reminders:', error));
  }

  return {
    scheduleSmartReminders,
    getSmartRemindersEnabled,
    enableSmartReminders,
    disableSmartReminders,
  };
}
