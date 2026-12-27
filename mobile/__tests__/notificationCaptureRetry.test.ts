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
    peekQueue: undefined as undefined | jest.Mock,
    removeQueueKeys: undefined as undefined | jest.Mock,
    triggerBackgroundSync: undefined as undefined | jest.Mock,
    syncCachedCategories: undefined as undefined | jest.Mock,
    getBackgroundSyncStatus: undefined as undefined | jest.Mock,
    canPostNotifications: undefined as undefined | jest.Mock,
  },
}));

jest.mock('../services/api', () => ({
  getSession: jest.fn(async () => ({ token: 'tok', userId: 'user-1', name: 'Test', photo: null })),
  invalidateApiCache: jest.fn(),
}));

jest.mock('../services/notifications/alerts/notifications', () => ({
  getInstantDebitAlertsEnabled: jest.fn(async () => true),
  fetchNotificationCategories: jest.fn(async () => [{ id: 10, name: 'Food' }]),
  notifyCapturedBatchSummary: jest.fn(async () => true),
  processIncomingFinancialMessage: jest.fn(),
}));

import native from '../modules/notification-capture';
import * as notificationsSvc from '../services/notifications/alerts/notifications';
import {
    CAPTURED_TRANSACTIONS_EVENT,
    getBackgroundSyncStatus,
    isBackgroundSyncSupported,
    processCapturedNotifications,
    syncCategoriesToNative,
} from '../services/notifications/capture/notificationCapture';

const mockNative = native as unknown as {
    isAccessGranted: jest.Mock;
    isPaused: jest.Mock;
    drainQueue: jest.Mock;
    queueSize: jest.Mock;
  peekQueue?: jest.Mock;
  removeQueueKeys?: jest.Mock;
  triggerBackgroundSync?: jest.Mock;
  syncCachedCategories?: jest.Mock;
  getBackgroundSyncStatus?: jest.Mock;
  canPostNotifications?: jest.Mock;
};
const mockGetInstantEnabled = notificationsSvc.getInstantDebitAlertsEnabled as jest.Mock;
const mockFetchCategories = notificationsSvc.fetchNotificationCategories as jest.Mock;
const mockNotifySummary = notificationsSvc.notifyCapturedBatchSummary as jest.Mock;
const mockProcessIncoming = notificationsSvc.processIncomingFinancialMessage as jest.Mock;

describe('notificationCapture retry & deduplication', () => {
    const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockNative.isPaused.mockReturnValue(false);
    mockNative.drainQueue.mockReturnValue('[]');
    mockNative.peekQueue = undefined;
    mockNative.removeQueueKeys = undefined;
    mockNative.triggerBackgroundSync = undefined;
    mockNative.syncCachedCategories = undefined;
    mockNative.getBackgroundSyncStatus = undefined;
    mockNative.canPostNotifications = undefined;
    mockNative.queueSize.mockReturnValue(0);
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

  it('uses peekQueue/removeQueueKeys, fetches categories once, emits one summary for backlog, and aborts after consecutive failures', async () => {
    const now = Date.now();
    const peekQueue = jest.fn(() =>
      JSON.stringify([
        { k: 'k1', t: 'Rs 100 debited at Cafe 1', p: 'AD-HDFCBK', at: now - 300_000 },
        { k: 'k2', t: 'Rs 200 debited at Cafe 2', p: 'AD-HDFCBK', at: now - 240_000 },
        { k: 'k3', t: 'Rs 300 debited at Cafe 3', p: 'AD-HDFCBK', at: now - 180_000 },
      ])
    );
    const removeQueueKeys = jest.fn();
    mockNative.peekQueue = peekQueue;
    mockNative.removeQueueKeys = removeQueueKeys;

    mockProcessIncoming
      .mockResolvedValueOnce({ isFinancial: true, direction: 'DEBIT', amount: 100, currency: 'INR', addedToExpense: true })
      .mockResolvedValueOnce({ isFinancial: true, direction: 'DEBIT', amount: 200, currency: 'INR', addedToExpense: false, failureKind: 'network' })
      .mockResolvedValueOnce({ isFinancial: true, direction: 'DEBIT', amount: 300, currency: 'INR', addedToExpense: false, failureKind: 'network' });

    const recorded = await processCapturedNotifications('user-1');

    expect(recorded).toBe(1);
    expect(mockNative.drainQueue).not.toHaveBeenCalled();
    expect(mockFetchCategories).toHaveBeenCalledTimes(1);
    expect(removeQueueKeys).toHaveBeenCalledWith(JSON.stringify(['k1']));
    expect(mockNotifySummary).toHaveBeenCalledWith(1, 0);
    expect(mockProcessIncoming).toHaveBeenCalledWith(
      'Rs 100 debited at Cafe 1',
      'user-1',
      expect.objectContaining({ suppressNotification: true, deferCacheInvalidation: true })
    );
  });

  it('delegates to native background sync when native owns an active Keystore session', async () => {
    const triggerBackgroundSync = jest.fn(() => true);
    mockNative.triggerBackgroundSync = triggerBackgroundSync;

    const recorded = await processCapturedNotifications('user-1');

    expect(recorded).toBe(0);
    expect(triggerBackgroundSync).toHaveBeenCalledTimes(1);
    expect(mockNative.drainQueue).not.toHaveBeenCalled();
    expect(mockProcessIncoming).not.toHaveBeenCalled();
  });

  it('acks and drops permanent client (4xx) validation failures without poisoning subsequent queued items', async () => {
    const now = Date.now();
    const peekQueue = jest.fn(() =>
      JSON.stringify([
        { k: 'bad-400', t: 'Rs 100 debited at BadMerchant', p: 'AD-HDFCBK', at: now - 30_000 },
        { k: 'good-200', t: 'Rs 250 debited at Swiggy', p: 'AD-HDFCBK', at: now - 10_000 },
      ])
    );
    const removeQueueKeys = jest.fn();
    mockNative.peekQueue = peekQueue;
    mockNative.removeQueueKeys = removeQueueKeys;

    mockProcessIncoming
      .mockResolvedValueOnce({ isFinancial: true, direction: 'DEBIT', amount: 100, currency: 'INR', addedToExpense: false, failureKind: 'client' })
      .mockResolvedValueOnce({ isFinancial: true, direction: 'DEBIT', amount: 250, currency: 'INR', addedToExpense: true });

    const recorded = await processCapturedNotifications('user-1');

    expect(recorded).toBe(1);
    expect(removeQueueKeys).toHaveBeenCalledWith(JSON.stringify(['bad-400', 'good-200']));
  });

  it('reports native-legacy runtime for older APKs lacking triggerBackgroundSync', async () => {
    expect(isBackgroundSyncSupported()).toBe(false);
    mockNative.isAccessGranted.mockReturnValue(true);
    mockNative.queueSize.mockReturnValue(3);

    const status = await getBackgroundSyncStatus();
    expect(status.runtime).toBe('native-legacy');
    expect(status.hasNativeBackgroundSync).toBe(false);
    expect(status.accessGranted).toBe(true);
    expect(status.queueSize).toBe(3);
  });

  it('returns rich native-v2 diagnostics when getBackgroundSyncStatus is exposed', async () => {
    const syncCachedCategories = jest.fn();
    mockNative.triggerBackgroundSync = jest.fn(() => true);
    mockNative.syncCachedCategories = syncCachedCategories;
    mockNative.getBackgroundSyncStatus = jest.fn(() => ({
      hasNativeBackgroundSync: true,
      hasSession: true,
      sessionExpired: false,
      queueSize: 1,
      accessGranted: true,
      hasSmsPermission: true,
      canPostNotifications: true,
      ignoringBatteryOptimizations: false,
      instantAlertsEnabled: true,
      isPaused: false,
      lastSyncAtMs: 1_700_000_000_000,
      lastRecordedAtMs: 1_699_999_000_000,
      lastSyncError: 'network',
    }));

    expect(isBackgroundSyncSupported()).toBe(true);
    const status = await getBackgroundSyncStatus();
    expect(status.runtime).toBe('native-v2');
    expect(status.ignoringBatteryOptimizations).toBe(false);
    expect(status.lastSyncError).toBe('network');

    syncCategoriesToNative('user-1', [
      { id: 1, name: 'Food' },
      { id: 0, name: 'Invalid' },
      { id: 2, name: '  Transport  ' },
    ]);
    expect(syncCachedCategories).toHaveBeenCalledWith(
      'user-1',
      JSON.stringify([
        { id: 1, name: 'Food' },
        { id: 2, name: 'Transport' },
      ])
    );
  });
});

