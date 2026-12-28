/**
 * @file mobileEdgeBranches.test.ts
 * @description Final edge-branch unit tests for `api.ts`, `receiptOcr.ts`, and
 * `notificationPushAndLoans.ts` covering remaining reachable defensive branches.
 */

const mockClearSession = jest.fn(async () => {});
const mockNotifyExpired = jest.fn();
const mockGetSession = jest.fn(async () => ({ token: null as string | null, userId: 'u1' }));
const mockManipulate = jest.fn(async () => ({ uri: 'file:///out.jpg' }));

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Image: {
    getSize: (_uri: string, ok: (w: number, h: number) => void) => ok(400, 400),
  },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { extra: {} } },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {},
}));
jest.mock('../services/appUpdate', () => ({
  APP_UPDATE_ROUTE: '/update',
}));
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: (...a: unknown[]) => mockManipulate(...a),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('../services/api/sessionStore', () => ({
  clearSession: (...a: unknown[]) => mockClearSession(...a),
  getSession: (...a: unknown[]) => mockGetSession(...a),
  isJwtExpired: jest.fn(() => false),
  notifySessionExpired: (...a: unknown[]) => mockNotifyExpired(...a),
  saveSession: jest.fn(),
  subscribeSessionExpired: jest.fn(),
}));
jest.mock('../services/api/apiCache', () => ({
  getCachedResponse: jest.fn(() => ({ hit: false })),
  invalidateApiCache: jest.fn(),
  isCacheInvalidatingRequest: jest.fn(() => false),
  setBoundedApiCache: jest.fn(),
}));
jest.mock('../services/api/serverConfig', () => ({
  API_BASE_URL: 'https://api.example.com',
  getCustomServerUrl: jest.fn(),
  getEffectiveApiBaseUrl: () => 'https://api.example.com',
  resolveAvatarUrl: jest.fn(),
  setCustomServerUrl: jest.fn(),
}));
jest.mock('../utils/fileDownloader', () => ({
  saveFileToDevice: jest.fn(),
}));

import { apiRequest } from '../services/api';
import { scanReceiptWithOcr } from '../services/receipts/receiptOcr';
import { scheduleLoanRemindersWithDeps } from '../services/notifications/alerts/notificationPushAndLoans';

describe('api.ts edge branches', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('skips session purge on DELETE /users/:id 401 and returns null on empty 200 GET body', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ message: 'Wrong PIN' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        text: async () => '',
      });

    await expect(apiRequest('/users/9', { method: 'DELETE' })).rejects.toThrow('Wrong PIN');
    expect(mockClearSession).not.toHaveBeenCalled();

    await expect(apiRequest('/expenses/empty', { method: 'GET' })).resolves.toBeNull();
  });
});

describe('receiptOcr.ts edge branches', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it('falls back to receipt.jpg base name when stripping extension leaves empty string and omits auth without token', async () => {
    mockGetSession.mockResolvedValueOnce({ token: null, userId: 'u1' });
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, merchant: 'Cafe', amount: 12 }),
    });

    const parsed = await scanReceiptWithOcr('file:///img.png', '.png', 'image/png');
    expect(parsed.merchant).toBe('Cafe');
    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
  });
});

describe('notificationPushAndLoans.ts edge branches', () => {
  it('handles out-of-range reminder times, BORROWED notes on iOS, missing dates, and cancel errors', async () => {
    const cancelMock = jest.fn(async () => { throw new Error('cancel fail'); });
    const scheduleMock = jest.fn(async () => 'id');
    const deps = {
      isExpoGo: false,
      Notifications: {
        SchedulableTriggerInputTypes: {
          DAILY: 'daily',
          WEEKLY: 'weekly',
          MONTHLY: 'monthly',
          DATE: 'date',
        },
        cancelScheduledNotificationAsync: cancelMock,
        scheduleNotificationAsync: scheduleMock,
      },
      remindersChannelId: 'reminders',
      requestNotificationPermissions: async () => true,
      resolveNotificationSound: async () => true,
      formatNotificationAmount: (amt: number, sym: string) => `${sym}${amt}`,
    } as any;

    await scheduleLoanRemindersWithDeps(
      [
        {
          id: 1,
          type: 'LENT',
          counterparty: 'Sam',
          amount: 100,
          isSettled: true,
          reminderEnabled: true,
          adjustmentDate: '2026-05-01',
        },
        {
          id: 2,
          type: 'BORROWED',
          counterparty: 'Alex',
          amount: 250,
          notes: 'dinner split',
          isSettled: false,
          reminderEnabled: true,
          reminderTime: '25:99',
          reminderFrequency: 'DAILY',
          adjustmentDate: '2026-05-01',
        },
        {
          id: 3,
          type: 'BORROWED',
          counterparty: 'Pat',
          amount: 50,
          isSettled: false,
          reminderEnabled: true,
          reminderTime: 'invalid',
          reminderFrequency: 'ONCE',
          adjustmentDate: '',
        },
      ],
      '$',
      deps
    );

    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect(scheduleMock).toHaveBeenCalledTimes(1);
    expect(scheduleMock).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({
          title: 'Pay back Alex',
          body: 'Reminder to repay $250 to Alex (dinner split).',
        }),
        trigger: expect.objectContaining({ hour: 10, minute: 0 }),
      })
    );
  });
});
