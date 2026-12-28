/**
 * @file apkJsFallback.test.ts
 * @description Unit tests for Expo FileSystem APK fallback download, EMA speed/ETA progress,
 * 4xx fatal vs 5xx retry backoff, integrity assertions, and Android install intent helpers.
 */

let capturedProgressCb: ((p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void) | null = null;

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { android: { package: 'com.expense.tracker' } } },
}));
jest.mock('expo-file-system/legacy', () => ({
  getContentUriAsync: jest.fn(async (u: string) => `content://${u}`),
  getInfoAsync: jest.fn(),
  createDownloadResumable: jest.fn(
    (
      _url: string,
      _dest: string,
      _opts: unknown,
      cb: (p: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void
    ) => {
      capturedProgressCb = cb;
      return { downloadAsync: jest.fn() };
    }
  ),
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' as string },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    openInstallPermissionSettings: jest.fn(),
    showUpdateProgressNotification: jest.fn(),
    cancelUpdateProgressNotification: jest.fn(),
  },
}));

import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';
import native from '../modules/notification-capture';
import {
  MIN_APK_BYTES,
  assertDownloadedApk,
  downloadApkViaFileSystem,
  launchApkInstaller,
  openInstallPermissionSettings,
} from '../services/update/apkJsFallback';

const mockFs = FileSystem as unknown as {
  getInfoAsync: jest.Mock;
  createDownloadResumable: jest.Mock;
};
const mockIntent = IntentLauncher as unknown as { startActivityAsync: jest.Mock };
const mockPlatform = Platform as unknown as { OS: string };
const mockNative = native as unknown as {
  openInstallPermissionSettings: jest.Mock;
  showUpdateProgressNotification: jest.Mock;
  cancelUpdateProgressNotification: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
  capturedProgressCb = null;
  mockPlatform.OS = 'android';
  mockFs.getInfoAsync.mockResolvedValue({ exists: true, size: MIN_APK_BYTES + 10 });
});

describe('installer & permission helpers', () => {
  it('launches Android installer intent and handles permission settings fallback', async () => {
    await launchApkInstaller('file:///app.apk');
    expect(mockIntent.startActivityAsync).toHaveBeenCalledWith(
      'android.intent.action.VIEW',
      expect.objectContaining({ type: 'application/vnd.android.package-archive' })
    );

    mockNative.openInstallPermissionSettings.mockReturnValueOnce(true);
    await openInstallPermissionSettings();
    expect(mockIntent.startActivityAsync).toHaveBeenCalledTimes(1);

    mockNative.openInstallPermissionSettings.mockImplementationOnce(() => {
      throw new Error('err');
    });
    await openInstallPermissionSettings();
    expect(mockIntent.startActivityAsync).toHaveBeenLastCalledWith(
      'android.settings.MANAGE_UNKNOWN_APP_SOURCES',
      { data: 'package:com.expense.tracker' }
    );

    mockPlatform.OS = 'ios';
    await openInstallPermissionSettings();
    expect(mockIntent.startActivityAsync).toHaveBeenCalledTimes(2);
  });

  it('asserts downloaded APK existence, minimum size, and expected byte count', async () => {
    await expect(assertDownloadedApk('file:///a.apk', MIN_APK_BYTES + 10)).resolves.toBeUndefined();
    mockFs.getInfoAsync.mockResolvedValueOnce({ exists: false });
    await expect(assertDownloadedApk('file:///a.apk')).rejects.toThrow(/incomplete/i);
    mockFs.getInfoAsync.mockResolvedValueOnce({ exists: true, size: MIN_APK_BYTES + 1 });
    await expect(assertDownloadedApk('file:///a.apk', MIN_APK_BYTES + 50)).rejects.toThrow(/did not finish/i);
  });
});

describe('downloadApkViaFileSystem', () => {
  it('computes EMA speed/ETA progress, updates notification, and verifies file', async () => {
    let now = 1000;
    const nowSpy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    mockFs.createDownloadResumable.mockImplementationOnce((_u, _d, _o, cb) => ({
      downloadAsync: async () => {
        now = 1300;
        cb({ totalBytesWritten: 500_000, totalBytesExpectedToWrite: 2_000_000 });
        now = 2200;
        cb({ totalBytesWritten: 500_000, totalBytesExpectedToWrite: 2_000_000 });
        now = 2600;
        cb({ totalBytesWritten: 2_000_000, totalBytesExpectedToWrite: 2_000_000 });
        return { status: 200 };
      },
    }));
    const onEmit = jest.fn();
    mockFs.getInfoAsync.mockResolvedValueOnce({ exists: true, size: 2_000_000 });
    const uri = await downloadApkViaFileSystem({
      downloadUrl: 'https://example.com/a.apk',
      localFileUri: 'file:///a.apk',
      expectedBytes: 2_000_000,
      versionLabel: '1.0.0',
      onEmitProgress: onEmit,
    });
    expect(uri).toBe('file:///a.apk');
    expect(onEmit).toHaveBeenCalledTimes(3);
    expect(mockNative.cancelUpdateProgressNotification).toHaveBeenCalledTimes(1);
    nowSpy.mockRestore();
  });

  it('aborts immediately on 4xx fatal HTTP errors', async () => {
    mockFs.createDownloadResumable.mockReturnValueOnce({
      downloadAsync: async () => ({ status: 404 }),
    });
    await expect(
      downloadApkViaFileSystem({
        downloadUrl: 'https://example.com/missing.apk',
        localFileUri: 'file:///m.apk',
        versionLabel: '1.0.0',
        onEmitProgress: jest.fn(),
      })
    ).rejects.toThrow(/HTTP 404/);
    expect(mockNative.cancelUpdateProgressNotification).toHaveBeenCalledTimes(1);
  });

  it('retries once on 5xx status before succeeding', async () => {
    jest.useFakeTimers();
    mockFs.createDownloadResumable
      .mockReturnValueOnce({ downloadAsync: async () => ({ status: 500 }) })
      .mockReturnValueOnce({ downloadAsync: async () => ({ status: 200 }) });

    const promise = downloadApkViaFileSystem({
      downloadUrl: 'https://example.com/r.apk',
      localFileUri: 'file:///r.apk',
      versionLabel: '1.0.0',
      onEmitProgress: jest.fn(),
    });
    await jest.runAllTimersAsync();
    await expect(promise).resolves.toBe('file:///r.apk');
    expect(mockFs.createDownloadResumable).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });
});
