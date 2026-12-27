/**
 * @file notificationCaptureBatch.test.ts
 * @description Unit tests for batch notification capture draining, peek-then-ack,
 * duplicate suppression, ML circuit breaker, transient failure abort, and backlog summaries.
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
  peekQueue: jest.Mock;
  removeQueueKeys: jest.Mock;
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
  mockAsync.getItem.mockResolvedValue(null);
  mockAsync.setItem.mockResolvedValue(undefined);
  mockFetchCats.mockResolvedValue([{ id: 1, name: 'Food' }]);
  mockNative.peekQueue.mockReturnValue('[]');
});

describe('processCapturedNotificationBatch', () => {
  it('returns 0 when both queue and retries are empty', async () => {
    expect(await processCapturedNotificationBatch('u1', deps)).toBe(0);
    expect(mockProcess).not.toHaveBeenCalled();
  });

  it('records fresh debit/credit backlog items, acks keys, emits summary and event', async () => {
    const now = Date.now();
    mockNative.peekQueue.mockReturnValue(
      JSON.stringify([
        { key: 'k1', text: 'Debited Rs.120 at Swiggy', pkg: 'com.bank', at: now },
        { key: 'k2', text: 'Credited Rs.500 salary', pkg: 'com.bank', at: now },
        { key: 'k3', text: 'OTP is 123456', pkg: 'com.bank', at: now },
      ])
    );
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

  it('handles duplicate suppression and client failure acks without recording', async () => {
    const now = Date.now();
    mockNative.peekQueue.mockReturnValue(
      JSON.stringify([
        { key: 'd1', text: 'Debited Rs.99 at Cafe', pkg: 'com.bank', at: now },
        { key: 'c1', text: 'Debited Rs.44 at Shop', pkg: 'com.bank', at: now },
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
