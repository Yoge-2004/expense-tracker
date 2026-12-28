/**
 * @file captureAndApkBranches.test.ts
 * @description Targeted edge-branch unit tests for `apkJsFallback` and `notificationCapture`
 * covering non-Android paths, missing native bridge methods, notification cancel failures,
 * exhausted retries, and background polling fallbacks.
 */

const mockCreateDownload = jest.fn();
const mockGetInfo = jest.fn();
const mockCancelNotif = jest.fn();
const mockIsPaused = jest.fn(() => false);
const mockGetInstant = jest.fn(async () => true);
const mockGetSound = jest.fn(async () => true);
const mockFetchCats = jest.fn(async () => undefined);
const mockGetSession = jest.fn(async () => null);
const mockBatch = jest.fn(async () => 0);

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  DeviceEventEmitter: { emit: jest.fn() },
  PermissionsAndroid: { PERMISSIONS: {}, RESULTS: {}, requestMultiple: jest.fn() },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { android: { package: 'com.yoge.expensetracker' } } },
}));
jest.mock('expo-file-system/legacy', () => ({
  getContentUriAsync: jest.fn(async () => 'content://a.apk'),
  getInfoAsync: (...a: unknown[]) => mockGetInfo(...a),
  createDownloadResumable: (...a: unknown[]) => mockCreateDownload(...a),
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn(async () => ({})),
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    isPaused: (...a: unknown[]) => mockIsPaused(...a),
    drainQueue: jest.fn(() => '[]'),
    syncCachedCategories: jest.fn(),
    setCapturePreferences: jest.fn(),
    triggerBackgroundSync: jest.fn(() => false),
    addListener: jest.fn(() => ({ remove: jest.fn() })),
    cancelUpdateProgressNotification: (...a: unknown[]) => mockCancelNotif(...a),
  },
}));
jest.mock('../services/notifications/alerts/notifications', () => ({
  getInstantDebitAlertsEnabled: (...a: unknown[]) => mockGetInstant(...a),
  getNotificationSoundEnabled: (...a: unknown[]) => mockGetSound(...a),
  fetchNotificationCategories: (...a: unknown[]) => mockFetchCats(...a),
}));
jest.mock('../services/api', () => ({
  getSession: (...a: unknown[]) => mockGetSession(...a),
  invalidateApiCache: jest.fn(),
}));
jest.mock('../services/notifications/capture/notificationCaptureBatch', () => ({
  processCapturedNotificationBatch: (...a: unknown[]) => mockBatch(...a),
}));

import { AppState, Platform } from 'react-native';
import native from '../modules/notification-capture';
import { MIN_APK_BYTES, downloadApkViaFileSystem } from '../services/update/apkJsFallback';
import {
  processCapturedNotifications,
  startCapturePolling,
  syncCategoriesToNative,
} from '../services/notifications/capture/notificationCapture';

const mockNativeObj = native as unknown as Record<string, unknown>;
const mockPlat = Platform as unknown as { OS: string };
const mockAppState = AppState as unknown as { currentState: string };

beforeEach(() => {
  jest.clearAllMocks();
  mockPlat.OS = 'android';
  mockAppState.currentState = 'active';
  mockIsPaused.mockReturnValue(false);
  mockGetInstant.mockResolvedValue(true);
  mockGetSound.mockResolvedValue(true);
  mockFetchCats.mockResolvedValue(undefined);
  mockGetSession.mockResolvedValue(null);
  mockGetInfo.mockResolvedValue({ exists: true, size: MIN_APK_BYTES + 10 });
  mockNativeObj.syncCachedCategories = jest.fn();
  mockNativeObj.triggerBackgroundSync = jest.fn(() => false);
  mockNativeObj.addListener = jest.fn(() => ({ remove: jest.fn() }));
  delete mockNativeObj.showUpdateProgressNotification;
});

describe('apkJsFallback edge branches', () => {
  it('skips Android notif and integrity paths on iOS and swallows cancel errors on Android', async () => {
    mockPlat.OS = 'ios';
    mockCreateDownload.mockImplementationOnce(() => ({
      downloadAsync: async () => ({ status: 200 }),
    }));
    await expect(
      downloadApkViaFileSystem({
        downloadUrl: 'https://example.com/app.apk',
        localFileUri: 'file:///app.apk',
        versionLabel: 'v1.0.0',
        onEmitProgress: jest.fn(),
      })
    ).resolves.toBe('file:///app.apk');
    expect(mockCancelNotif).not.toHaveBeenCalled();

    mockPlat.OS = 'android';
    mockCancelNotif.mockImplementationOnce(() => { throw new Error('cancel fail'); });
    mockCreateDownload.mockImplementationOnce(() => ({
      downloadAsync: async () => ({ status: 200 }),
    }));
    await expect(
      downloadApkViaFileSystem({
        downloadUrl: 'https://example.com/app.apk',
        localFileUri: 'file:///app.apk',
        versionLabel: 'v1.0.0',
        onEmitProgress: jest.fn(),
      })
    ).resolves.toBe('file:///app.apk');
    expect(mockCancelNotif).toHaveBeenCalledTimes(1);
  });

  it('throws HTTP 500 when downloadAsync returns null across all attempts and swallows cancel error', async () => {
    jest.useFakeTimers();
    try {
      mockCancelNotif.mockImplementationOnce(() => { throw new Error('cancel fail'); });
      mockCreateDownload.mockImplementation(() => ({
        downloadAsync: async () => null,
      }));
      const promise = downloadApkViaFileSystem({
        downloadUrl: 'https://example.com/app.apk',
        localFileUri: 'file:///app.apk',
        versionLabel: 'v1.0.0',
        onEmitProgress: jest.fn(),
      });
      const assertion = expect(promise).rejects.toThrow(/HTTP 500/);
      await jest.advanceTimersByTimeAsync(10_000);
      await assertion;
      expect(mockCreateDownload).toHaveBeenCalledTimes(4);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('notificationCapture edge branches', () => {
  it('handles missing native sync bridge, empty slim categories, paused state, and null session', async () => {
    delete mockNativeObj.syncCachedCategories;
    expect(() => syncCategoriesToNative('u1', [{ id: 1, name: 'Food' }])).not.toThrow();

    const syncSpy = jest.fn();
    mockNativeObj.syncCachedCategories = syncSpy;
    syncCategoriesToNative('u1', [{ id: 0, name: 'Bad' }]);
    expect(syncSpy).not.toHaveBeenCalled();

    mockIsPaused.mockReturnValueOnce(true);
    expect(await processCapturedNotifications('u1')).toBe(0);

    mockGetSession.mockResolvedValueOnce(null);
    expect(await processCapturedNotifications()).toBe(0);

    delete mockNativeObj.triggerBackgroundSync;
    await processCapturedNotifications('u1');
    expect(mockBatch).toHaveBeenCalledWith('u1', expect.any(Object));
  });

  it('skips initial polling start in background state and tolerates missing addListener or pref errors', async () => {
    mockAppState.currentState = 'background';
    delete mockNativeObj.addListener;
    const stopBg = startCapturePolling('u1');
    expect(mockFetchCats).not.toHaveBeenCalled();
    stopBg();

    mockAppState.currentState = 'active';
    mockGetSound.mockRejectedValueOnce(new Error('sound fail'));
    mockFetchCats.mockRejectedValueOnce(new Error('cats fail'));
    const stopErr = startCapturePolling('u1');
    await Promise.resolve();
    stopErr();
  });
});
