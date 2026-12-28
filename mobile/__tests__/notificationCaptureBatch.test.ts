/**
 * @file notificationCaptureBatch.test.ts
 * @description Unit tests for batch notification capture draining, peek-then-ack,
 * duplicate suppression, ML circuit breaker, auth/transient failure aborts, and legacy drain fallback.
 */

jest.mock('react-native', () => ({
  DeviceEventEmitter: { emit: jest.fn() },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(), setItem: jest.fn() },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    peekQueue: jest.fn(),
    removeQueueKeys: jest.fn(),
    drainQueue: jest.fn(),
    markQueueItemSeen: jest.fn(),
  },
}));
jest.mock('../services/api', () => ({
  invalidateApiCache: jest.fn(),
}));
jest.mock('../services/notifications/alerts/notifications', () => ({
  fetchNotificationCategories: jest.fn(),
  notifyCapturedBatchSummary: jest.fn(),
  processIncomingFinancialMessage: jest.fn(),
}));

import { DeviceEventEmitter } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import native from '../modules/notification-capture';
import { invalidateApiCache } from '../services/api';
import {
  fetchNotificationCategories,
  notifyCapturedBatchSummary,
  processIncomingFinancialMessage,
} from '../services/notifications/alerts/notifications';
import { processCapturedNotificationBatch } from '../services/notifications/capture/notificationCaptureBatch';

const mockEmit = (DeviceEventEmitter as unknown as { emit: jest.Mock }).emit;
const mockAsync = AsyncStorage as unknown as { getItem: jest.Mock; setItem: jest.Mock };
const mockNative = native as unknown as {
  peekQueue?: jest.Mock;
  removeQueueKeys?: jest.Mock;
  drainQueue: jest.Mock;
  markQueueItemSeen: jest.Mock;
};
const mockCache = invalidateApiCache as unknown as jest.Mock;
const mockFetchCats = fetchNotificationCategories as unknown as jest.Mock;
const mockSummary = notifyCapturedBatchSummary as unknown as jest.Mock;
const mockProcess = processIncomingFinancialMessage as unknown as jest.Mock;

const deps = {
  capturedEventName: 'CAPTURED_BATCH',
  syncCategoriesToNative: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  mockProcess.mockReset();
  mockAsync.getItem.mockReset().mockResolvedValue(null);
  mockAsync.setItem.mockReset().mockResolvedValue(undefined);
  mockFetchCats.mockReset().mockResolvedValue([{ id: 1, name: 'Food' }]);
  mockNative.markQueueItemSeen.mockReset();
  mockNative.peekQueue = jest.fn(() => '[]');
  mockNative.removeQueueKeys = jest.fn();
  mockNative.drainQueue.mockReset().mockReturnValue('[]');
});

describe('processCapturedNotificationBatch', () => {
  it('returns 0 when both queue and retries are empty', async () => {
    expect(await processCapturedNotificationBatch('u1', deps)).toBe(0);
    expect(mockProcess).not.toHaveBeenCalled();
  });

  it('records fresh debit/credit backlog items, acks keys, emits summary and event', async () => {
    const now = Date.now();
    mockNative.peekQueue!.mockReturnValue(
      JSON.stringify([
        { k: 'k1', t: 'Debited Rs.120 at Swiggy', p: 'com.bank', at: now },
        { k: 'k2', t: 'Credited Rs.500 salary', p: 'com.bank', at: now },
        { k: 'k3', t: 'OTP is 123456', p: 'com.bank', at: now },
      ])
    );
    mockNative.markQueueItemSeen.mockImplementationOnce(() => { throw new Error('seen fail'); });
    mockProcess
      .mockResolvedValueOnce({ addedToExpense: true, mlFailed: false })
      .mockResolvedValueOnce({ addedToIncome: true, mlFailed: false })
      .mockResolvedValueOnce(null);

    const count = await processCapturedNotificationBatch('u1', deps);
    expect(count).toBe(2);
    expect(deps.syncCategoriesToNative).toHaveBeenCalledWith('u1', [{ id: 1, name: 'Food' }]);
    expect(mockNative.removeQueueKeys).toHaveBeenCalledWith(JSON.stringify(['k1', 'k2', 'k3']));
    expect(mockCache).toHaveBeenCalledTimes(1);
    expect(mockSummary).toHaveBeenCalledWith(1, 1);
    expect(mockEmit).toHaveBeenCalledWith('CAPTURED_BATCH', { count: 2 });
  });

  it('trips ML circuit breaker on mlFailed and tolerates corrupt storage read/write', async () => {
    const now = Date.now();
    mockAsync.getItem.mockResolvedValueOnce('{bad-json');
    mockAsync.setItem.mockRejectedValueOnce(new Error('write fail'));
    mockNative.peekQueue!.mockReturnValue(
      JSON.stringify([
        { k: 'm1', t: 'Debited Rs.10 at Tea', p: 'com.bank', at: now },
        { k: 'm2', t: 'Debited Rs.11 at Coffee', p: 'com.bank', at: now },
      ])
    );
    mockProcess
      .mockResolvedValueOnce({ addedToExpense: true, mlFailed: true })
      .mockResolvedValueOnce({ addedToExpense: true, mlFailed: false });

    expect(await processCapturedNotificationBatch('u1', deps)).toBe(2);
    expect(mockProcess.mock.calls[1][2]).toMatchObject({ skipMlClassify: true });
  });

  it('aborts remaining items after two consecutive transient failures and keeps retry entries', async () => {
    const now = Date.now();
    mockAsync.getItem.mockImplementation(async (k: string) =>
      k.includes('retry')
        ? JSON.stringify([
            { text: 'Debited Rs.10 at A', at: now },
            { text: 'Debited Rs.20 at B', at: now },
            { text: 'Debited Rs.30 at C', at: now },
          ])
        : '[]'
    );
    mockProcess
      .mockResolvedValueOnce({ failureKind: 'network' })
      .mockRejectedValueOnce(new Error('timeout'));

    const count = await processCapturedNotificationBatch('u1', deps);
    expect(count).toBe(0);
    expect(mockProcess).toHaveBeenCalledTimes(2);
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('aborts batch on auth failure and retains fresh items in legacy drainQueue mode', async () => {
    const now = Date.now();
    mockNative.peekQueue = undefined;
    mockNative.removeQueueKeys = undefined;
    mockNative.drainQueue.mockReturnValue(
      JSON.stringify([
        { k: 'a1', t: 'Debited Rs.50 at Shop', p: 'com.bank', at: now },
        { k: 'a2', t: 'Debited Rs.60 at Cafe', p: 'com.bank', at: now },
      ])
    );
    mockProcess.mockResolvedValueOnce({ failureKind: 'auth' });

    expect(await processCapturedNotificationBatch('u1', deps)).toBe(0);
    expect(mockProcess).toHaveBeenCalledTimes(1);
    expect(mockAsync.setItem).toHaveBeenCalledWith(
      'notifCapture.retry.v1',
      expect.stringContaining('Debited Rs.60 at Cafe')
    );
  });

  it('handles duplicate suppression and client failure acks without recording', async () => {
    const now = Date.now();
    mockNative.peekQueue!.mockReturnValue(
      JSON.stringify([
        { k: 'd1', t: 'Debited Rs.99 at Cafe', p: 'com.bank', at: now },
        { k: 'c1', t: 'Debited Rs.44 at Shop', p: 'com.bank', at: now },
      ])
    );
    mockProcess
      .mockResolvedValueOnce({ duplicate: true })
      .mockResolvedValueOnce({ failureKind: 'client' });

    const count = await processCapturedNotificationBatch('u1', deps);
    expect(count).toBe(0);
    expect(mockNative.removeQueueKeys).toHaveBeenCalledWith(JSON.stringify(['d1', 'c1']));
  });
});
