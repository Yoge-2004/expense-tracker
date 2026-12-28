/**
 * @file notificationDebitAlerts.test.ts
 * @description Unit tests for `createDebitAlertEmitters()` covering instant debit/credit
 * alerts, Android channel creation, permission/ExpoGo guards, error handling, and batch summaries.
 */

import { Platform } from 'react-native';
import type * as NotificationsType from 'expo-notifications';
import type { ParsedTransaction } from '../services/receipts/debitParser';
import { createDebitAlertEmitters } from '../services/notifications/debit/notificationDebitAlerts';

const originalOs = Platform.OS;

const sampleTx = (over: Partial<ParsedTransaction> = {}): ParsedTransaction => ({
  isFinancial: true,
  direction: 'DEBIT',
  amount: '250',
  currency: 'INR',
  merchant: 'Uber',
  accountTail: '4321',
  ...over,
} as ParsedTransaction);

describe('createDebitAlertEmitters', () => {
  const mockSchedule = jest.fn();
  const mockSetChannel = jest.fn();
  const mockRequestPerms = jest.fn();
  const mockResolveSound = jest.fn();

  const makeNotifications = () =>
    ({
      AndroidImportance: { MAX: 5 },
      setNotificationChannelAsync: mockSetChannel,
      scheduleNotificationAsync: mockSchedule,
    }) as unknown as typeof NotificationsType;

  const makeEmitters = (overrides: Record<string, unknown> = {}) =>
    createDebitAlertEmitters({
      isExpoGo: false,
      Notifications: makeNotifications(),
      debitChannelId: 'debit-ch',
      customNotificationSound: 'coin.wav',
      requestNotificationPermissions: mockRequestPerms,
      resolveNotificationSound: mockResolveSound,
      formatNotificationAmount: (amt, cur) => `${cur} ${amt}`,
      ...overrides,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockRequestPerms.mockResolvedValue(true);
    mockResolveSound.mockResolvedValue('coin.wav');
    mockSetChannel.mockResolvedValue(undefined);
    mockSchedule.mockResolvedValue('notif-1');
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('returns false immediately in Expo Go, without Notifications, or without permission', async () => {
    await expect(makeEmitters({ isExpoGo: true }).notifyInstantDebit(sampleTx())).resolves.toBe(false);
    await expect(makeEmitters({ Notifications: null }).notifyInstantDebit(sampleTx())).resolves.toBe(false);

    mockRequestPerms.mockResolvedValueOnce(false);
    await expect(makeEmitters().notifyInstantDebit(sampleTx())).resolves.toBe(false);
    expect(mockSchedule).not.toHaveBeenCalled();
  });

  it('schedules Android debit notification with channel setup and tolerates channel errors', async () => {
    mockSetChannel.mockRejectedValueOnce(new Error('channel fail'));
    const ok = await makeEmitters().notifyInstantDebit(sampleTx(), true);
    expect(ok).toBe(true);
    expect(mockSetChannel).toHaveBeenCalledWith('debit-ch', expect.objectContaining({ sound: 'coin.wav' }));
    expect(mockSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          title: 'INR 250 at Uber',
          body: 'Logged to your spending · ending 4321. Tap to edit or pick a category.',
          channelId: 'debit-ch',
        }),
        trigger: null,
      })
    );
  });

  it('formats debit/credit and merchant-less/tail-less alerts and tolerates scheduling errors', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    await makeEmitters().notifyInstantDebit(sampleTx({ direction: 'DEBIT', merchant: '', accountTail: undefined }), false);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          title: 'Spent INR 250',
          body: 'Looks like a new charge. Tap to save it.',
        }),
      })
    );

    await makeEmitters().notifyInstantDebit(sampleTx({ direction: 'CREDIT', merchant: 'Acme' }), true);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          title: 'Received INR 250 from Acme',
          body: 'Added to your income · ending 4321. Tap to review.',
        }),
      })
    );

    await makeEmitters().notifyInstantDebit(sampleTx({ direction: 'CREDIT', merchant: '' }), false);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          title: 'Received INR 250',
          body: 'Looks like a new deposit · ending 4321. Tap to confirm.',
        }),
      })
    );

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockSchedule.mockRejectedValueOnce(new Error('schedule fail'));
    await expect(makeEmitters().notifyInstantDebit(sampleTx())).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it('emits pluralized batch capture summary, skips zero/unpermitted, and catches errors', async () => {
    await expect(makeEmitters().notifyCapturedBatchSummary(0, 0)).resolves.toBe(false);
    mockRequestPerms.mockResolvedValueOnce(false);
    await expect(makeEmitters().notifyCapturedBatchSummary(1, 0)).resolves.toBe(false);

    const ok = await makeEmitters().notifyCapturedBatchSummary(2, 1);
    expect(ok).toBe(true);
    expect(mockSchedule).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          title: 'Caught up on 3 entries',
          body: 'Added 2 expenses and 1 income from your recent bank alerts.',
        }),
      })
    );

    await makeEmitters().notifyCapturedBatchSummary(1, 2);
    expect(mockSchedule).toHaveBeenLastCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          body: 'Added 1 expense and 2 incomes from your recent bank alerts.',
        }),
      })
    );

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockSchedule.mockRejectedValueOnce(new Error('summary fail'));
    await expect(makeEmitters().notifyCapturedBatchSummary(1, 0)).resolves.toBe(false);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
