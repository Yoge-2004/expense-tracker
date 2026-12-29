/**
 * @file branchClosureBatch6.test.ts
 * @description Batch 6 function, statement, and branch closures targeting:
 * - services/notifications/capture/notificationCapture.ts
 * - services/notifications/alerts/notificationDailyPlan.ts
 * - services/notifications/alerts/notificationPushAndLoans.ts
 */
var mockState = {
  os: 'android' as 'android' | 'ios',
  appState: 'active' as string,
  listeners: new Map<string, (...a: unknown[]) => void>(),
  appStateCb: null as ((next: string) => void) | null,
};
jest.mock('react-native', () => ({
  Platform: { get OS() { return mockState.os; } },
  DeviceEventEmitter: { emit: jest.fn() },
  AppState: {
    get currentState() { return mockState.appState; },
    addEventListener: jest.fn((_e: string, cb: (n: string) => void) => {
      mockState.appStateCb = cb;
      return { remove: jest.fn() };
    }),
  },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    multiSet: jest.fn().mockResolvedValue(undefined),
    multiRemove: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.4.0', extra: { eas: { projectId: 'proj-1' } } } },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    isPaused: jest.fn().mockReturnValue(false),
    triggerBackgroundSync: jest.fn().mockReturnValue(false),
    setCapturePreferences: jest.fn(),
    syncCachedCategories: jest.fn(),
    addListener: jest.fn((name: string, cb: (...a: unknown[]) => void) => {
      mockState.listeners.set(name, cb);
      return { remove: jest.fn() };
    }),
  },
}));
jest.mock('../services/api', () => ({
  getSession: jest.fn().mockResolvedValue({ userId: 'u1' }),
  invalidateApiCache: jest.fn(),
  apiRequest: jest.fn().mockResolvedValue({}),
}));
jest.mock('../services/notifications/alerts/notifications', () => ({
  fetchNotificationCategories: jest.fn().mockResolvedValue([{ id: 1, name: ' Food ' }, { id: 0, name: 'bad' }]),
  getInstantDebitAlertsEnabled: jest.fn().mockResolvedValue(true),
  getNotificationSoundEnabled: jest.fn().mockResolvedValue(false),
}));
jest.mock('../services/notifications/capture/notificationCaptureBatch', () => ({
  processCapturedNotificationBatch: jest.fn().mockResolvedValue(0),
}));
jest.mock('../services/appUpdate', () => ({ APP_UPDATE_ROUTE: 'app-update', CURRENT_APP_VERSION: '1.4.0' }));
jest.mock('../services/currency', () => ({
  getCurrencySymbol: jest.fn((c: string) => (c === 'INR' ? '₹' : c)),
}));
jest.mock('../utils/reminders/naturalReminders', () => ({
  NATURAL_DAILY_PREFIX: 'nat_',
  buildNaturalDailyPlan: jest.fn(() => [
    { id: 'nat_1', title: 'Check in', body: 'Log today', screen: '/(tabs)', date: new Date(Date.now() + 60_000) },
  ]),
}));
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter } from 'react-native';
import native from '../modules/notification-capture';
import { apiRequest, getSession, invalidateApiCache } from '../services/api';
import {
  CAPTURED_TRANSACTIONS_EVENT,
  processCapturedNotifications,
  startCapturePolling,
  syncCategoriesToNative,
} from '../services/notifications/capture/notificationCapture';
import {
  cancelDailyExpenseRemindersWithDeps,
  ensureNotificationChannelsWithDeps,
  formatNotificationAmount,
  getDailyRemindersEnabled,
  requestNotificationPermissionsWithDeps,
  scheduleDailyExpenseRemindersWithDeps,
} from '../services/notifications/alerts/notificationDailyPlan';
import {
  ensurePushPermissionsAndRegisterWithDeps,
  registerAppUpdateTapListenerWithDeps,
  registerPushTokenWithDeps,
  scheduleLoanRemindersWithDeps,
  unregisterPushTokenRemote,
} from '../services/notifications/alerts/notificationPushAndLoans';
const mNative = native as unknown as Record<string, jest.Mock>;
const makeNotifs = () => ({
  AndroidImportance: { HIGH: 4, MAX: 5 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly' },
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest.fn().mockResolvedValue({ granted: true, status: 'granted', canAskAgain: true }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true, status: 'granted' }),
  cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
  getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([{ identifier: 'nat_old' }, { identifier: 'other' }]),
  scheduleNotificationAsync: jest.fn().mockResolvedValue(undefined),
  getExpoPushTokenAsync: jest.fn().mockResolvedValue({ data: 'ExponentPushToken[abc]' }),
  addNotificationResponseReceivedListener: jest.fn((cb: (r: unknown) => void) => {
    mockState.listeners.set('resp', cb as (...a: unknown[]) => void);
    return { remove: jest.fn() };
  }),
});
describe('Batch 6 function and branch closures', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockState.os = 'android';
    mockState.appState = 'active';
    mockState.listeners.clear();
    mockState.appStateCb = null;
  });
  afterEach(() => {
    jest.useRealTimers();
  });
  it('covers notificationCapture polling, listeners, syncPrefs, and error guards', async () => {
    mNative.syncCachedCategories.mockImplementationOnce(() => { throw new Error('sync-err'); });
    syncCategoriesToNative('u1', [{ id: 1, name: ' Tea ' }]);
    mNative.isPaused.mockImplementationOnce(() => { throw new Error('pause-err'); });
    expect(await processCapturedNotifications('u1')).toBe(0);
    (getSession as jest.Mock).mockRejectedValueOnce(new Error('sess-err'));
    expect(await processCapturedNotifications()).toBe(0);
    mNative.triggerBackgroundSync.mockReturnValueOnce(true);
    expect(await processCapturedNotifications('u1')).toBe(0);
    mNative.triggerBackgroundSync.mockImplementationOnce(() => { throw new Error('trig-err'); });
    expect(await processCapturedNotifications('u1')).toBe(0);
    const stop = startCapturePolling('u1');
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(mNative.setCapturePreferences).toHaveBeenCalledWith(true, false);
    mockState.listeners.get('onTransactionSynced')?.({ count: 0 });
    expect(invalidateApiCache).not.toHaveBeenCalled();
    mockState.listeners.get('onTransactionSynced')?.({ count: 2 });
    expect(invalidateApiCache).toHaveBeenCalledTimes(1);
    expect(DeviceEventEmitter.emit).toHaveBeenCalledWith(CAPTURED_TRANSACTIONS_EVENT, { count: 2 });
    mockState.appStateCb?.('background');
    mockState.appStateCb?.('active');
    stop();
  });
  it('covers notificationDailyPlan channels, permissions, cancellation, scheduling, and amounts', async () => {
    expect(formatNotificationAmount('bad', 'INR')).toBe('₹0');
    expect(formatNotificationAmount(1234.5, 'USD', 2)).toContain('USD');
    const N = makeNotifs();
    N.setNotificationChannelAsync.mockRejectedValue(new Error('ch-err'));
    await ensureNotificationChannelsWithDeps(false, N as never);
    N.setNotificationChannelAsync.mockResolvedValue(undefined);
    mockState.os = 'ios';
    await ensureNotificationChannelsWithDeps(false, N as never);
    mockState.os = 'android';
    N.getPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'denied', ios: { status: 0 } } as never);
    expect(await requestNotificationPermissionsWithDeps(false, N as never)).toBe(true);
    N.getPermissionsAsync.mockRejectedValueOnce(new Error('perm-err'));
    expect(await requestNotificationPermissionsWithDeps(false, N as never)).toBe(false);
    await cancelDailyExpenseRemindersWithDeps(true, null);
    N.cancelScheduledNotificationAsync.mockRejectedValue(new Error('cancel-err'));
    N.getAllScheduledNotificationsAsync.mockRejectedValueOnce(new Error('list-err'));
    await cancelDailyExpenseRemindersWithDeps(false, N as never);
    await cancelDailyExpenseRemindersWithDeps(false, N as never);
    N.cancelScheduledNotificationAsync.mockResolvedValue(undefined);
    const deps = { isExpoGo: false, Notifications: N as never, resolveNotificationSound: async () => 'default' };
    expect(await scheduleDailyExpenseRemindersWithDeps(deps)).toBe(true);
    N.scheduleNotificationAsync.mockRejectedValueOnce(new Error('sched-err'));
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('st-err'));
    expect(await scheduleDailyExpenseRemindersWithDeps(deps)).toBe(false);
    expect(await getDailyRemindersEnabled()).toBe(true);
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('false');
    expect(await getDailyRemindersEnabled()).toBe(false);
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(new Error('read-err'));
    expect(await getDailyRemindersEnabled()).toBe(true);
  });
  it('covers notificationPushAndLoans registration, tap listener, unregister, and loan schedules', async () => {
    const N = makeNotifs();
    const deps = {
      isExpoGo: false,
      Notifications: N as never,
      remindersChannelId: 'expense-reminders',
      ensureNotificationChannels: jest.fn().mockRejectedValueOnce(new Error('ch-err')).mockResolvedValue(undefined),
      requestNotificationPermissions: jest.fn().mockResolvedValue(true),
      resolveNotificationSound: async () => 'default',
      formatNotificationAmount: (a: number) => `₹${a}`,
    };
    expect(await registerPushTokenWithDeps('u1', deps)).toBe(true);
    expect(apiRequest).toHaveBeenCalledTimes(1);
    N.getExpoPushTokenAsync.mockResolvedValueOnce({ data: '   ' });
    expect(await registerPushTokenWithDeps('u1', deps)).toBe(false);
    N.getPermissionsAsync.mockResolvedValueOnce({ granted: false, status: 'denied', canAskAgain: true });
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('pr-err'));
    expect(await ensurePushPermissionsAndRegisterWithDeps('u1', deps)).toBe(true);
    const onTap = jest.fn();
    const unsub = registerAppUpdateTapListenerWithDeps(onTap, deps);
    mockState.listeners.get('resp')?.({ notification: { request: { content: { data: { route: 'other' } } } } });
    mockState.listeners.get('resp')?.({ notification: { request: { content: { data: { route: 'app-update' } } } } });
    expect(onTap).toHaveBeenCalledTimes(1);
    unsub?.();
    expect(registerAppUpdateTapListenerWithDeps(onTap, { isExpoGo: true, Notifications: null })).toBeNull();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce('tok-1');
    (apiRequest as jest.Mock).mockRejectedValueOnce(new Error('del-err'));
    (AsyncStorage.multiRemove as jest.Mock).mockRejectedValueOnce(new Error('rm-err'));
    await unregisterPushTokenRemote('u1');
    const future = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    await scheduleLoanRemindersWithDeps(
      [
        { id: 1, counterparty: 'A', amount: 10, type: 'LENT', isSettled: true, reminderEnabled: true } as never,
        { id: 2, counterparty: 'B', amount: 20, type: 'LENT', notes: 'Lunch', reminderEnabled: true, reminderFrequency: 'DAILY', reminderTime: '09:30' } as never,
        { id: 3, counterparty: 'C', amount: 30, type: 'BORROWED', reminderEnabled: true, reminderFrequency: 'WEEKLY', reminderTime: 'bad' } as never,
        { id: 4, counterparty: 'D', amount: 40, type: 'LENT', reminderEnabled: true, reminderFrequency: 'MONTHLY' } as never,
        { id: 5, counterparty: 'E', amount: 50, type: 'BORROWED', reminderEnabled: true, reminderFrequency: 'ONCE', dueDate: future } as never,
      ],
      'INR',
      deps
    );
    N.cancelScheduledNotificationAsync.mockRejectedValueOnce(new Error('c-err'));
    N.scheduleNotificationAsync.mockRejectedValueOnce(new Error('s-err'));
    await scheduleLoanRemindersWithDeps([
      { id: 9, counterparty: 'X', amount: 1, type: 'LENT', isSettled: true, reminderEnabled: true } as never,
      { id: 10, counterparty: 'Y', amount: 2, type: 'LENT', reminderEnabled: true, reminderFrequency: 'DAILY' } as never,
    ], 'INR', deps);
    expect(N.scheduleNotificationAsync).toHaveBeenCalled();
  });
});
