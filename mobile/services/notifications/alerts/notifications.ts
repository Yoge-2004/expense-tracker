/**
 * @file notifications.ts
 * @description Local notification scheduling facade for ExpenseTracker.
 * Delegates channel/permission/daily-plan orchestration to `notificationDailyPlan`,
 * smart financial alerts to `notificationSmartAlerts`, bank debit capture to
 * `notificationDebitPipeline`, and server push/loan reminders to `notificationPushAndLoans`.
 */

import Constants, { ExecutionEnvironment } from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type * as NotificationsType from 'expo-notifications';
import { createSmartAlertsController } from './notificationSmartAlerts';
import type { ReminderMoodContext } from '../../../utils/reminders/naturalReminders';
import nativeCapture from '../../../modules/notification-capture';
import { createDebitPipelineController } from '../debit/notificationDebitPipeline';
import { LoanAdjustment } from '../../loans';
import {
  NotificationRuntimeDeps, SERVER_PUSH_KEY, ensurePushPermissionsAndRegisterWithDeps,
  registerAppUpdateTapListenerWithDeps, registerPushTokenWithDeps,
  scheduleLoanRemindersWithDeps, unregisterPushTokenRemote,
} from './notificationPushAndLoans';
import {
  ALERTS_CHANNEL_ID, CUSTOM_NOTIFICATION_SOUND, DEBIT_CHANNEL_ID, REMINDERS_CHANNEL_ID,
  cancelDailyExpenseRemindersWithDeps, ensureNotificationChannelsWithDeps, formatNotificationAmount,
  getDailyRemindersEnabled, requestNotificationPermissionsWithDeps, scheduleDailyExpenseRemindersWithDeps,
} from './notificationDailyPlan';

export type { RecordedTransaction } from './notificationSmartAlerts';
export type { IncomingMessageOptions, CaptureFailureKind } from '../debit/notificationDebitPipeline';
export { parseFinancialMessage } from '../../receipts/debitParser';
export type { ParsedTransaction } from '../../receipts/debitParser';
export {
  ALERTS_CHANNEL_ID, CUSTOM_NOTIFICATION_SOUND, DEBIT_CHANNEL_ID, REMINDERS_CHANNEL_ID,
  formatNotificationAmount, getDailyRemindersEnabled,
};

const INSTANT_DEBIT_STORAGE_KEY = 'expense_tracker_instant_debit_alerts_enabled';
const NOTIFICATION_SOUND_KEY = 'expense_tracker_notification_sound_enabled';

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
    nativeCapture?.setCapturePreferences?.(await getInstantDebitAlertsEnabled(), enabled);
  } catch {
    // non-fatal outside native build
  }
}

async function resolveNotificationSound(): Promise<string | boolean | undefined> {
  return (await getNotificationSoundEnabled()) ? CUSTOM_NOTIFICATION_SOUND : false;
}

const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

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

/** Ensures all Android notification channels are registered. */
export const ensureNotificationChannels = (): Promise<void> =>
  ensureNotificationChannelsWithDeps(isExpoGo, Notifications);

/** Requests local notification permissions. */
export const requestNotificationPermissions = (): Promise<boolean> =>
  requestNotificationPermissionsWithDeps(isExpoGo, Notifications);

/** Schedules a rolling 7-day plan of organic check-in reminders. */
export const scheduleDailyExpenseReminders = (context?: ReminderMoodContext): Promise<boolean> =>
  scheduleDailyExpenseRemindersWithDeps({ isExpoGo, Notifications, resolveNotificationSound }, context);

/** Cancels scheduled daily check-in reminders. */
export const cancelDailyExpenseReminders = (): Promise<void> =>
  cancelDailyExpenseRemindersWithDeps(isExpoGo, Notifications);

/** Checks if automatic real-time debit detection and alerts are enabled. */
export async function getInstantDebitAlertsEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(INSTANT_DEBIT_STORAGE_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

/** Enables or disables automatic real-time debit detection and alerts. */
export async function setInstantDebitAlertsEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(INSTANT_DEBIT_STORAGE_KEY, String(enabled));
  try {
    nativeCapture?.setCapturePreferences?.(enabled, await getNotificationSoundEnabled());
  } catch {
    // non-fatal outside native build
  }
}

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
export const registerPushToken = (userId: string): Promise<boolean> =>
  registerPushTokenWithDeps(userId, buildNotificationRuntimeDeps());

/** Prompts once per install for notification permissions before registering the push token. */
export const ensurePushPermissionsAndRegister = (userId: string): Promise<boolean> =>
  ensurePushPermissionsAndRegisterWithDeps(userId, buildNotificationRuntimeDeps());

/** Subscribes to tap responses on server "update available" push notifications. */
export const registerAppUpdateTapListener = (onTap: () => void): (() => void) | null =>
  registerAppUpdateTapListenerWithDeps(onTap, { isExpoGo, Notifications });

/** Stops server push to this phone (call while still signed in, e.g. on logout). */
export const unregisterPushToken = (userId: string): Promise<void> =>
  unregisterPushTokenRemote(userId);

/** Schedules customized collection/repayment reminders for unsettled peer loans & friend adjustments. */
export const scheduleLoanReminders = (loans: LoanAdjustment[], currSymbol: string = '₹'): Promise<void> =>
  scheduleLoanRemindersWithDeps(loans, currSymbol, buildNotificationRuntimeDeps());
