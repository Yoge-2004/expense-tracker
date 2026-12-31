/**
 * @file notificationDailyPlan.ts
 * @description Android channel setup, permission requests, rolling 7-day organic daily
 * check-in reminder scheduling, and currency amount formatting for notifications (SRP).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { PermissionsAndroid, Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import {
  NATURAL_DAILY_PREFIX,
  ReminderMoodContext,
  buildNaturalDailyPlan,
} from '../../../utils/reminders/naturalReminders';
import { getCurrencySymbol } from '../../currency';
import { getActiveNotificationAccentColor } from '../notificationThemeColor';

export const REMINDERS_STORAGE_KEY = 'expense_tracker_daily_reminders_enabled';
const MIDDAY_NOTIFICATION_ID = 'daily_midday_expense_reminder';
const EVENING_NOTIFICATION_ID = 'daily_evening_expense_reminder';

export const CUSTOM_NOTIFICATION_SOUND = 'custom_chime.wav';
export const DEBIT_CHANNEL_ID = 'debit-alerts';
export const ALERTS_CHANNEL_ID = 'financial-alerts';
export const REMINDERS_CHANNEL_ID = 'expense-reminders';

export interface DailyPlanDeps {
  isExpoGo: boolean;
  Notifications: typeof NotificationsType | null;
  resolveNotificationSound: () => Promise<string | boolean | undefined>;
}

/** Formats a monetary amount for notifications without awkward whitespace after currency symbols. */
export function formatNotificationAmount(
  amount: number | string | null | undefined,
  currency: string = '₹',
  fixedDecimals?: number
): string {
  const num = typeof amount === 'number' ? amount : Number.parseFloat(String(amount || 0));
  const safeNum = Number.isNaN(num) ? 0 : num;
  const rawCurr = (currency || '₹').trim();
  const symbol = getCurrencySymbol(rawCurr);
  const isAlphaCode = /^[A-Z]{3}$/.test(symbol);
  const minDecimals = fixedDecimals !== undefined ? fixedDecimals : (safeNum % 1 !== 0 ? 2 : 0);
  const maxDecimals = fixedDecimals !== undefined ? fixedDecimals : 2;
  const locale = rawCurr.toUpperCase() === 'INR' || symbol === '₹' ? 'en-IN' : undefined;
  const formatted = safeNum.toLocaleString(locale, {
    minimumFractionDigits: minDecimals,
    maximumFractionDigits: maxDecimals,
  });
  return isAlphaCode ? `${symbol} ${formatted}` : `${symbol}${formatted}`;
}

/** Ensures all Android notification channels are registered with system sound, vibration, and lightColor. */
export async function ensureNotificationChannelsWithDeps(
  isExpoGo: boolean,
  Notifications: typeof NotificationsType | null
): Promise<void> {
  if (Platform.OS !== 'android' || isExpoGo || !Notifications) return;
  try {
    await Promise.all([
      Notifications.setNotificationChannelAsync('expense-reminders', {
        name: 'Daily check-ins',
        description: 'Gentle midday and evening nudges to keep spending up to date.',
        importance: Notifications.AndroidImportance.HIGH,
        sound: CUSTOM_NOTIFICATION_SOUND,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#8C4E79',
        enableVibrate: true,
        showBadge: true,
      }).catch(() => {}),
      Notifications.setNotificationChannelAsync(DEBIT_CHANNEL_ID, {
        name: 'Bank & UPI alerts',
        description: 'Quiet confirmations when a payment or deposit is logged for you.',
        importance: Notifications.AndroidImportance.MAX,
        sound: CUSTOM_NOTIFICATION_SOUND,
        vibrationPattern: [0, 200, 100, 200],
        lightColor: '#8C4E79',
        enableVibrate: true,
        showBadge: true,
      }).catch(() => {}),
      Notifications.setNotificationChannelAsync(ALERTS_CHANNEL_ID, {
        name: 'Budgets, bills & goals',
        description: 'Heads-ups for upcoming bills, budget pacing, and goal wins.',
        importance: Notifications.AndroidImportance.HIGH,
        sound: CUSTOM_NOTIFICATION_SOUND,
        lightColor: '#8C4E79',
        enableVibrate: true,
        showBadge: true,
      }).catch(() => {}),
    ]);
  } catch (e) {
    console.log('[Notifications] Channel initialization failed:', e);
  }
}

/** Requests local notification permissions and ensures Android channels exist. */
export async function requestNotificationPermissionsWithDeps(
  isExpoGo: boolean,
  Notifications: typeof NotificationsType | null
): Promise<boolean> {
  if (isExpoGo || !Notifications) return false;
  try {
    const settings = await Notifications.getPermissionsAsync();
    let granted = settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

    if (!granted && Platform.OS === 'android') {
      const sdk = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version) || 0;
      if (sdk >= 33 && PermissionsAndroid?.PERMISSIONS?.POST_NOTIFICATIONS) {
        granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => false);
      }
    }

    if (!granted) {
      const request = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowBadge: true, allowSound: true },
      });
      granted = request.granted || request.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
    }

    if (Platform.OS === 'android') {
      await ensureNotificationChannelsWithDeps(isExpoGo, Notifications).catch(() => {});
    }
    return Boolean(granted);
  } catch (error) {
    console.warn('[Notifications] Failed to request permissions:', error);
    return false;
  }
}

/** Cancels scheduled daily check-in reminders (both legacy fixed IDs and organic natural IDs). */
export async function cancelDailyExpenseRemindersWithDeps(
  isExpoGo: boolean,
  Notifications: typeof NotificationsType | null
): Promise<void> {
  if (isExpoGo || !Notifications) {
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false');
    return;
  }
  try {
    await Notifications.cancelScheduledNotificationAsync(MIDDAY_NOTIFICATION_ID).catch(() => {});
    await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIFICATION_ID).catch(() => {});
    if (typeof Notifications.getAllScheduledNotificationsAsync === 'function') {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
      await Promise.all(
        scheduled
          .filter(
            (n: NotificationsType.NotificationRequest) =>
              typeof n.identifier === 'string' && n.identifier.startsWith(NATURAL_DAILY_PREFIX)
          )
          .map((n: NotificationsType.NotificationRequest) =>
            Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {})
          )
      );
    }
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false');
  } catch (error) {
    console.warn('[Notifications] Failed to cancel scheduled reminders:', error);
  }
}

/** Schedules a rolling 7-day plan of organic, non-clockwork check-in reminders. */
export async function scheduleDailyExpenseRemindersWithDeps(
  deps: DailyPlanDeps,
  context?: ReminderMoodContext
): Promise<boolean> {
  const { isExpoGo, Notifications, resolveNotificationSound } = deps;
  if (isExpoGo || !Notifications) return false;
  try {
    const hasPermission = await requestNotificationPermissionsWithDeps(isExpoGo, Notifications);
    if (!hasPermission) return false;

    await cancelDailyExpenseRemindersWithDeps(isExpoGo, Notifications);

    const plan = buildNaturalDailyPlan(new Date(), context);
    const sound = await resolveNotificationSound();

    for (const item of plan) {
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          sound,
          color: getActiveNotificationAccentColor(),
          data: { appInternal: true, screen: item.screen },
          ...(Platform.OS === 'android' ? { channelId: REMINDERS_CHANNEL_ID } : {}),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: item.date,
        },
      });
    }

    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'true');
    return true;
  } catch (error) {
    await cancelDailyExpenseRemindersWithDeps(isExpoGo, Notifications).catch(() => {});
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false').catch(() => {});
    console.warn('[Notifications] Failed to schedule daily reminders:', error);
    return false;
  }
}

/** Checks if daily reminders are currently enabled in storage. */
export async function getDailyRemindersEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(REMINDERS_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}
