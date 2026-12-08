import AsyncStorage from '@react-native-async-storage/async-storage';
import { DeviceEventEmitter, Platform } from 'react-native';

jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    isAccessGranted: jest.fn(() => true),
    isPaused: jest.fn(() => false),
    drainQueue: jest.fn(() => '[]'),
    openAccessSettings: jest.fn(() => 'detail'),
    openAppInfo: jest.fn(() => true),
    setPaused: jest.fn(),
    queueSize: jest.fn(() => 0),
  },
}));

jest.mock('../services/notifications', () => ({
  getInstantDebitAlertsEnabled: jest.fn(async () => true),
  processIncomingFinancialMessage: jest.fn(),
}));

import native from '../modules/notification-capture';
import * as notificationsSvc from '../services/notifications';
import {
  CAPTURED_TRANSACTIONS_EVENT,
  processCapturedNotifications,
} from '../services/notificationCapture';

const mockNative = native as unknown as {
  isAccessGranted: jest.Mock;
  isPaused: jest.Mock;
  drainQueue: jest.Mock;
};
const mockGetInstantEnabled = notificationsSvc.getInstantDebitAlertsEnabled as jest.Mock;
const mockProcessIncoming = notificationsSvc.processIncomingFinancialMessage as jest.Mock;

describe('notificationCapture retry & deduplication', () => {
  const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockNative.isPaused.mockReturnValue(false);
    mockNative.drainQueue.mockReturnValue('[]');
    mockGetInstantEnabled.mockResolvedValue(true);
    await AsyncStorage.clear();
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('queues transient server failures and retries them on the next run', async () => {
    const now = Date.now();
    mockNative.drainQueue.mockReturnValueOnce(
      JSON.stringify([{ k: 'k-retry', t: 'Rs 300 debited at Metro', p: 'com.phonepe.app', at: now }])
    );
    mockProcessIncoming.mockResolvedValueOnce({
      isFinancial: true,
      direction: 'DEBIT',
      amount: 300,
      currency: 'INR',
      addedToExpense: false,
      addedToIncome: false,
    });

    const firstRecorded = await processCapturedNotifications('user-1');
    expect(firstRecorded).toBe(0);

    const retryRaw = await AsyncStorage.getItem('notifCapture.retry.v1');
    expect(retryRaw).toBeTruthy();
    expect(JSON.parse(retryRaw ?? '[]')).toHaveLength(1);

    // Second run: native queue is now empty, retry queue succeeds.
    mockNative.drainQueue.mockReturnValueOnce('[]');
    mockProcessIncoming.mockResolvedValueOnce({
      isFinancial: true,
      direction: 'DEBIT',
      amount: 300,
      currency: 'INR',
      addedToExpense: true,
    });

    const emitSpy = jest.spyOn(DeviceEventEmitter, 'emit');
    const secondRecorded = await processCapturedNotifications('user-1');

    expect(secondRecorded).toBe(1);
    expect(emitSpy).toHaveBeenCalledWith(CAPTURED_TRANSACTIONS_EVENT, { count: 1 });
    expect(JSON.parse((await AsyncStorage.getItem('notifCapture.retry.v1')) ?? '[]')).toEqual([]);
    emitSpy.mockRestore();
  });

  it('retains drained items for retry when processIncomingFinancialMessage rejects', async () => {
    const now = Date.now();
    mockNative.drainQueue.mockReturnValueOnce(
      JSON.stringify([{ k: 'k-throw', t: 'Rs 199 debited at Spotify', p: 'com.phonepe.app', at: now }])
    );
    mockProcessIncoming.mockRejectedValueOnce(new Error('network timeout'));

    const recorded = await processCapturedNotifications('user-1');

    expect(recorded).toBe(0);
    const retries = JSON.parse((await AsyncStorage.getItem('notifCapture.retry.v1')) ?? '[]');
    expect(retries).toHaveLength(1);
    expect(retries[0].text).toBe('Rs 199 debited at Spotify');
  });

  it('does not re-queue duplicate items for retry and drops cross-source duplicates', async () => {
    const now = Date.now();
    mockNative.drainQueue.mockReturnValueOnce(
      JSON.stringify([
        { k: 'k-sms', t: 'Rs 450.00 debited at Swiggy', p: 'AD-HDFCBK', at: now },
        { k: 'k-upi', t: 'Paid ₹450 to Swiggy via UPI', p: 'com.phonepe.app', at: now + 15_000 },
      ])
    );
    mockProcessIncoming.mockResolvedValueOnce({
      isFinancial: true,
      direction: 'DEBIT',
      amount: 450,
      currency: 'INR',
      addedToExpense: false,
      duplicate: true,
    });

    const recorded = await processCapturedNotifications('user-1');

    expect(recorded).toBe(0);
    // Cross-source notification was suppressed client-side, and server duplicate was not queued for retry.
    expect(mockProcessIncoming).toHaveBeenCalledTimes(1);
    expect(JSON.parse((await AsyncStorage.getItem('notifCapture.retry.v1')) ?? '[]')).toEqual([]);
  });
});
