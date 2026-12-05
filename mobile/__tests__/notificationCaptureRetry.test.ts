import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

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

const mockApiRequest = jest.fn();
jest.mock('../services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  getSession: jest.fn(async () => ({ userId: '42', token: 'tok' })),
  invalidateApiCache: jest.fn(),
}));

import native from '../modules/notification-capture';
import { processCapturedNotifications } from '../services/notificationCapture';

const mockNative = native as unknown as {
  drainQueue: jest.Mock;
};

describe('notificationCapture retry integration (no duplicate-cache poisoning)', () => {
  const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    (Platform as { OS: string }).OS = 'android';
    await AsyncStorage.clear();
  });

  afterAll(() => {
    (Platform as { OS: string }).OS = originalOs;
  });

  it('retries and succeeds after a transient backend failure without dropping the transaction', async () => {
    const capturedAt = Date.now();
    mockNative.drainQueue.mockReturnValueOnce(
      JSON.stringify([
        {
          k: 'retry-k1',
          t: 'Payment of ₹250 to FreshMenu successful',
          p: 'net.one97.paytm',
          at: capturedAt,
        },
      ])
    );

    // First attempt: categories & ML fail or expense POST fails with 503
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path === '/categories/global') return [{ id: 7, name: 'Food' }];
      if (path.startsWith('/categories/user/')) return [];
      if (path === '/ml/classify') return { category: 'Food', confidence: 0.92 };
      if (path === '/expenses/user/42') throw new Error('503 Service Unavailable');
      return null;
    });

    const firstCount = await processCapturedNotifications('42');
    expect(firstCount).toBe(0);

    // Second poll: native queue is empty, retry queue must still hold and record the item
    mockNative.drainQueue.mockReturnValueOnce('[]');
    mockApiRequest.mockImplementation(async (path: string) => {
      if (path === '/categories/global') return [{ id: 7, name: 'Food' }];
      if (path.startsWith('/categories/user/')) return [];
      if (path === '/ml/classify') return { category: 'Food', confidence: 0.92 };
      if (path === '/expenses/user/42') return { id: 999 };
      return null;
    });

    const secondCount = await processCapturedNotifications('42');
    expect(secondCount).toBe(1);

    const postCalls = mockApiRequest.mock.calls.filter(([path]) => path === '/expenses/user/42');
    expect(postCalls.length).toBe(2);
    const body = JSON.parse((postCalls[1][1] as { body: string }).body);
    expect(body.amount).toBe(250);
    expect(body.categoryId).toBe(7);
    expect(body.description).toContain('FreshMenu');
  });
});
