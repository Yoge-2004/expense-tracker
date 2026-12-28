/**
 * @file notificationSmartAlerts.test.ts
 * @description Unit tests for `createSmartAlertsController()` covering salary, budget threshold,
 * subscription due, savings milestone, recorded-transaction confirmations, iOS paths, and error guards.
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
import { createSmartAlertsController } from '../services/notifications/alerts/notificationSmartAlerts';

const originalOs = Platform.OS;

describe('createSmartAlertsController', () => {
  const mockSchedule = jest.fn();
  const mockSetChannel = jest.fn();
  const mockServerPushActive = jest.fn();
  const mockRequestPerms = jest.fn();
  const mockResolveSound = jest.fn();

  const makeNotifications = () =>
    ({
      AndroidImportance: { MAX: 5 },
      SchedulableTriggerInputTypes: { DAILY: 'daily', WEEKLY: 'weekly', MONTHLY: 'monthly', DATE: 'date' },
      scheduleNotificationAsync: mockSchedule,
      setNotificationChannelAsync: mockSetChannel,
      getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
      cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
    }) as unknown as typeof NotificationsType;

  const makeCtrl = (overrides: Record<string, unknown> = {}) =>
    createSmartAlertsController({
      isExpoGo: false,
      Notifications: makeNotifications(),
      remindersChannelId: 'rem-ch',
      debitChannelId: 'debit-ch',
      customNotificationSound: 'chime.wav',
      serverPushActive: mockServerPushActive,
      requestNotificationPermissions: mockRequestPerms,
      resolveNotificationSound: mockResolveSound,
      formatNotificationAmount: (amt, cur = '₹') => `${cur}${amt}`,
      ...overrides,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockServerPushActive.mockResolvedValue(false);
    mockRequestPerms.mockResolvedValue(true);
    mockResolveSound.mockResolvedValue('chime.wav');
    mockSchedule.mockResolvedValue('id-1');
    mockSetChannel.mockResolvedValue(undefined);
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('sends salary credit alerts and respects ExpoGo, permission, and error guards', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(makeCtrl({ isExpoGo: true }).notifySalaryCredit(50000)).resolves.toBe(false);
    mockRequestPerms.mockResolvedValueOnce(false);
    await expect(makeCtrl().notifySalaryCredit(50000)).resolves.toBe(false);

    await expect(makeCtrl().notifySalaryCredit(50000, '₹', 'Bonus')).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ title: 'Bonus Credited: ₹50000', channelId: 'debit-ch' }),
      })
    );

    mockSchedule.mockRejectedValueOnce(new Error('sched fail'));
    await expect(makeCtrl().notifySalaryCredit(1000)).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('suppresses threshold/subscription/milestone alerts when server push is active or ExpoGo', async () => {
    const noNotif = makeCtrl({ Notifications: null });
    await expect(noNotif.notifyBudgetThresholdAlert('Food', 85, 300)).resolves.toBe(false);
    await expect(noNotif.notifySubscriptionDue('Netflix', 499, '2026-12-30')).resolves.toBe(false);
    await expect(noNotif.notifySavingsGoalMilestone('Trip', 50, 25000, 50000)).resolves.toBe(false);
    await expect(noNotif.notifyTransactionRecorded({ kind: 'DEBIT', amount: 10, label: 'Tea' })).resolves.toBe(false);

    mockServerPushActive.mockResolvedValue(true);
    const ctrl = makeCtrl();
    await expect(ctrl.notifyBudgetThresholdAlert('Food', 85, 300)).resolves.toBe(false);
    await expect(ctrl.notifySubscriptionDue('Netflix', 499, '2026-12-30')).resolves.toBe(false);
    await expect(ctrl.notifySavingsGoalMilestone('Trip', 50, 25000, 50000)).resolves.toBe(false);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('schedules budget warning vs exceeded, subscription due, and savings milestones', async () => {
    const ctrl = makeCtrl();
    await expect(ctrl.notifyBudgetThresholdAlert('Food', 82.4, 500)).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ title: 'Budget Warning: Food (82%)' }) })
    );

    await expect(ctrl.notifyBudgetThresholdAlert('Food', 110, -200)).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ title: 'Budget Exceeded: Food' }) })
    );

    await expect(ctrl.notifySubscriptionDue('Spotify', 119, '2027-01-01')).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ title: 'Upcoming Renewal: Spotify' }) })
    );

    await expect(ctrl.notifySavingsGoalMilestone('Laptop', 75, 75000, 100000)).resolves.toBe(true);
    await expect(ctrl.notifySavingsGoalMilestone('Laptop', 100, 100000, 100000)).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({ content: expect.objectContaining({ title: 'Goal Accomplished: Laptop!' }) })
    );
  });

  it('returns false on permission denial or schedule errors across smart alerts', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const ctrl = makeCtrl();

    mockRequestPerms.mockResolvedValue(false);
    await expect(ctrl.notifyBudgetThresholdAlert('Food', 80, 100)).resolves.toBe(false);
    await expect(ctrl.notifySubscriptionDue('Sub', 100, '2027-01-01')).resolves.toBe(false);
    await expect(ctrl.notifySavingsGoalMilestone('Goal', 50, 50, 100)).resolves.toBe(false);
    await expect(ctrl.notifyTransactionRecorded({ kind: 'DEBIT', amount: 50, label: 'Food' })).resolves.toBe(false);

    mockRequestPerms.mockResolvedValue(true);
    mockSchedule.mockRejectedValue(new Error('boom'));
    await expect(ctrl.notifyBudgetThresholdAlert('Food', 80, 100)).resolves.toBe(false);
    await expect(ctrl.notifySubscriptionDue('Sub', 100, '2027-01-01')).resolves.toBe(false);
    await expect(ctrl.notifySavingsGoalMilestone('Goal', 50, 50, 100)).resolves.toBe(false);
    await expect(ctrl.notifyTransactionRecorded({ kind: 'DEBIT', amount: 50, label: 'Food' })).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalledTimes(4);
    warnSpy.mockRestore();
  });

  it('reads/persists transaction alert preferences, handles storage failure, and confirms debit/credit saves', async () => {
    const ctrl = makeCtrl();
    await expect(ctrl.getTransactionAlertsEnabled()).resolves.toBe(true);
    mockGetItem.mockRejectedValueOnce(new Error('storage error'));
    await expect(ctrl.getTransactionAlertsEnabled()).resolves.toBe(true);
    mockGetItem.mockResolvedValueOnce('false');
    await expect(ctrl.getTransactionAlertsEnabled()).resolves.toBe(false);
    await ctrl.setTransactionAlertsEnabled(true);
    expect(mockSetItem).toHaveBeenCalledWith('expense_tracker_transaction_alerts_enabled', 'true');

    mockGetItem.mockResolvedValueOnce('false');
    await expect(ctrl.notifyTransactionRecorded({ kind: 'DEBIT', amount: 120, label: 'Food' })).resolves.toBe(false);

    mockGetItem.mockResolvedValueOnce('true');
    await expect(
      ctrl.notifyTransactionRecorded({ kind: 'CREDIT', amount: 500, label: 'Refund', detail: 'Order 12' })
    ).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ title: 'Credit recorded: ₹500', body: 'Refund · Order 12' }),
      })
    );

    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    mockGetItem.mockResolvedValueOnce('true');
    await expect(
      ctrl.notifyTransactionRecorded({ kind: 'DEBIT', amount: 90, label: '  ' })
    ).resolves.toBe(true);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ title: 'Debit recorded: ₹90', body: 'Expense saved.' }),
      })
    );
  });
});
