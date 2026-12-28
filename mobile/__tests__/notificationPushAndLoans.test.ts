/**
 * @file notificationPushAndLoans.test.ts
 * @description Unit tests for push token registration/unregistration, update-tap listener,
 * and peer loan reminder scheduling including error-tolerance paths.
 */

jest.mock('react-native', () => {
  const mockPlat = {
    OS: 'android' as string,
    select: (obj: Record<string, unknown>) => obj[mockPlat.OS] ?? obj.default,
  };
  return { Platform: mockPlat };
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn(), multiSet: jest.fn(), multiRemove: jest.fn() },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: 'proj-1' } } } },
}));
jest.mock('../services/api', () => ({ apiRequest: jest.fn() }));
jest.mock('../services/appUpdate', () => ({
  APP_UPDATE_ROUTE: '/update',
  CURRENT_APP_VERSION: '1.2.3',
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { apiRequest } from '../services/api';
import type { LoanAdjustment } from '../services/loans';
import {
  SERVER_PUSH_KEY,
  ensurePushPermissionsAndRegisterWithDeps,
  registerAppUpdateTapListenerWithDeps,
  registerPushTokenWithDeps,
  scheduleLoanRemindersWithDeps,
  unregisterPushTokenRemote,
} from '../services/notifications/alerts/notificationPushAndLoans';
import type { NotificationRuntimeDeps } from '../services/notifications/alerts/notificationPushAndLoans';

const mockPlatform = Platform as unknown as { OS: string };
const mockAsyncStorage = AsyncStorage as unknown as {
  getItem: jest.Mock;
  setItem: jest.Mock;
  multiSet: jest.Mock;
  multiRemove: jest.Mock;
};
const mockApiRequest = apiRequest as unknown as jest.Mock;

const makeDeps = (overrides: Partial<NotificationRuntimeDeps> = {}): NotificationRuntimeDeps => {
  const notifications = {
    IosAuthorizationStatus: { PROVISIONAL: 3 },
    SchedulableTriggerInputTypes: { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', DATE: 'date' },
    getPermissionsAsync: jest.fn().mockResolvedValue({ status: 'granted', granted: true }),
    getExpoPushTokenAsync: jest.fn().mockResolvedValue({ data: 'ExponentPushToken[abc]' }),
    addNotificationResponseReceivedListener: jest.fn(),
    cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
    scheduleNotificationAsync: jest.fn().mockResolvedValue('id-1'),
  };
  return {
    isExpoGo: false,
    Notifications: notifications as unknown as typeof NotificationsType,
    remindersChannelId: 'expense-reminders',
    ensureNotificationChannels: jest.fn().mockResolvedValue(undefined),
    requestNotificationPermissions: jest.fn().mockResolvedValue(true),
    resolveNotificationSound: jest.fn().mockResolvedValue('custom_chime.wav'),
    formatNotificationAmount: (amt: number, sym = '₹') => `${sym}${amt}`,
    ...overrides,
  };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  mockApiRequest.mockResolvedValue({});
  mockAsyncStorage.multiSet.mockResolvedValue(undefined);
  mockAsyncStorage.multiRemove.mockResolvedValue(undefined);
  mockAsyncStorage.setItem.mockResolvedValue(undefined);
});

describe('registerPushTokenWithDeps & ensurePushPermissionsAndRegisterWithDeps', () => {
  it('registers token on Android (tolerating channel errors) and iOS when granted', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const deps = makeDeps({
      ensureNotificationChannels: jest.fn().mockRejectedValueOnce(new Error('ch fail')),
    });
    expect(await registerPushTokenWithDeps('u1', deps)).toBe(true);
    expect(warnSpy).toHaveBeenCalled();
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/notifications/user/u1/devices',
      expect.objectContaining({ method: 'POST' })
    );
    expect(mockAsyncStorage.multiSet).toHaveBeenCalledWith([
      ['expense_tracker_push_token', 'ExponentPushToken[abc]'],
      [SERVER_PUSH_KEY, '1'],
    ]);

    mockPlatform.OS = 'ios';
    expect(await registerPushTokenWithDeps('u1', deps)).toBe(true);
    warnSpy.mockRestore();
  });

  it('skips registration in Expo Go, when denied, or when token is empty', async () => {
    expect(await registerPushTokenWithDeps('u1', makeDeps({ isExpoGo: true }))).toBe(false);
    expect(await ensurePushPermissionsAndRegisterWithDeps('u1', makeDeps({ isExpoGo: true }))).toBe(false);
    const deps = makeDeps();
    (deps.Notifications!.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({ status: 'denied' });
    expect(await registerPushTokenWithDeps('u1', deps)).toBe(false);
    (deps.Notifications!.getExpoPushTokenAsync as jest.Mock).mockResolvedValueOnce({ data: '  ' });
    expect(await registerPushTokenWithDeps('u1', deps)).toBe(false);
  });

  it('prompts once when not yet granted, respects provisional, and handles errors gracefully', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    const deps = makeDeps();
    (deps.Notifications!.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
      canAskAgain: true,
    });
    mockAsyncStorage.getItem.mockResolvedValueOnce(null);
    await ensurePushPermissionsAndRegisterWithDeps('u1', deps);
    expect(deps.requestNotificationPermissions).toHaveBeenCalledTimes(1);

    (deps.Notifications!.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
      canAskAgain: true,
    });
    mockAsyncStorage.getItem.mockResolvedValueOnce('1');
    await ensurePushPermissionsAndRegisterWithDeps('u1', deps);
    expect(deps.requestNotificationPermissions).toHaveBeenCalledTimes(1);

    (deps.Notifications!.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
      granted: false,
      ios: { status: 3 },
    });
    await ensurePushPermissionsAndRegisterWithDeps('u1', deps);

    (deps.Notifications!.getPermissionsAsync as jest.Mock).mockRejectedValueOnce(new Error('perm err'));
    expect(await ensurePushPermissionsAndRegisterWithDeps('u1', deps)).toBe(false);

    mockApiRequest.mockRejectedValueOnce(new Error('offline'));
    expect(await registerPushTokenWithDeps('u1', deps)).toBe(false);
    logSpy.mockRestore();
  });
});

describe('registerAppUpdateTapListenerWithDeps & unregisterPushTokenRemote', () => {
  it('invokes onTap only for APP_UPDATE_ROUTE and catches listener registration errors', () => {
    const deps = makeDeps();
    const remove = jest.fn();
    let captured: ((r: unknown) => void) | undefined;
    (deps.Notifications!.addNotificationResponseReceivedListener as jest.Mock).mockImplementationOnce(
      (cb: (r: unknown) => void) => {
        captured = cb;
        return { remove };
      }
    );
    const onTap = jest.fn();
    const unsub = registerAppUpdateTapListenerWithDeps(onTap, deps);
    captured?.({ notification: { request: { content: { data: { route: '/other' } } } } });
    expect(onTap).not.toHaveBeenCalled();
    captured?.({ notification: { request: { content: { data: { route: '/update' } } } } });
    expect(onTap).toHaveBeenCalledTimes(1);
    unsub?.();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(registerAppUpdateTapListenerWithDeps(onTap, makeDeps({ isExpoGo: true }))).toBeNull();

    (deps.Notifications!.addNotificationResponseReceivedListener as jest.Mock).mockImplementationOnce(() => {
      throw new Error('listener fail');
    });
    expect(registerAppUpdateTapListenerWithDeps(onTap, deps)).toBeNull();
  });

  it('deletes remote token if stored, skips DELETE when absent, and always removes local keys', async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce('tok-1');
    await unregisterPushTokenRemote('u1');
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/notifications/user/u1/devices?token=tok-1',
      { method: 'DELETE' }
    );
    expect(mockAsyncStorage.multiRemove).toHaveBeenCalled();

    mockAsyncStorage.getItem.mockResolvedValueOnce(null);
    await unregisterPushTokenRemote('u1');
    expect(mockApiRequest).toHaveBeenCalledTimes(1);

    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
    mockAsyncStorage.getItem.mockResolvedValueOnce('tok-2');
    mockApiRequest.mockRejectedValueOnce(new Error('net err'));
    await unregisterPushTokenRemote('u1');
    expect(mockAsyncStorage.multiRemove).toHaveBeenCalledTimes(3);
    logSpy.mockRestore();
  });
});

describe('scheduleLoanRemindersWithDeps', () => {
  const baseLoan = (overrides: Partial<LoanAdjustment>): LoanAdjustment =>
    ({
      id: 1,
      type: 'LENT',
      counterparty: 'Alex',
      amount: 500,
      isSettled: false,
      reminderEnabled: true,
      reminderTime: '09:30',
      reminderFrequency: 'DAILY',
      ...overrides,
    }) as LoanAdjustment;

  it('cancels settled/disabled loans and schedules DAILY, WEEKLY, MONTHLY, and future ONCE loans', async () => {
    const deps = makeDeps();
    await scheduleLoanRemindersWithDeps(
      [
        baseLoan({ id: 1, isSettled: true }),
        baseLoan({ id: 2, type: 'LENT', reminderFrequency: 'DAILY', notes: 'Dinner' }),
        baseLoan({ id: 3, type: 'BORROWED', reminderFrequency: 'WEEKLY', reminderTime: 'bad' }),
        baseLoan({ id: 4, type: 'BORROWED', reminderFrequency: 'MONTHLY' }),
        baseLoan({ id: 5, type: 'LENT', reminderFrequency: 'ONCE', reminderDate: '2099-05-01' }),
        baseLoan({ id: 6, type: 'LENT', reminderFrequency: 'ONCE', reminderDate: '2020-01-01' }),
        baseLoan({ id: 7, type: 'LENT', reminderFrequency: 'ONCE', reminderDate: undefined, dueDate: undefined }),
      ],
      '₹',
      deps
    );
    expect(deps.Notifications!.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
    expect(deps.Notifications!.scheduleNotificationAsync).toHaveBeenCalledTimes(4);
  });

  it('skips scheduling when Expo Go, permission denied, or outer error thrown', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await scheduleLoanRemindersWithDeps([baseLoan({})], '₹', makeDeps({ isExpoGo: true }));
    const deps = makeDeps({ requestNotificationPermissions: jest.fn().mockResolvedValue(false) });
    await scheduleLoanRemindersWithDeps([baseLoan({})], '₹', deps);
    expect(deps.Notifications!.scheduleNotificationAsync).not.toHaveBeenCalled();

    const throwingDeps = makeDeps({
      requestNotificationPermissions: jest.fn().mockRejectedValueOnce(new Error('perm throw')),
    });
    await scheduleLoanRemindersWithDeps([baseLoan({})], '₹', throwingDeps);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
