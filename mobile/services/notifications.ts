/**
 * @file notifications.ts
 * @description Local notification scheduling service for ExpenseTracker.
 * Schedules a rolling 7-day plan of organic, non-clockwork daily check-in reminders
 * whose timing and conversational copy adapt to weekday vs weekend and user momentum.
 *
 * Includes intelligent real-time bank SMS and push notification debit detection,
 * automatic ledger categorization, instant push confirmation, and loop/deduplication guards.
 */

import Constants, { ExecutionEnvironment } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { REMINDER_ID_PREFIX } from '../utils/reminderPlan';
import { createSmartAlertsController } from './notificationSmartAlerts';
export type { RecordedTransaction } from './notificationSmartAlerts';
import {
  NATURAL_DAILY_PREFIX,
  ReminderMoodContext,
  buildNaturalDailyPlan,
  pickMorningCopy,
  pickWeeklyReviewCopy,
} from '../utils/naturalReminders';
import { getCurrencySymbol } from './currency';
import { apiRequest, getSession, invalidateApiCache } from './api';
import nativeCapture from '../modules/notification-capture';
import { createDebitPipelineController } from './notificationDebitPipeline';
export type { IncomingMessageOptions, CaptureFailureKind } from './notificationDebitPipeline';
import { LoanAdjustment } from './loans';
import {
  NotificationRuntimeDeps,
  SERVER_PUSH_KEY,
  ensurePushPermissionsAndRegisterWithDeps,
  registerAppUpdateTapListenerWithDeps,
  registerPushTokenWithDeps,
  scheduleLoanRemindersWithDeps,
  unregisterPushTokenRemote,
} from './notificationPushAndLoans';

const REMINDERS_STORAGE_KEY = 'expense_tracker_daily_reminders_enabled';
const MIDDAY_NOTIFICATION_ID = 'daily_midday_expense_reminder';
const EVENING_NOTIFICATION_ID = 'daily_evening_expense_reminder';

const INSTANT_DEBIT_STORAGE_KEY = 'expense_tracker_instant_debit_alerts_enabled';
const NOTIFICATION_SOUND_KEY = 'expense_tracker_notification_sound_enabled';
export const CUSTOM_NOTIFICATION_SOUND = 'custom_chime.wav';
export const DEBIT_CHANNEL_ID = 'debit-alerts';
export const ALERTS_CHANNEL_ID = 'financial-alerts';
export const REMINDERS_CHANNEL_ID = 'expense-reminders';

export interface NotificationCategory {
  id: number;
  name: string;
  [key: string]: unknown;
}

/** Returns whether notification sound playback is enabled in user preferences. */
export async function getNotificationSoundEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(NOTIFICATION_SOUND_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

/** Persists the user's notification sound preference. */
export async function setNotificationSoundEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(NOTIFICATION_SOUND_KEY, String(enabled));
  try {
    const instantEnabled = await getInstantDebitAlertsEnabled();
    nativeCapture?.setCapturePreferences?.(instantEnabled, enabled);
  } catch {
    // non-fatal outside native build
  }
}

async function resolveNotificationSound(): Promise<string | boolean | undefined> {
  const enabled = await getNotificationSoundEnabled();
  return enabled ? CUSTOM_NOTIFICATION_SOUND : false;
}

/**
 * Formats a monetary amount for notifications without awkward whitespace after currency symbols.
 */
export function formatNotificationAmount(
  amount: number | string | null | undefined,
  currency: string = "₹",
  fixedDecimals?: number
): string {
  const num = typeof amount === "number" ? amount : Number.parseFloat(String(amount || 0));
  const safeNum = Number.isNaN(num) ? 0 : num;
  const rawCurr = (currency || "₹").trim();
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

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/**
 * True once this phone is registered for server push. The server then sends the budget, bill and goal
 * alerts itself (even when the app is closed), so the on-device versions below stand down instead of
 * showing the same alert twice.
 */
async function serverPushActive(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(SERVER_PUSH_KEY)) === '1';
  } catch {
    return false;
  }
}

// Conditionally load expo-notifications only outside Expo Go to prevent top-level console error
let Notifications: typeof NotificationsType | null = null;
if (!isExpoGo) {
  try {
    Notifications = require('expo-notifications') as typeof NotificationsType;
    Notifications.setNotificationHandler({
      handleNotification: async () => {
        let playSound = true;
        try {
          const val = await AsyncStorage.getItem(NOTIFICATION_SOUND_KEY);
          playSound = val === null ? true : val === 'true';
        } catch (e) {
          console.debug('[Notifications] Sound pref lookup error:', e);
        }
        return {
          shouldShowAlert: true,
          shouldPlaySound: playSound,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        };
      },
    });
  } catch {
    console.log('[Notifications] Module not available in this runtime.');
  }
}

/**
 * Ensures all Android notification channels are registered with system sound, vibration, and gold lightColor.
 */
export async function ensureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android' || isExpoGo || !Notifications) return;
  try {
    await Promise.all([
      Notifications.setNotificationChannelAsync("expense-reminders", {
        name: "Daily check-ins",
        description: "Gentle midday and evening nudges to keep spending up to date.",
        importance: Notifications.AndroidImportance.HIGH,
        sound: CUSTOM_NOTIFICATION_SOUND,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#8C4E79",
        enableVibrate: true,
        showBadge: true,
      }).catch(() => { }),
      Notifications.setNotificationChannelAsync(DEBIT_CHANNEL_ID, {
        name: "Bank & UPI alerts",
        description: "Quiet confirmations when a payment or deposit is logged for you.",
        importance: Notifications.AndroidImportance.MAX,
        sound: CUSTOM_NOTIFICATION_SOUND,
        vibrationPattern: [0, 200, 100, 200],
        lightColor: "#8C4E79",
        enableVibrate: true,
        showBadge: true,
      }).catch(() => { }),
      Notifications.setNotificationChannelAsync(ALERTS_CHANNEL_ID, {
        name: "Budgets, bills & goals",
        description: "Heads-ups for upcoming bills, budget pacing, and goal wins.",
        importance: Notifications.AndroidImportance.HIGH,
        sound: CUSTOM_NOTIFICATION_SOUND,
        lightColor: "#8C4E79",
        enableVibrate: true,
        showBadge: true,
      }).catch(() => { }),
    ]);
  } catch (e) {
    console.log("[Notifications] Channel initialization failed:", e);
  }
}

/**
 * Requests local notification permissions.
 */
export async function requestNotificationPermissions(): Promise<boolean> {
  if (isExpoGo || !Notifications) {
    return false;
  }
  try {
    const settings = await Notifications.getPermissionsAsync();
    let granted = settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

    if (!granted) {
      const request = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      granted = request.granted || request.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
    }

    if (Platform.OS === 'android') {
      await ensureNotificationChannels().catch(() => { });
    }

    return Boolean(granted);
  } catch (error) {
    console.warn('[Notifications] Failed to request permissions:', error);
    return false;
  }
}

/**
 * Schedules a rolling 7-day plan of organic, non-clockwork check-in reminders
 * whose timing and conversational copy adapt to weekday vs weekend and real user momentum.
 */
export async function scheduleDailyExpenseReminders(context?: ReminderMoodContext): Promise<boolean> {
  if (isExpoGo || !Notifications) {
    return false;
  }
  try {
    const hasPermission = await requestNotificationPermissions();
    if (!hasPermission) {
      return false;
    }

    await cancelDailyExpenseReminders();

    const plan = buildNaturalDailyPlan(new Date(), context);
    const sound = await resolveNotificationSound();

    for (const item of plan) {
      await Notifications.scheduleNotificationAsync({
        identifier: item.id,
        content: {
          title: item.title,
          body: item.body,
          sound,
          color: '#D4AF37',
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
    if (Notifications) {
      await cancelDailyExpenseReminders().catch(() => { });
    }
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false').catch(() => { });
    console.warn('[Notifications] Failed to schedule daily reminders:', error);
    return false;
  }
}

/**
 * Cancels scheduled daily check-in reminders (both legacy fixed IDs and organic natural IDs).
 */
export async function cancelDailyExpenseReminders(): Promise<void> {
  if (isExpoGo || !Notifications) {
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false');
    return;
  }
  try {
    await Notifications.cancelScheduledNotificationAsync(MIDDAY_NOTIFICATION_ID).catch(() => { });
    await Notifications.cancelScheduledNotificationAsync(EVENING_NOTIFICATION_ID).catch(() => { });
    if (typeof Notifications.getAllScheduledNotificationsAsync === 'function') {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
      await Promise.all(
        scheduled
          .filter((n: NotificationsType.NotificationRequest) => typeof n.identifier === 'string' && n.identifier.startsWith(NATURAL_DAILY_PREFIX))
          .map((n: NotificationsType.NotificationRequest) => Notifications!.cancelScheduledNotificationAsync(n.identifier).catch(() => { }))
      );
    }
    await AsyncStorage.setItem(REMINDERS_STORAGE_KEY, 'false');
  } catch (error) {
    console.warn('[Notifications] Failed to cancel scheduled reminders:', error);
  }
}

/**
 * Checks if daily reminders are currently enabled in storage.
 */
export async function getDailyRemindersEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(REMINDERS_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------
// Real-time Debit Alerts & Notification-based Expense Tracking
// ---------------------------------------------------------------------------------------------------

export { parseFinancialMessage } from './debitParser';
export type { ParsedTransaction } from './debitParser';

/**
 * Checks if automatic real-time debit detection and alerts are enabled.
 */
export async function getInstantDebitAlertsEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(INSTANT_DEBIT_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

/**
 * Enables or disables automatic real-time debit detection and alerts.
 */
export async function setInstantDebitAlertsEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(INSTANT_DEBIT_STORAGE_KEY, String(enabled));
  try {
    const soundEnabled = await getNotificationSoundEnabled();
    nativeCapture?.setCapturePreferences?.(enabled, soundEnabled);
  } catch {
    // non-fatal outside native build
  }
}

// In-memory deduplication cache: fingerprint -> recent { eventTs, seenAt } entries
// (pruning by seenAt ensures identical backlog items older than 5 min still dedupe within a batch)
/** Optional extras for recording a message: when it actually arrived (a captured notification can be recorded later). */
const smartAlerts = createSmartAlertsController({
  isExpoGo,
  Notifications,
  remindersChannelId: REMINDERS_CHANNEL_ID,
  debitChannelId: DEBIT_CHANNEL_ID,
  customNotificationSound: CUSTOM_NOTIFICATION_SOUND,
  serverPushActive,
  requestNotificationPermissions,
  resolveNotificationSound,
  formatNotificationAmount,
});

export const {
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
} = smartAlerts;

const debitPipeline = createDebitPipelineController({
  isExpoGo,
  Notifications,
  debitChannelId: DEBIT_CHANNEL_ID,
  remindersChannelId: REMINDERS_CHANNEL_ID,
  alertsChannelId: ALERTS_CHANNEL_ID,
  customNotificationSound: CUSTOM_NOTIFICATION_SOUND,
  notifySalaryCredit,
  getInstantDebitAlertsEnabled,
  requestNotificationPermissions,
  resolveNotificationSound,
  formatNotificationAmount,
});

export const {
  buildTransactionDescription,
  fetchNotificationCategories,
  localDateString,
  notifyInstantDebit,
  notifyCapturedBatchSummary,
  detectAndAddExpenseFromMessage,
  detectAndAddCreditFromMessage,
  processIncomingMessageForDebitNotification,
  processIncomingFinancialMessage,
  registerIncomingNotificationListener,
} = debitPipeline;

/** Builds the runtime dependency bag passed to extracted push/loan notification modules (DIP). */
function buildNotificationRuntimeDeps(): NotificationRuntimeDeps {
  return {
    isExpoGo,
    Notifications,
    remindersChannelId: REMINDERS_CHANNEL_ID,
    ensureNotificationChannels,
    requestNotificationPermissions,
    resolveNotificationSound,
    formatNotificationAmount,
  };
}

/** Registers this phone with the server for push notifications when permission is granted. */
export async function registerPushToken(userId: string): Promise<boolean> {
  return registerPushTokenWithDeps(userId, buildNotificationRuntimeDeps());
}

/** Prompts once per install for notification permissions before registering the push token. */
export async function ensurePushPermissionsAndRegister(userId: string): Promise<boolean> {
  return ensurePushPermissionsAndRegisterWithDeps(userId, buildNotificationRuntimeDeps());
}

/** Subscribes to tap responses on server "update available" push notifications. */
export function registerAppUpdateTapListener(onTap: () => void): (() => void) | null {
  return registerAppUpdateTapListenerWithDeps(onTap, { isExpoGo, Notifications });
}

/** Stops server push to this phone (call while still signed in, e.g. on logout). */
export async function unregisterPushToken(userId: string): Promise<void> {
  return unregisterPushTokenRemote(userId);
}

/** Schedules customized collection/repayment reminders for unsettled peer loans & friend adjustments. */
export async function scheduleLoanReminders(loans: LoanAdjustment[], currSymbol: string = '₹'): Promise<void> {
  return scheduleLoanRemindersWithDeps(loans, currSymbol, buildNotificationRuntimeDeps());
}
