import { DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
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

jest.mock('../services/notifications', () => ({
  getInstantDebitAlertsEnabled: jest.fn(async () => true),
  processIncomingFinancialMessage: jest.fn(),
}));

import native from '../modules/notification-capture';
import * as notificationsSvc from '../services/notifications';
import {
  CAPTURED_TRANSACTIONS_EVENT,
  processCapturedNotifications,
  requestSmsPermissionWithStatus,
} from '../services/notificationCapture';

const mockNative = native as unknown as {
  isAccessGranted: jest.Mock;
  isPaused: jest.Mock;
  drainQueue: jest.Mock;
};
const mockGetInstantEnabled = notificationsSvc.getInstantDebitAlertsEnabled as jest.Mock;
const mockProcessIncoming = notificationsSvc.processIncomingFinancialMessage as jest.Mock;

describe('notificationCapture service', () => {
  const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    (Platform as any).OS = 'android';
    mockNative.isPaused.mockReturnValue(false);
    mockNative.drainQueue.mockReturnValue('[]');
    mockGetInstantEnabled.mockResolvedValue(true);
    await AsyncStorage.clear();
  });

  afterAll(() => {
    (Platform as any).OS = originalOs;
  });

  it('leaves the native queue untouched when instant debit alerts are disabled', async () => {
    mockGetInstantEnabled.mockResolvedValue(false);
    mockNative.drainQueue.mockReturnValue(
      JSON.stringify([{ k: 'k1', t: 'Rs 200 debited', p: 'com.phonepe.app', at: Date.now() }])
    );

    const recorded = await processCapturedNotifications('user-1');

    expect(recorded).toBe(0);
    expect(mockNative.drainQueue).not.toHaveBeenCalled();
    expect(mockProcessIncoming).not.toHaveBeenCalled();
  });

  it('emits CAPTURED_TRANSACTIONS_EVENT when transactions are auto-recorded', async () => {
    const emitSpy = jest.spyOn(DeviceEventEmitter, 'emit');
    mockNative.drainQueue.mockReturnValue(
      JSON.stringify([{ k: 'k2', t: 'Rs 450 debited at Swiggy', p: 'com.phonepe.app', at: Date.now() }])
    );
    mockProcessIncoming.mockResolvedValue({
      isFinancial: true,
      direction: 'DEBIT',
      amount: 450,
      currency: 'INR',
      addedToExpense: true,
    });

    const recorded = await processCapturedNotifications('user-1');

    expect(recorded).toBe(1);
    expect(emitSpy).toHaveBeenCalledWith(CAPTURED_TRANSACTIONS_EVENT, { count: 1 });
    emitSpy.mockRestore();
  });

  it('distinguishes permanently blocked SMS permissions from soft denials', async () => {
    const reqSpy = jest.spyOn(PermissionsAndroid, 'requestMultiple').mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.RECEIVE_SMS]: PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      [PermissionsAndroid.PERMISSIONS.READ_SMS]: PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
    } as any);

    await expect(requestSmsPermissionWithStatus()).resolves.toBe('blocked');

    reqSpy.mockResolvedValue({
      [PermissionsAndroid.PERMISSIONS.RECEIVE_SMS]: PermissionsAndroid.RESULTS.DENIED,
      [PermissionsAndroid.PERMISSIONS.READ_SMS]: PermissionsAndroid.RESULTS.DENIED,
    } as any);

    await expect(requestSmsPermissionWithStatus()).resolves.toBe('denied');
    reqSpy.mockRestore();
  });
});
