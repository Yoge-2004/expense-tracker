/**
 * @file autoUpdateConfig.test.ts
 * @description Unit tests for auto-update config persistence, install onboarding,
 * native Android daemon synchronization, and native update event subscriptions.
 */

const mockListeners: Record<string, (ev: Record<string, unknown>) => void> = {};
const mockRemoveFns: jest.Mock[] = [];

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(), setItem: jest.fn() } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
jest.mock('react-native', () => {
  const mockPlat = {
    OS: 'android' as string,
    select: (obj: Record<string, unknown>) => obj[mockPlat.OS] ?? obj.default,
  };
  return { Platform: mockPlat };
});
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    canRequestPackageInstalls: jest.fn(),
    setAutoUpdateConfig: jest.fn(),
    refreshReadyNotification: jest.fn(),
    cancelApkDownload: jest.fn(),
    addListener: jest.fn((event: string, cb: (ev: Record<string, unknown>) => void) => {
      mockListeners[event] = cb;
      const remove = jest.fn();
      mockRemoveFns.push(remove);
      return { remove };
    }),
  },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import native from '../modules/notification-capture';
import {
  canRequestPackageInstalls,
  cancelActiveUpdateDownload,
  getAutoUpdateConfig,
  getInitialInstallOnboardingDone,
  refreshReadyInstallNotification,
  setAutoUpdateConfig,
  setInitialInstallOnboardingDone,
  subscribeNativeAutoUpdateEvents,
  syncNativeAutoUpdateDaemon,
} from '../services/update/autoUpdateConfig';
import { CURRENT_APP_VERSION, DEFAULT_AUTO_UPDATE_CONFIG } from '../services/update/releaseMetadata';

const mockAsyncStorage = AsyncStorage as unknown as { getItem: jest.Mock; setItem: jest.Mock };
const mockPlatform = Platform as unknown as { OS: string };
const mockNative = native as unknown as {
  canRequestPackageInstalls: jest.Mock | undefined;
  setAutoUpdateConfig: jest.Mock;
  refreshReadyNotification: jest.Mock;
  cancelApkDownload: jest.Mock;
  addListener: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  mockRemoveFns.length = 0;
  Object.keys(mockListeners).forEach((k) => delete mockListeners[k]);
});

describe('canRequestPackageInstalls', () => {
  it('returns true on non-Android platforms', () => {
    mockPlatform.OS = 'ios';
    expect(canRequestPackageInstalls()).toBe(true);
    expect(mockNative.canRequestPackageInstalls).not.toHaveBeenCalled();
  });

  it('delegates to native module on Android and handles errors', () => {
    mockNative.canRequestPackageInstalls!.mockReturnValueOnce(false);
    expect(canRequestPackageInstalls()).toBe(false);
    mockNative.canRequestPackageInstalls!.mockReturnValueOnce(true);
    expect(canRequestPackageInstalls()).toBe(true);
    mockNative.canRequestPackageInstalls!.mockImplementationOnce(() => {
      throw new Error('bridge error');
    });
    expect(canRequestPackageInstalls()).toBe(true);
  });

  it('defaults to true when native method is absent', () => {
    const original = mockNative.canRequestPackageInstalls;
    mockNative.canRequestPackageInstalls = undefined;
    expect(canRequestPackageInstalls()).toBe(true);
    mockNative.canRequestPackageInstalls = original;
  });
});

describe('install onboarding persistence', () => {
  it('reads onboarding flag and falls back to false on error', async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce('true');
    expect(await getInitialInstallOnboardingDone()).toBe(true);
    mockAsyncStorage.getItem.mockResolvedValueOnce('false');
    expect(await getInitialInstallOnboardingDone()).toBe(false);
    mockAsyncStorage.getItem.mockRejectedValueOnce(new Error('storage fail'));
    expect(await getInitialInstallOnboardingDone()).toBe(false);
  });

  it('writes onboarding flag and swallows storage errors', async () => {
    mockAsyncStorage.setItem.mockResolvedValueOnce(undefined);
    await setInitialInstallOnboardingDone();
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
      '@expense_tracker/install_perm_onboarding_v1',
      'true'
    );
    mockAsyncStorage.setItem.mockResolvedValueOnce(undefined);
    await setInitialInstallOnboardingDone(false);
    expect(mockAsyncStorage.setItem).toHaveBeenCalledWith(
      '@expense_tracker/install_perm_onboarding_v1',
      'false'
    );
    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(setInitialInstallOnboardingDone(true)).resolves.toBeUndefined();
  });
});

describe('auto-update config persistence & native sync', () => {
  it('returns defaults for missing, malformed, or invalid values', async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce(null);
    expect(await getAutoUpdateConfig()).toEqual(DEFAULT_AUTO_UPDATE_CONFIG);
    mockAsyncStorage.getItem.mockResolvedValueOnce('not-json');
    expect(await getAutoUpdateConfig()).toEqual(DEFAULT_AUTO_UPDATE_CONFIG);
    mockAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({ enabled: 'yes', wifiOnly: 1, intervalMinutes: 2 })
    );
    expect(await getAutoUpdateConfig()).toEqual(DEFAULT_AUTO_UPDATE_CONFIG);
  });

  it('reads valid persisted config values', async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({ enabled: false, wifiOnly: true, intervalMinutes: 30 })
    );
    expect(await getAutoUpdateConfig()).toEqual({
      enabled: false,
      wifiOnly: true,
      intervalMinutes: 30,
    });
  });

  it('merges, saves, and syncs native daemon via setAutoUpdateConfig', async () => {
    mockAsyncStorage.getItem.mockResolvedValueOnce(
      JSON.stringify({ enabled: true, wifiOnly: true, intervalMinutes: 60 })
    );
    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('write err'));
    const merged = await setAutoUpdateConfig({ wifiOnly: false });
    expect(merged).toEqual({ enabled: true, wifiOnly: false, intervalMinutes: 60 });
    expect(mockNative.setAutoUpdateConfig).toHaveBeenCalledWith(
      true,
      false,
      60,
      CURRENT_APP_VERSION
    );
  });

  it('no-ops native helpers on iOS and swallows native exceptions', () => {
    mockPlatform.OS = 'ios';
    syncNativeAutoUpdateDaemon(DEFAULT_AUTO_UPDATE_CONFIG);
    refreshReadyInstallNotification('1.0.0', 100);
    cancelActiveUpdateDownload();
    expect(mockNative.setAutoUpdateConfig).not.toHaveBeenCalled();

    mockPlatform.OS = 'android';
    mockNative.setAutoUpdateConfig.mockImplementationOnce(() => {
      throw new Error('err');
    });
    mockNative.refreshReadyNotification.mockImplementationOnce(() => {
      throw new Error('err');
    });
    mockNative.cancelApkDownload.mockImplementationOnce(() => {
      throw new Error('err');
    });
    expect(() => syncNativeAutoUpdateDaemon(DEFAULT_AUTO_UPDATE_CONFIG)).not.toThrow();
    expect(() => refreshReadyInstallNotification('', null)).not.toThrow();
    expect(mockNative.refreshReadyNotification).toHaveBeenCalledWith('Latest', 0);
    expect(() => cancelActiveUpdateDownload()).not.toThrow();
  });
});

describe('subscribeNativeAutoUpdateEvents', () => {
  it('returns noop unsubscribe on non-Android', () => {
    mockPlatform.OS = 'ios';
    const unsub = subscribeNativeAutoUpdateEvents({ onProgress: jest.fn() });
    expect(() => unsub()).not.toThrow();
    expect(mockNative.addListener).not.toHaveBeenCalled();
  });

  it('dispatches all four event types and cleans up listeners', () => {
    const onProgress = jest.fn();
    const onComplete = jest.fn();
    const onError = jest.fn();
    const onAutoUpdateFound = jest.fn();

    const unsub = subscribeNativeAutoUpdateEvents({
      onProgress,
      onComplete,
      onError,
      onAutoUpdateFound,
    });
    mockListeners.onUpdateDownloadProgress({
      downloadedBytes: 50,
      totalBytes: 100,
      percent: 50,
      bytesPerSecond: 10,
      etaSeconds: 5,
      stage: 'downloading',
    });
    mockListeners.onUpdateDownloadProgress({ etaSeconds: -1 });
    expect(onProgress).toHaveBeenNthCalledWith(1, {
      downloadedBytes: 50,
      totalBytes: 100,
      percent: 50,
      bytesPerSecond: 10,
      etaSeconds: 5,
      stage: 'downloading',
    });
    expect(onProgress).toHaveBeenNthCalledWith(2, {
      downloadedBytes: 0,
      totalBytes: 0,
      percent: 0,
      bytesPerSecond: null,
      etaSeconds: null,
      stage: undefined,
    });
    mockListeners.onUpdateDownloadComplete({ fileUri: 123 });
    mockListeners.onUpdateDownloadComplete({ fileUri: 'file:///app.apk' });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith('file:///app.apk', '');
    mockListeners.onUpdateDownloadError({});
    expect(onError).toHaveBeenCalledWith('Download did not finish.');
    mockListeners.onAutoUpdateFound({ releaseJson: '{bad' });
    mockListeners.onAutoUpdateFound({
      releaseJson: JSON.stringify({ tag_name: 'v99.0.0', assets: [] }),
    });
    mockListeners.onAutoUpdateFound({
      releaseJson: JSON.stringify({ tag_name: `v${CURRENT_APP_VERSION}`, assets: [] }),
    });
    expect(onAutoUpdateFound).toHaveBeenCalledTimes(1);
    unsub();
    expect(mockRemoveFns).toHaveLength(4);
    mockRemoveFns.forEach((fn) => expect(fn).toHaveBeenCalledTimes(1));
  });
});
