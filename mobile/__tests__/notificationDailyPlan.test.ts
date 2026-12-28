/**
 * @file notificationDailyPlan.test.ts
 * @description Unit tests for notification amount formatting, Android channel setup,
 * permission requests, cancel error recovery, and rolling 7-day daily check-in reminder scheduling.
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
  default: { getItem: jest.fn(), setItem: jest.fn() },
}));
jest.mock('../utils/reminders/naturalReminders', () => ({
  NATURAL_DAILY_PREFIX: 'natural_daily_',
  buildNaturalDailyPlan: jest.fn(),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { buildNaturalDailyPlan } from '../utils/reminders/naturalReminders';
import {
  REMINDERS_STORAGE_KEY,
  cancelDailyExpenseRemindersWithDeps,
  ensureNotificationChannelsWithDeps,
  formatNotificationAmount,
  getDailyRemindersEnabled,
  requestNotificationPermissionsWithDeps,
  scheduleDailyExpenseRemindersWithDeps,
} from '../services/notifications/alerts/notificationDailyPlan';

const mockPlatform = Platform as unknown as { OS: string };
const mockAsyncStorage = AsyncStorage as unknown as { getItem: jest.Mock; setItem: jest.Mock };
const mockBuildNaturalDailyPlan = buildNaturalDailyPlan as unknown as jest.Mock;

const makeNotificationsMock = () => ({
  AndroidImportance: { HIGH: 4, MAX: 5 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
  cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
  getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([
    { identifier: 'natural_daily_1' },
    { identifier: 'other_notif' },
  ]),
  scheduleNotificationAsync: jest.fn().mockResolvedValue('id-1'),
});

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  mockAsyncStorage.setItem.mockResolvedValue(undefined);
  mockBuildNaturalDailyPlan.mockReturnValue([
    {
      id: 'natural_daily_1',
      title: 'Evening check-in',
      body: 'Log today?',
      screen: 'Expenses',
      date: new Date('2026-05-01T19:00:00Z'),
    },
  ]);
});

describe('formatNotificationAmount', () => {
  it('formats INR, USD, alpha currency codes, and invalid numbers cleanly', () => {
    expect(formatNotificationAmount(1000, 'INR')).toBe('₹1,000');
    expect(formatNotificationAmount('125.5', 'USD')).toBe('$125.50');
    expect(formatNotificationAmount(50, 'AED', 2)).toContain('50.00');
    expect(formatNotificationAmount('not-a-num', '₹')).toBe('₹0');
    expect(formatNotificationAmount(null, '')).toBe('₹0');
  });
});

describe('ensureNotificationChannelsWithDeps', () => {
  it('registers all 3 channels on Android, tolerates rejections, and skips on iOS or Expo Go', async () => {
    const n = makeNotificationsMock();
    await ensureNotificationChannelsWithDeps(false, n as unknown as typeof NotificationsType);
    expect(n.setNotificationChannelAsync).toHaveBeenCalledTimes(3);
    n.setNotificationChannelAsync.mockRejectedValue(new Error('channel err'));
    await expect(
      ensureNotificationChannelsWithDeps(false, n as unknown as typeof NotificationsType)
    ).resolves.toBeUndefined();
    n.setNotificationChannelAsync.mockClear();
    await ensureNotificationChannelsWithDeps(true, n as unknown as typeof NotificationsType);
    expect(n.setNotificationChannelAsync).not.toHaveBeenCalled();
    mockPlatform.OS = 'ios';
    await ensureNotificationChannelsWithDeps(false, n as unknown as typeof NotificationsType);
    expect(n.setNotificationChannelAsync).not.toHaveBeenCalled();
  });
});

describe('requestNotificationPermissionsWithDeps', () => {
  it('returns false in Expo Go or when Notifications is null', async () => {
    expect(await requestNotificationPermissionsWithDeps(true, null)).toBe(false);
  });

  it('returns true when already granted, requests when needed, and skips channels on iOS', async () => {
    const n = makeNotificationsMock();
    expect(await requestNotificationPermissionsWithDeps(false, n as unknown as typeof NotificationsType)).toBe(true);
    expect(n.requestPermissionsAsync).not.toHaveBeenCalled();
    n.setNotificationChannelAsync.mockClear();
    n.getPermissionsAsync.mockResolvedValueOnce({ granted: false });
    n.requestPermissionsAsync.mockResolvedValueOnce({ granted: false, ios: { status: 3 } });
    mockPlatform.OS = 'ios';
    expect(await requestNotificationPermissionsWithDeps(false, n as unknown as typeof NotificationsType)).toBe(true);
    expect(n.setNotificationChannelAsync).not.toHaveBeenCalled();
  });

  it('returns false on error', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const n = makeNotificationsMock();
    n.getPermissionsAsync.mockRejectedValueOnce(new Error('boom'));
    expect(await requestNotificationPermissionsWithDeps(false, n as unknown as typeof NotificationsType)).toBe(false);
    warnSpy.mockRestore();
  });
});

describe('cancel & schedule daily reminders', () => {
  it('cancels legacy and natural daily reminders, tolerates API errors, and sets flag false', async () => {
    const n = makeNotificationsMock();
    await cancelDailyExpenseRemindersWithDeps(false, n as unknown as typeof NotificationsType);
    expect(n.cancelScheduledNotificationAsync).toHaveBeenCalledWith('natural_daily_1');
    expect(n.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith('other_notif');
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(REMINDERS_STORAGE_KEY, 'false');

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    n.cancelScheduledNotificationAsync.mockRejectedValue(new Error('cancel err'));
    n.getAllScheduledNotificationsAsync.mockRejectedValueOnce(new Error('list err'));
    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('storage err'));
    await cancelDailyExpenseRemindersWithDeps(false, n as unknown as typeof NotificationsType);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();

    await cancelDailyExpenseRemindersWithDeps(true, null);
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(REMINDERS_STORAGE_KEY, 'false');
  });

  it('schedules natural daily plan on Android and iOS and stores enabled flag', async () => {
    const n = makeNotificationsMock();
    const ok = await scheduleDailyExpenseRemindersWithDeps({
      isExpoGo: false,
      Notifications: n as unknown as typeof NotificationsType,
      resolveNotificationSound: async () => 'custom_chime.wav',
    });
    expect(ok).toBe(true);
    expect(n.scheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({ identifier: 'natural_daily_1', trigger: expect.objectContaining({ type: 'date' }) })
    );
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(REMINDERS_STORAGE_KEY, 'true');

    mockPlatform.OS = 'ios';
    expect(
      await scheduleDailyExpenseRemindersWithDeps({
        isExpoGo: false,
        Notifications: n as unknown as typeof NotificationsType,
        resolveNotificationSound: async () => undefined,
      })
    ).toBe(true);
  });

  it('returns false in Expo Go, when permission denied, or when scheduling throws', async () => {
    expect(
      await scheduleDailyExpenseRemindersWithDeps({
        isExpoGo: true,
        Notifications: null,
        resolveNotificationSound: async () => undefined,
      })
    ).toBe(false);

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const n = makeNotificationsMock();
    n.getPermissionsAsync.mockResolvedValueOnce({ granted: false });
    n.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });
    expect(
      await scheduleDailyExpenseRemindersWithDeps({
        isExpoGo: false,
        Notifications: n as unknown as typeof NotificationsType,
        resolveNotificationSound: async () => undefined,
      })
    ).toBe(false);
    n.scheduleNotificationAsync.mockRejectedValueOnce(new Error('schedule err'));
    expect(
      await scheduleDailyExpenseRemindersWithDeps({
        isExpoGo: false,
        Notifications: n as unknown as typeof NotificationsType,
        resolveNotificationSound: async () => undefined,
      })
    ).toBe(false);
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(REMINDERS_STORAGE_KEY, 'false');
    warnSpy.mockRestore();
  });

  it('reads enabled preference defaulting to true on null or error', async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce(null);
    expect(await getDailyRemindersEnabled()).toBe(true);
    mockAsyncStorage.getItem.mockResolvedValueOnce('false');
    expect(await getDailyRemindersEnabled()).toBe(false);
    mockAsyncStorage.getItem.mockResolvedValueOnce('true');
    expect(await getDailyRemindersEnabled()).toBe(true);
    mockAsyncStorage.getItem.mockRejectedValueOnce(new Error('err'));
    expect(await getDailyRemindersEnabled()).toBe(true);
  });
});
