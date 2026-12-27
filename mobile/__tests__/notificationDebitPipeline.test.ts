/**
 * @file notificationDebitPipeline.test.ts
 * @description Unit tests for `createDebitPipelineController()` covering debit/credit parsing,
 * deduplication, auth/category/API error handling, cache invalidation, and unified routing.
 */

const mockApiRequest = jest.fn();
const mockGetSession = jest.fn();
const mockInvalidateApiCache = jest.fn();

jest.mock('../services/api', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  getSession: () => mockGetSession(),
  invalidateApiCache: () => mockInvalidateApiCache(),
}));

import type * as NotificationsType from 'expo-notifications';
import { createDebitPipelineController } from '../services/notifications/debit/notificationDebitPipeline';

describe('createDebitPipelineController', () => {
  const mockNotifySalary = jest.fn();
  const mockGetEnabled = jest.fn();
  const mockSchedule = jest.fn();
  const mockSetChannel = jest.fn();
  const mockRequestPerms = jest.fn();
  const mockResolveSound = jest.fn();

  const makeCtrl = (overrides: Record<string, unknown> = {}) =>
    createDebitPipelineController({
      isExpoGo: false,
      Notifications: {
        AndroidImportance: { MAX: 5 },
        setNotificationChannelAsync: mockSetChannel,
        scheduleNotificationAsync: mockSchedule,
        addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
        addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
        getLastNotificationResponseAsync: jest.fn().mockResolvedValue(null),
      } as unknown as typeof NotificationsType,
      debitChannelId: 'debit-ch',
      remindersChannelId: 'rem-ch',
      alertsChannelId: 'alert-ch',
      customNotificationSound: 'coin.wav',
      notifySalaryCredit: mockNotifySalary,
      getInstantDebitAlertsEnabled: mockGetEnabled,
      requestNotificationPermissions: mockRequestPerms,
      resolveNotificationSound: mockResolveSound,
      formatNotificationAmount: (amt, cur = 'INR') => `${cur} ${amt}`,
      ...overrides,
    });

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetEnabled.mockResolvedValue(true);
    mockGetSession.mockResolvedValue({ userId: 'u-99' });
    mockRequestPerms.mockResolvedValue(true);
    mockResolveSound.mockResolvedValue('coin.wav');
    mockSetChannel.mockResolvedValue(undefined);
    mockSchedule.mockResolvedValue('n-1');
    mockNotifySalary.mockResolvedValue(true);
    mockApiRequest.mockResolvedValue({ id: 1 });
  });

  it('returns null when disabled or message is non-financial', async () => {
    mockGetEnabled.mockResolvedValueOnce(false);
    await expect(makeCtrl().detectAndAddExpenseFromMessage('Rs 100 debited')).resolves.toBeNull();
    await expect(makeCtrl().detectAndAddExpenseFromMessage('hello world')).resolves.toBeNull();
    await expect(makeCtrl().detectAndAddCreditFromMessage('hello world')).resolves.toBeNull();
  });

  it('records a valid debit, invalidates cache, emits alert, and suppresses duplicate replay', async () => {
    const ctrl = makeCtrl();
    const ts = Date.now() - 10_000;
    const msg = 'Rs. 312.50 debited from a/c XX9988 at BlueTokaiCoffee Ref UTRPIPE01';

    const first = await ctrl.detectAndAddExpenseFromMessage(msg, 'u-99', {
      capturedAt: ts,
      cachedCategories: [{ id: 5, name: 'Food & Dining' }],
      skipMlClassify: true,
    });

    expect(first?.addedToExpense).toBe(true);
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/expenses/user/u-99',
      expect.objectContaining({ method: 'POST' })
    );
    expect(mockInvalidateApiCache).toHaveBeenCalledTimes(1);

    const dup = await ctrl.detectAndAddExpenseFromMessage(msg, 'u-99', {
      capturedAt: ts + 30_000,
      cachedCategories: [{ id: 5, name: 'Food & Dining' }],
      skipMlClassify: true,
    });
    expect(dup?.duplicate).toBe(true);
    expect(dup?.addedToExpense).toBe(false);
  });

  it('returns network failure when no category is available and auth failure when userId missing', async () => {
    const ctrl = makeCtrl();
    const msg = 'Rs. 145 debited from a/c XX1122 at LocalCafe Ref UTRNOCAT1';
    const noCat = await ctrl.detectAndAddExpenseFromMessage(msg, 'u-99', {
      cachedCategories: [],
      skipMlClassify: true,
    });
    expect(noCat).toMatchObject({ addedToExpense: false, failureKind: 'network' });

    mockGetSession.mockResolvedValueOnce({ userId: null });
    const noAuth = await ctrl.detectAndAddExpenseFromMessage(
      'Rs. 146 debited from a/c XX1122 at LocalCafe Ref UTRNOAUTH1',
      null,
      { cachedCategories: [{ id: 1, name: 'Other' }], skipMlClassify: true }
    );
    expect(noAuth).toMatchObject({ addedToExpense: false, failureKind: 'auth' });
  });

  it('routes credit messages through processIncomingFinancialMessage and records income', async () => {
    const ctrl = makeCtrl();
    const res = await ctrl.processIncomingFinancialMessage(
      'Rs. 45000 credited to a/c XX4455 NEFT ACME Corp Ref UTRCR99',
      'u-99',
      { capturedAt: Date.now() - 5_000 }
    );
    expect(res?.addedToIncome).toBe(true);
    expect(mockApiRequest).toHaveBeenCalledWith(
      '/incomes/user/u-99',
      expect.objectContaining({ method: 'POST' })
    );
    expect(mockNotifySalary).toHaveBeenCalled();
  });
});
