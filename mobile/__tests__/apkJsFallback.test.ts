/**
 * @file apkJsFallback.test.ts
 * @description Unit tests for Expo FileSystem APK fallback downloading, EMA progress/ETA,
 * progress notification throttling, integrity assertions, and Android installer intents.
 */

const mockGetContentUri = jest.fn();
const mockGetInfo = jest.fn();
const mockCreateDownload = jest.fn();
const mockStartActivity = jest.fn();
const mockShowNotif = jest.fn();
const mockCancelNotif = jest.fn();
const mockOpenInstallSettings = jest.fn();

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { android: { package: 'com.yoge.expensetracker' } } },
}));
jest.mock('expo-file-system/legacy', () => ({
  getContentUriAsync: (...a: unknown[]) => mockGetContentUri(...a),
  getInfoAsync: (...a: unknown[]) => mockGetInfo(...a),
  createDownloadResumable: (...a: unknown[]) => mockCreateDownload(...a),
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: (...a: unknown[]) => mockStartActivity(...a),
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    showUpdateProgressNotification: (...a: unknown[]) => mockShowNotif(...a),
    cancelUpdateProgressNotification: (...a: unknown[]) => mockCancelNotif(...a),
    openInstallPermissionSettings: (...a: unknown[]) => mockOpenInstallSettings(...a),
  },
}));

import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  MIN_APK_BYTES,
  assertDownloadedApk,
  downloadApkViaFileSystem,
  launchApkInstaller,
  openInstallPermissionSettings,
} from '../services/update/apkJsFallback';

const mockPlat = Platform as unknown as { OS: string };

beforeEach(() => {
  jest.clearAllMocks();
  mockPlat.OS = 'android';
  (Constants as unknown as { expoConfig: { android?: { package?: string } } }).expoConfig.android = {
    package: 'com.yoge.expensetracker',
  };
  mockGetContentUri.mockResolvedValue('content://app.apk');
  mockGetInfo.mockResolvedValue({ exists: true, size: MIN_APK_BYTES + 100 });
  mockStartActivity.mockResolvedValue({});
  mockOpenInstallSettings.mockReturnValue(false);
});

describe('installer & integrity helpers', () => {
  it('launches Android package installer and falls back for unknown-app-sources settings', async () => {
    await launchApkInstaller('file:///app.apk');
    expect(mockStartActivity).toHaveBeenCalledWith('android.intent.action.VIEW', expect.objectContaining({ data: 'content://app.apk' }));

    mockOpenInstallSettings.mockReturnValueOnce(true);
    await openInstallPermissionSettings();
    expect(mockStartActivity).toHaveBeenCalledTimes(1);

    mockOpenInstallSettings.mockImplementationOnce(() => { throw new Error('bridge fail'); });
    await openInstallPermissionSettings();
    expect(mockStartActivity).toHaveBeenLastCalledWith('android.settings.MANAGE_UNKNOWN_APP_SOURCES', {
      data: 'package:com.yoge.expensetracker',
    });

    (Constants as unknown as { expoConfig: { android?: { package?: string } } }).expoConfig.android = {};
    await openInstallPermissionSettings();
    expect(mockStartActivity).toHaveBeenCalledTimes(2);

    mockPlat.OS = 'ios';
    await openInstallPermissionSettings();
    expect(mockStartActivity).toHaveBeenCalledTimes(2);
  });

  it('asserts downloaded APK existence, minimum size, and expected byte count', async () => {
    mockGetInfo.mockResolvedValueOnce({ exists: false });
    await expect(assertDownloadedApk('file:///a.apk')).rejects.toThrow(/incomplete/i);

    mockGetInfo.mockResolvedValueOnce({ exists: true, size: 100 });
    await expect(assertDownloadedApk('file:///a.apk')).rejects.toThrow(/incomplete/i);

    mockGetInfo.mockResolvedValueOnce({ exists: true, size: MIN_APK_BYTES + 10 });
    await expect(assertDownloadedApk('file:///a.apk', MIN_APK_BYTES + 50)).rejects.toThrow(/did not finish/i);

    mockGetInfo.mockResolvedValueOnce({ exists: true, size: MIN_APK_BYTES + 10 });
    await expect(assertDownloadedApk('file:///a.apk', MIN_APK_BYTES + 10)).resolves.toBeUndefined();
  });
});

describe('downloadApkViaFileSystem', () => {
  it('computes EMA progress/ETA, throttles notifications, swallows notif errors, and succeeds', async () => {
    const nowSpy = jest.spyOn(Date, 'now');
    let now = 1000;
    nowSpy.mockImplementation(() => now);
    mockShowNotif.mockImplementationOnce(() => { throw new Error('notif fail'); });
    const onEmit = jest.fn();
    mockCreateDownload.mockImplementationOnce((_u, _f, _o, onProgress) => ({
      downloadAsync: async () => {
        now = 1300;
        onProgress({ totalBytesWritten: 500_000, totalBytesExpectedToWrite: MIN_APK_BYTES + 100 });
        now = 1400; // throttled notif (<700ms and <2% delta)
        onProgress({ totalBytesWritten: 505_000, totalBytesExpectedToWrite: 0 });
        now = 2300; // stalled EMA decay branch (delta<=0 && dt>=750)
        onProgress({ totalBytesWritten: 505_000, totalBytesExpectedToWrite: MIN_APK_BYTES + 100 });
        now = 2800; // normal EMA update + completion
        onProgress({ totalBytesWritten: MIN_APK_BYTES + 100, totalBytesExpectedToWrite: MIN_APK_BYTES + 100 });
        return { status: 200 };
      },
    }));

    const out = await downloadApkViaFileSystem({
      downloadUrl: 'https://example.com/app.apk',
      localFileUri: 'file:///app.apk',
      expectedBytes: MIN_APK_BYTES + 100,
      versionLabel: 'v1.2.3',
      onEmitProgress: onEmit,
    });
    expect(out).toBe('file:///app.apk');
    expect(onEmit).toHaveBeenCalledTimes(4);
    expect(mockCancelNotif).toHaveBeenCalled();
    nowSpy.mockRestore();
  });

  it('aborts immediately on HTTP 404 without retrying', async () => {
    mockCreateDownload.mockImplementationOnce(() => ({
      downloadAsync: async () => ({ status: 404 }),
    }));
    await expect(
      downloadApkViaFileSystem({
        downloadUrl: 'https://example.com/missing.apk',
        localFileUri: 'file:///app.apk',
        versionLabel: 'v1.2.3',
        onEmitProgress: jest.fn(),
      })
    ).rejects.toThrow(/HTTP 404/);
    expect(mockCreateDownload).toHaveBeenCalledTimes(1);
    expect(mockCancelNotif).toHaveBeenCalled();
  });

  it('retries HTTP 500 with backoff and succeeds on the second attempt', async () => {
    jest.useFakeTimers();
    try {
      mockCreateDownload
        .mockImplementationOnce(() => ({ downloadAsync: async () => ({ status: 500 }) }))
        .mockImplementationOnce(() => ({ downloadAsync: async () => ({ status: 200 }) }));
      const promise = downloadApkViaFileSystem({
        downloadUrl: 'https://example.com/app.apk',
        localFileUri: 'file:///app.apk',
        versionLabel: 'v1.2.3',
        onEmitProgress: jest.fn(),
      });
      await jest.advanceTimersByTimeAsync(700);
      await expect(promise).resolves.toBe('file:///app.apk');
      expect(mockCreateDownload).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
});
