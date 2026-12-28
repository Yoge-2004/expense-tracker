/**
 * @file notificationSmartScheduler.test.ts
 * @description Unit tests for `createSmartReminderScheduler()` covering fixed/dated/month-end
 * scheduling, iOS/Android trigger shapes, loan preservation, queue recovery, and disable handling.
 */

const mockGetItem = jest.fn();
const mockSetItem = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (k: string) => mockGetItem(k),
    setItem: (k: string, v: string) => mockSetItem(k, v),
  },
}));

import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import { REMINDER_ID_PREFIX } from '../utils/reminders/reminderPlan';
import { createSmartReminderScheduler } from '../services/notifications/alerts/notificationSmartScheduler';

const originalOs = Platform.OS;

describe('createSmartReminderScheduler', () => {
  const mockSchedule = jest.fn();
  const mockGetAll = jest.fn();
  const mockCancel = jest.fn();
  const mockRequestPerms = jest.fn();
  const mockResolveSound = jest.fn();

  const makeNotifications = () =>
    ({
      SchedulableTriggerInputTypes: { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', DATE: 'date' },
      scheduleNotificationAsync: mockSchedule,
      getAllScheduledNotificationsAsync: mockGetAll,
      cancelScheduledNotificationAsync: mockCancel,
    }) as unknown as typeof NotificationsType;

  const makeScheduler = (overrides: Record<string, unknown> = {}) =>
    createSmartReminderScheduler({
      isExpoGo: false,
      Notifications: makeNotifications(),
      remindersChannelId: 'rem-ch',
      requestNotificationPermissions: mockRequestPerms,
      resolveNotificationSound: mockResolveSound,
      ...overrides,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
    mockRequestPerms.mockResolvedValue(true);
    mockResolveSound.mockResolvedValue(undefined);
    mockSchedule.mockResolvedValue('ok');
    mockGetAll.mockResolvedValue([]);
    mockCancel.mockResolvedValue(undefined);
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('defaults smart reminders to enabled and tolerates AsyncStorage read errors', async () => {
    const s = makeScheduler();
    await expect(s.getSmartRemindersEnabled()).resolves.toBe(true);
    mockGetItem.mockRejectedValueOnce(new Error('disk error'));
    await expect(s.getSmartRemindersEnabled()).resolves.toBe(true);
    mockGetItem.mockResolvedValueOnce('false');
    await expect(s.getSmartRemindersEnabled()).resolves.toBe(false);
  });

  it('skips scheduling when disabled, in Expo Go, or without permissions', async () => {
    await expect(makeScheduler({ isExpoGo: true }).scheduleSmartReminders()).resolves.toBe(false);

    mockGetItem.mockResolvedValueOnce('false');
    await expect(makeScheduler().scheduleSmartReminders()).resolves.toBe(false);

    mockRequestPerms.mockResolvedValueOnce(false);
    await expect(makeScheduler().scheduleSmartReminders()).resolves.toBe(false);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('schedules fixed, month-end, and dated reminders and preserves loan reminders', async () => {
    const future = new Date(Date.now() + 5 * 24 * 3600 * 1000);
    const iso = `${future.getFullYear()}-${String(future.getMonth() + 1).padStart(2, '0')}-${String(future.getDate()).padStart(2, '0')}`;
    mockGetAll.mockResolvedValueOnce([
      { identifier: `${REMINDER_ID_PREFIX}stale_one` },
      { identifier: `${REMINDER_ID_PREFIX}loan_keep` },
      { identifier: 'other_app_notif' },
    ]);
    mockCancel.mockRejectedValueOnce(new Error('month_end cancel miss'));
    mockCancel.mockRejectedValueOnce(new Error('stale cancel miss'));

    const ok = await makeScheduler().scheduleSmartReminders({
      subscriptions: [{ id: 1, description: 'Netflix', amount: 15, nextDueDate: iso, isActive: true }],
      budgets: [],
      goals: [],
    } as never);

    expect(ok).toBe(true);
    expect(mockCancel).toHaveBeenCalledWith(`${REMINDER_ID_PREFIX}month_end`);
    expect(mockCancel).toHaveBeenCalledWith(`${REMINDER_ID_PREFIX}stale_one`);
    expect(mockCancel).not.toHaveBeenCalledWith(`${REMINDER_ID_PREFIX}loan_keep`);
    expect(mockCancel).not.toHaveBeenCalledWith('other_app_notif');
    expect(mockSchedule.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(mockSchedule.mock.calls[0][0].trigger).toHaveProperty('channelId', 'rem-ch');
  });

  it('omits Android channelId on iOS triggers', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await expect(makeScheduler().scheduleSmartReminders()).resolves.toBe(true);
    expect(mockSchedule.mock.calls[0][0].trigger).not.toHaveProperty('channelId');
  });

  it('catches scheduling errors and keeps the serial queue healthy', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const s = makeScheduler();
    mockSchedule.mockRejectedValueOnce(new Error('boom'));
    await expect(s.scheduleSmartReminders()).resolves.toBe(false);
    expect(warn).toHaveBeenCalled();

    mockSchedule.mockResolvedValue('ok');
    await expect(s.scheduleSmartReminders()).resolves.toBe(true);
    warn.mockRestore();
  });

  it('rolls back enabled flag on failure and handles disable in Expo Go and error paths', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockRequestPerms.mockResolvedValueOnce(false);
    mockSetItem.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('write err'));
    const s = makeScheduler();
    await expect(s.enableSmartReminders()).resolves.toBe(false);
    expect(mockSetItem).toHaveBeenCalledWith('expense_tracker_smart_reminders_enabled', 'true');
    expect(mockSetItem).toHaveBeenCalledWith('expense_tracker_smart_reminders_enabled', 'false');

    await makeScheduler({ isExpoGo: true }).disableSmartReminders();
    mockGetAll.mockRejectedValueOnce(new Error('list err'));
    await s.disableSmartReminders();
    expect(warn).toHaveBeenCalled();

    mockGetAll.mockResolvedValueOnce([
      { identifier: `${REMINDER_ID_PREFIX}morning` },
      { identifier: `${REMINDER_ID_PREFIX}loan_1` },
    ]);
    await s.disableSmartReminders();
    expect(mockCancel).toHaveBeenCalledWith(`${REMINDER_ID_PREFIX}morning`);
    expect(mockCancel).toHaveBeenCalledWith(`${REMINDER_ID_PREFIX}loan_1`);
    warn.mockRestore();
  });
});
