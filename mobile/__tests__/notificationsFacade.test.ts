/**
 * @file notificationsFacade.test.ts
 * @description Unit tests for the notifications.ts facade covering sound and instant-debit
 * preferences, native capture preference sync, notification handler callback, internal
 * sound/push helpers, channel/permission/daily-plan delegates, push registration, and loans.
 */

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn() },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { executionEnvironment: 'bare' },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelAllScheduledNotificationsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: { setCapturePreferences: jest.fn() },
}));
jest.mock('../services/notifications/alerts/notificationDailyPlan', () => ({
  ALERTS_CHANNEL_ID: 'alerts',
  CUSTOM_NOTIFICATION_SOUND: 'chime.wav',
  DEBIT_CHANNEL_ID: 'debit',
  REMINDERS_CHANNEL_ID: 'reminders',
  cancelDailyExpenseRemindersWithDeps: jest.fn().mockResolvedValue(undefined),
  ensureNotificationChannelsWithDeps: jest.fn().mockResolvedValue(undefined),
  formatNotificationAmount: jest.fn((v: number) => `₹${v}`),
  getDailyRemindersEnabled: jest.fn().mockResolvedValue(true),
  requestNotificationPermissionsWithDeps: jest.fn().mockResolvedValue(true),
  scheduleDailyExpenseRemindersWithDeps: jest.fn().mockResolvedValue(true),
}));
jest.mock('../services/notifications/alerts/notificationPushAndLoans', () => ({
  SERVER_PUSH_KEY: 'server_push',
  ensurePushPermissionsAndRegisterWithDeps: jest.fn().mockResolvedValue(true),
  registerAppUpdateTapListenerWithDeps: jest.fn(() => jest.fn()),
  registerPushTokenWithDeps: jest.fn().mockResolvedValue(true),
  scheduleLoanRemindersWithDeps: jest.fn().mockResolvedValue(undefined),
  unregisterPushTokenRemote: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/notifications/alerts/notificationSmartAlerts', () => ({
  createSmartAlertsController: jest.fn(() => ({
    notifySalaryCredit: jest.fn(),
    notifyBudgetThresholdAlert: jest.fn(),
    notifySubscriptionDue: jest.fn(),
    notifySavingsGoalMilestone: jest.fn(),
    scheduleSmartReminders: jest.fn(),
    getSmartRemindersEnabled: jest.fn(),
    enableSmartReminders: jest.fn(),
    disableSmartReminders: jest.fn(),
    getTransactionAlertsEnabled: jest.fn(),
    setTransactionAlertsEnabled: jest.fn(),
    notifyTransactionRecorded: jest.fn(),
  })),
}));
jest.mock('../services/notifications/debit/notificationDebitPipeline', () => ({
  createDebitPipelineController: jest.fn(() => ({
    buildTransactionDescription: jest.fn(),
    fetchNotificationCategories: jest.fn(),
    localDateString: jest.fn(),
    notifyInstantDebit: jest.fn(),
    notifyCapturedBatchSummary: jest.fn(),
    detectAndAddExpenseFromMessage: jest.fn(),
    detectAndAddCreditFromMessage: jest.fn(),
    processIncomingMessageForDebitNotification: jest.fn(),
    processIncomingFinancialMessage: jest.fn(),
    registerIncomingNotificationListener: jest.fn(),
  })),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import nativeCapture from '../modules/notification-capture';
import * as dailyPlan from '../services/notifications/alerts/notificationDailyPlan';
import * as pushLoans from '../services/notifications/alerts/notificationPushAndLoans';
import { createSmartAlertsController } from '../services/notifications/alerts/notificationSmartAlerts';
import {
  cancelDailyExpenseReminders,
  ensureNotificationChannels,
  ensurePushPermissionsAndRegister,
  getInstantDebitAlertsEnabled,
  getNotificationSoundEnabled,
  registerAppUpdateTapListener,
  registerPushToken,
  requestNotificationPermissions,
  scheduleDailyExpenseReminders,
  scheduleLoanReminders,
  setInstantDebitAlertsEnabled,
  setNotificationSoundEnabled,
  unregisterPushToken,
} from '../services/notifications/alerts/notifications';

const mockAsync = AsyncStorage as unknown as { getItem: jest.Mock; setItem: jest.Mock };
const mockNative = nativeCapture as unknown as { setCapturePreferences: jest.Mock };
const capturedHandler = (Notifications.setNotificationHandler as jest.Mock).mock.calls[0]?.[0]
  ?.handleNotification as () => Promise<Record<string, unknown>>;
const capturedSmartDeps = (createSmartAlertsController as jest.Mock).mock.calls[0]?.[0] as {
  serverPushActive: () => Promise<boolean>;
  resolveNotificationSound: () => Promise<string | boolean | undefined>;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAsync.getItem.mockResolvedValue(null);
  mockAsync.setItem.mockResolvedValue(undefined);
});

describe('notifications facade preferences & handler', () => {
  it('reads/writes sound preference, syncs native prefs, and handles native sync errors', async () => {
    expect(await getNotificationSoundEnabled()).toBe(true);
    mockAsync.getItem.mockResolvedValueOnce('false');
    expect(await getNotificationSoundEnabled()).toBe(false);
    mockAsync.getItem.mockRejectedValueOnce(new Error('storage err'));
    expect(await getNotificationSoundEnabled()).toBe(true);

    await setNotificationSoundEnabled(false);
    expect(mockAsync.setItem).toHaveBeenCalledWith('expense_tracker_notification_sound_enabled', 'false');
    expect(mockNative.setCapturePreferences).toHaveBeenCalledWith(true, false);

    mockNative.setCapturePreferences.mockImplementationOnce(() => {
      throw new Error('no bridge');
    });
    await expect(setNotificationSoundEnabled(true)).resolves.toBeUndefined();
  });

  it('reads/writes instant debit alert preference and swallows native sync errors', async () => {
    expect(await getInstantDebitAlertsEnabled()).toBe(true);
    mockAsync.getItem.mockResolvedValueOnce('false');
    expect(await getInstantDebitAlertsEnabled()).toBe(false);
    mockAsync.getItem.mockRejectedValueOnce(new Error('storage err'));
    expect(await getInstantDebitAlertsEnabled()).toBe(true);

    mockNative.setCapturePreferences.mockImplementationOnce(() => {
      throw new Error('no bridge');
    });
    await expect(setInstantDebitAlertsEnabled(false)).resolves.toBeUndefined();
    expect(mockAsync.setItem).toHaveBeenCalledWith('expense_tracker_instant_debit_alerts_enabled', 'false');
  });

  it('evaluates notification handler sound preference and smart-alert helper callbacks', async () => {
    const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});
    expect(await capturedHandler()).toMatchObject({ shouldPlaySound: true, shouldShowAlert: true });
    mockAsync.getItem.mockResolvedValueOnce('false');
    expect(await capturedHandler()).toMatchObject({ shouldPlaySound: false });
    mockAsync.getItem.mockRejectedValueOnce(new Error('read err'));
    expect(await capturedHandler()).toMatchObject({ shouldPlaySound: true });
    expect(debugSpy).toHaveBeenCalled();
    debugSpy.mockRestore();

    expect(await capturedSmartDeps.resolveNotificationSound()).toBe('chime.wav');
    mockAsync.getItem.mockResolvedValueOnce('false');
    expect(await capturedSmartDeps.resolveNotificationSound()).toBe(false);

    mockAsync.getItem.mockResolvedValueOnce('1');
    expect(await capturedSmartDeps.serverPushActive()).toBe(true);
    mockAsync.getItem.mockResolvedValueOnce('0');
    expect(await capturedSmartDeps.serverPushActive()).toBe(false);
    mockAsync.getItem.mockRejectedValueOnce(new Error('push err'));
    expect(await capturedSmartDeps.serverPushActive()).toBe(false);
  });
});

describe('notifications facade delegates', () => {
  it('delegates channel, permission, daily plan, push, tap listener, and loan reminder helpers', async () => {
    await ensureNotificationChannels();
    expect(dailyPlan.ensureNotificationChannelsWithDeps).toHaveBeenCalledTimes(1);

    expect(await requestNotificationPermissions()).toBe(true);
    expect(await scheduleDailyExpenseReminders()).toBe(true);
    await cancelDailyExpenseReminders();
    expect(dailyPlan.cancelDailyExpenseRemindersWithDeps).toHaveBeenCalledTimes(1);

    expect(await registerPushToken('u1')).toBe(true);
    expect(pushLoans.registerPushTokenWithDeps).toHaveBeenCalledWith('u1', expect.any(Object));
    expect(await ensurePushPermissionsAndRegister('u1')).toBe(true);

    const onTap = jest.fn();
    expect(typeof registerAppUpdateTapListener(onTap)).toBe('function');
    expect(pushLoans.registerAppUpdateTapListenerWithDeps).toHaveBeenCalledWith(onTap, expect.any(Object));

    await unregisterPushToken('u1');
    expect(pushLoans.unregisterPushTokenRemote).toHaveBeenCalledWith('u1');

    await scheduleLoanReminders([], '₹');
    expect(pushLoans.scheduleLoanRemindersWithDeps).toHaveBeenCalledWith([], '₹', expect.any(Object));
  });
});
