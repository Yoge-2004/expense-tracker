/**
 * @file notificationCapture.test.ts
 * @description Unit tests for `notificationCapture` covering queue drain gating, event emission,
 * SMS permissions, diagnostics, category sync, native sync fallback, AppState, and polling listeners.
 */
import { AppState, DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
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
    getSetupDiagnostics: jest.fn(() => ({ sdkInt: 34, installerPackage: '', restrictedSettingsPossible: true })),
    syncCachedCategories: jest.fn(),
    setCapturePreferences: jest.fn(),
    triggerBackgroundSync: jest.fn(() => false),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

jest.mock('../services/notifications/alerts/notifications', () => ({
  getInstantDebitAlertsEnabled: jest.fn(async () => true),
  getNotificationSoundEnabled: jest.fn(async () => true),
  fetchNotificationCategories: jest.fn(async () => [{ id: 1, name: 'Food' }]),
  processIncomingFinancialMessage: jest.fn(),
}));

jest.mock('../services/api', () => ({
  getSession: jest.fn(async () => ({ userId: 'sess-user' })),
  invalidateApiCache: jest.fn(),
}));

import native from '../modules/notification-capture';
import * as api from '../services/api';
import * as notificationsSvc from '../services/notifications/alerts/notifications';
import * as captureBatch from '../services/notifications/capture/notificationCaptureBatch';
import {
  CAPTURED_TRANSACTIONS_EVENT,
  getCaptureDiagnostics,
  processCapturedNotifications,
  requestSmsPermissionWithStatus,
  startCapturePolling,
  syncCategoriesToNative,
} from '../services/notifications/capture/notificationCapture';
import { buildCaptureMessageFromUrl } from '../utils/ledger/captureQueue';

const mockNative = native as unknown as {
  isPaused: jest.Mock;
  drainQueue: jest.Mock;
  syncCachedCategories: jest.Mock;
  triggerBackgroundSync: jest.Mock;
  addListener: jest.Mock;
};
const mockGetInstantEnabled = notificationsSvc.getInstantDebitAlertsEnabled as jest.Mock;
const mockProcessIncoming = notificationsSvc.processIncomingFinancialMessage as jest.Mock;
const mockGetSession = api.getSession as jest.Mock;

describe('notificationCapture service', () => {
  const originalOs = Platform.OS;

  beforeEach(async () => {
    jest.clearAllMocks();
    (Platform as any).OS = 'android';
    mockNative.isPaused.mockReturnValue(false);
    mockNative.drainQueue.mockReturnValue('[]');
    mockNative.triggerBackgroundSync.mockReturnValue(false);
    mockGetInstantEnabled.mockResolvedValue(true);
    mockGetSession.mockResolvedValue({ userId: 'sess-user' });
    await AsyncStorage.clear();
  });

  afterAll(() => {
    (Platform as any).OS = originalOs;
  });

  it('syncs slim valid categories to native and ignores invalid inputs or non-Android platforms', () => {
    syncCategoriesToNative('user-1', [
      { id: 1, name: ' Food ' },
      { id: 0, name: 'BadId' },
      { id: 2, name: '   ' },
    ]);
    expect(mockNative.syncCachedCategories).toHaveBeenCalledWith(
      'user-1',
      JSON.stringify([{ id: 1, name: 'Food' }])
    );
    mockNative.syncCachedCategories.mockClear();
    syncCategoriesToNative('', [{ id: 1, name: 'Food' }]);
    syncCategoriesToNative('user-1', []);
    (Platform as any).OS = 'ios';
    syncCategoriesToNative('user-1', [{ id: 1, name: 'Food' }]);
    expect(mockNative.syncCachedCategories).not.toHaveBeenCalled();

    (Platform as any).OS = 'android';
    mockNative.syncCachedCategories.mockImplementationOnce(() => {
      throw new Error('bridge fail');
    });
    expect(() => syncCategoriesToNative('user-1', [{ id: 1, name: 'Food' }])).not.toThrow();
  });

  it('leaves the native queue untouched when disabled, paused throws, session missing, or native sync handles it', async () => {
    mockGetInstantEnabled.mockResolvedValue(false);
    expect(await processCapturedNotifications('user-1')).toBe(0);
    expect(mockNative.drainQueue).not.toHaveBeenCalled();

    mockGetInstantEnabled.mockResolvedValue(true);
    mockNative.isPaused.mockImplementationOnce(() => {
      throw new Error('native err');
    });
    expect(await processCapturedNotifications('user-1')).toBe(0);

    mockGetSession.mockRejectedValueOnce(new Error('no session'));
    expect(await processCapturedNotifications()).toBe(0);

    mockNative.triggerBackgroundSync.mockReturnValueOnce(true);
    expect(await processCapturedNotifications('user-1')).toBe(0);
    expect(mockNative.drainQueue).not.toHaveBeenCalled();

    mockGetSession.mockResolvedValueOnce({ userId: 'sess-user' });
    expect(await processCapturedNotifications()).toBe(0);
    expect(mockGetSession).toHaveBeenCalled();

    mockNative.triggerBackgroundSync.mockImplementationOnce(() => {
      throw new Error('old bridge');
    });
    expect(await processCapturedNotifications('user-1')).toBe(0);
  });

  it('emits CAPTURED_TRANSACTIONS_EVENT when transactions are auto-recorded and catches batch errors', async () => {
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
    expect(await processCapturedNotifications('user-1')).toBe(1);
    expect(emitSpy).toHaveBeenCalledWith(CAPTURED_TRANSACTIONS_EVENT, { count: 1 });

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const batchSpy = jest
      .spyOn(captureBatch, 'processCapturedNotificationBatch')
      .mockRejectedValueOnce(new Error('batch boom'));
    expect(await processCapturedNotifications('user-1')).toBe(0);
    expect(warnSpy).toHaveBeenCalled();
    batchSpy.mockRestore();
    warnSpy.mockRestore();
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

  it('returns Android restricted-settings diagnostics when native reports sideloaded API 33+', () => {
    expect(getCaptureDiagnostics()).toEqual({
      sdkInt: 34,
      installerPackage: '',
      restrictedSettingsPossible: true,
    });
  });

  it('processes captured items, relays onTransactionSynced, and reacts to AppState transitions', async () => {
    const listeners: Record<string, (ev?: unknown) => void> = {};
    const removeNative = jest.fn();
    mockNative.addListener.mockImplementation((evt: string, cb: (ev?: unknown) => void) => {
      listeners[evt] = cb;
      return { remove: removeNative };
    });
    let appStateCb: ((next: string) => void) | null = null;
    const appStateSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_evt, cb) => {
      appStateCb = cb as (next: string) => void;
      return { remove: jest.fn() } as any;
    });
    const emitSpy = jest.spyOn(DeviceEventEmitter, 'emit');

    const stop = startCapturePolling('user-1');
    await Promise.resolve();
    listeners.onTransactionSynced?.({ count: 0 });
    expect(emitSpy).not.toHaveBeenCalled();
    listeners.onTransactionSynced?.({ count: 2 });
    expect(emitSpy).toHaveBeenCalledWith(CAPTURED_TRANSACTIONS_EVENT, { count: 2 });

    appStateCb?.('background');
    appStateCb?.('active');

    mockNative.drainQueue.mockReturnValue(
      JSON.stringify([{ k: 'k-live', t: 'Rs 180 paid at Metro', p: 'com.phonepe.app', at: Date.now() }])
    );
    mockProcessIncoming.mockResolvedValue({
      isFinancial: true,
      direction: 'DEBIT',
      amount: 180,
      currency: 'INR',
      addedToExpense: true,
    });
    listeners.onTransactionCaptured?.();
    await new Promise((r) => setTimeout(r, 20));
    expect(mockProcessIncoming).toHaveBeenCalledWith(
      'Rs 180 paid at Metro',
      'user-1',
      expect.objectContaining({ capturedAt: expect.any(Number) })
    );

    stop();
    expect(removeNative).toHaveBeenCalled();
    appStateSpy.mockRestore();
    emitSpy.mockRestore();
  });

  it('parses iPhone Shortcut deep-link URLs for both text and structured Apple Pay params', () => {
    expect(buildCaptureMessageFromUrl('expensetracker://capture?text=Rs%20320%20debited%20at%20Cafe')).toEqual({
      text: 'Rs 320 debited at Cafe',
    });
    expect(
      buildCaptureMessageFromUrl('expensetracker://capture?amount=49.50&merchant=Blue%20Tokai&direction=DEBIT&currency=USD&card=8821')
    ).toEqual({
      text: 'USD 49.5 spent at Blue Tokai using Card xx8821',
      direction: 'DEBIT',
      amount: 49.5,
      merchant: 'Blue Tokai',
      accountTail: '8821',
    });
    expect(buildCaptureMessageFromUrl('expensetracker://other?amount=10')).toBeNull();
  });
});
