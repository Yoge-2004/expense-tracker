/**
 * @file notificationPushAndLoans.ts
 * @description Push-token lifecycle (register/unregister/update-tap listener) and
 * peer loan reminder scheduling extracted from {@link ./notifications} for SRP and DIP.
 */
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { REMINDER_ID_PREFIX } from '../../../utils/reminders/reminderPlan';
import { apiRequest } from '../../api';
import { APP_UPDATE_ROUTE, CURRENT_APP_VERSION } from '../../appUpdate';
import { LoanAdjustment } from '../../loans';
import { getActiveNotificationAccentColor } from '../notificationThemeColor';

const PUSH_TOKEN_KEY = 'expense_tracker_push_token';
const PUSH_PROMPTED_KEY = 'expense_tracker_push_permission_prompted';
export const SERVER_PUSH_KEY = 'expense_tracker_server_push_active';

/** Injected runtime dependencies from the core notification facade (DIP). */
export interface NotificationRuntimeDeps {
  isExpoGo: boolean;
  Notifications: typeof NotificationsType | null;
  remindersChannelId: string;
  ensureNotificationChannels: () => Promise<void>;
  requestNotificationPermissions: () => Promise<boolean>;
  resolveNotificationSound: () => Promise<string | boolean | undefined>;
  formatNotificationAmount: (amount: number, currSymbol?: string) => string;
}

/**
 * Registers this device with the backend push endpoint when permission is already granted.
 */
export async function registerPushTokenWithDeps(
  userId: string,
  deps: NotificationRuntimeDeps,
): Promise<boolean> {
  const { isExpoGo, Notifications, ensureNotificationChannels } = deps;
  if (isExpoGo || !Notifications) return false;
  try {
    const permission = await Notifications.getPermissionsAsync();
    if (permission.status !== 'granted') return false;

    if (Platform.OS === 'android') {
      try {
        await ensureNotificationChannels();
      } catch (channelErr) {
        console.warn('[Notifications] Channel setup error during push registration:', channelErr);
      }
    }

    const easConfig = (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? easConfig?.projectId;
    const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    if (!token || !token.trim()) return false;
    await apiRequest(`/notifications/user/${userId}/devices`, {
      method: 'POST',
      body: JSON.stringify({
        token,
        platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
        appVersion: CURRENT_APP_VERSION,
      }),
    });
    await AsyncStorage.multiSet([[PUSH_TOKEN_KEY, token], [SERVER_PUSH_KEY, '1']]);
    return true;
  } catch (e) {
    console.log('[Notifications] Push registration skipped:', e);
    return false;
  }
}

/**
 * Prompts once per install for notification permissions before registering the Expo push token.
 */
export async function ensurePushPermissionsAndRegisterWithDeps(
  userId: string,
  deps: NotificationRuntimeDeps,
): Promise<boolean> {
  const { isExpoGo, Notifications, requestNotificationPermissions } = deps;
  if (isExpoGo || !Notifications) return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    const alreadyGranted =
      current.granted || current.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

    if (!alreadyGranted && current.canAskAgain !== false) {
      const prompted = await AsyncStorage.getItem(PUSH_PROMPTED_KEY);
      if (prompted !== '1') {
        await AsyncStorage.setItem(PUSH_PROMPTED_KEY, '1').catch(() => {});
        await requestNotificationPermissions();
      }
    }
    return await registerPushTokenWithDeps(userId, deps);
  } catch (e) {
    console.log('[Notifications] ensurePushPermissionsAndRegister skipped:', e);
    return false;
  }
}

/**
 * Subscribes to tap responses on server "app update available" push notifications.
 */
export function registerAppUpdateTapListenerWithDeps(
  onTap: () => void,
  deps: Pick<NotificationRuntimeDeps, 'isExpoGo' | 'Notifications'>,
): (() => void) | null {
  const { isExpoGo, Notifications } = deps;
  if (isExpoGo || !Notifications) return null;
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response: NotificationsType.NotificationResponse) => {
        const data = response?.notification?.request?.content?.data as { route?: string } | undefined;
        if (data?.route === APP_UPDATE_ROUTE) {
          onTap();
        }
      },
    );
    return () => subscription.remove();
  } catch {
    return null;
  }
}

/**
 * Deregisters this device's push token from the backend and clears local push keys.
 */
export async function unregisterPushTokenRemote(userId: string): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
    if (token) {
      await apiRequest(`/notifications/user/${userId}/devices?token=${encodeURIComponent(token)}`, {
        method: 'DELETE',
      });
    }
  } catch (e) {
    console.log('[Notifications] Push unregistration skipped:', e);
  } finally {
    await AsyncStorage.multiRemove([PUSH_TOKEN_KEY, SERVER_PUSH_KEY]).catch(() => {});
  }
}

/** Parses an `HH:mm` reminder time string with a safe 10:00 AM fallback. */
function parseReminderTime(reminderTime?: string | null): { hour: number; minute: number } {
  let hour = 10;
  let minute = 0;
  if (reminderTime && reminderTime.includes(':')) {
    const [hStr, mStr] = reminderTime.split(':');
    const parsedHour = Number.parseInt(hStr, 10);
    const parsedMinute = Number.parseInt(mStr, 10);
    if (!Number.isNaN(parsedHour) && parsedHour >= 0 && parsedHour <= 23) hour = parsedHour;
    if (!Number.isNaN(parsedMinute) && parsedMinute >= 0 && parsedMinute <= 59) minute = parsedMinute;
  }
  return { hour, minute };
}

/**
 * Schedules collection/repayment reminders for unsettled peer loans & friend adjustments.
 */
export async function scheduleLoanRemindersWithDeps(
  loans: LoanAdjustment[],
  currSymbol: string,
  deps: NotificationRuntimeDeps,
): Promise<void> {
  const {
    isExpoGo,
    Notifications,
    remindersChannelId,
    requestNotificationPermissions,
    resolveNotificationSound,
    formatNotificationAmount,
  } = deps;
  if (isExpoGo || !Notifications) return;
  try {
    const hasPermission = await requestNotificationPermissions();
    if (!hasPermission) return;

    for (const loan of loans) {
      const id = `${REMINDER_ID_PREFIX}loan_${loan.id}`;
      if (loan.isSettled || !loan.reminderEnabled) {
        await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
        continue;
      }

      const isLent = loan.type === 'LENT';
      const title = isLent ? `Collect from ${loan.counterparty}` : `Pay back ${loan.counterparty}`;
      const formattedAmt = formatNotificationAmount(loan.amount, currSymbol);
      const body = isLent
        ? `Reminder to collect ${formattedAmt} from ${loan.counterparty}${loan.notes ? ` (${loan.notes})` : ''}.`
        : `Reminder to repay ${formattedAmt} to ${loan.counterparty}${loan.notes ? ` (${loan.notes})` : ''}.`;

      const { hour, minute } = parseReminderTime(loan.reminderTime);
      const freq = (loan.reminderFrequency || 'ONCE').toUpperCase();
      const content: NotificationsType.NotificationContentInput = {
        title,
        body,
        sound: await resolveNotificationSound(),
        color: getActiveNotificationAccentColor(),
        data: { appInternal: true, screen: '/(tabs)' },
        ...(Platform.OS === 'android' ? { channelId: remindersChannelId } : {}),
      };

      let trigger: NotificationsType.NotificationTriggerInput | null = null;
      if (freq === 'DAILY') {
        trigger = { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour, minute };
      } else if (freq === 'WEEKLY') {
        trigger = { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: 2, hour, minute };
      } else if (freq === 'MONTHLY') {
        trigger = { type: Notifications.SchedulableTriggerInputTypes.MONTHLY, day: 1, hour, minute };
      } else {
        const rawTargetDate = loan.reminderDate || loan.dueDate || loan.adjustmentDate;
        const targetDateStr = rawTargetDate ? rawTargetDate.slice(0, 10) : '';
        if (/^\d{4}-\d{2}-\d{2}$/.test(targetDateStr)) {
          const targetDate = new Date(
            `${targetDateStr}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
          );
          if (!Number.isNaN(targetDate.getTime()) && targetDate.getTime() > Date.now()) {
            trigger = { type: Notifications.SchedulableTriggerInputTypes.DATE, date: targetDate };
          }
        }
      }

      if (trigger) {
        await Notifications.scheduleNotificationAsync({ identifier: id, content, trigger }).catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[Notifications] Failed to schedule loan reminders:', err);
  }
}
