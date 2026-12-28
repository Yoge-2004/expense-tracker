/**
 * @file apkDownloader.test.ts
 * @description Unit tests for APK warm-up, existing APK detection, native & JS fallback
 * downloads, deduplication, progress fan-out, and Android installer bridge.
 */

const mockListeners: Record<string, (ev: Record<string, unknown>) => void> = {};

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
}));
jest.mock('react-native', () => {
  const mockPlat = {
    OS: 'android' as string,
    select: (obj: Record<string, unknown>) => obj[mockPlat.OS] ?? obj.default,
  };
  return { Platform: mockPlat, Linking: { openURL: jest.fn() } };
});
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  documentDirectory: 'file:///docs/',
  getInfoAsync: jest.fn(),
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    warmUpUpdateDownload: jest.fn(),
    isApkDownloadActive: jest.fn(),
    checkExistingApk: jest.fn(),
    startApkDownload: jest.fn(),
    installApk: jest.fn(),
    addListener: jest.fn((event: string, cb: (ev: Record<string, unknown>) => void) => {
      mockListeners[event] = cb;
      return { remove: jest.fn() };
    }),
  },
}));
jest.mock('../services/update/apkJsFallback', () => ({
  MIN_APK_BYTES: 1024,
  assertDownloadedApk: jest.fn(),
  downloadApkViaFileSystem: jest.fn(),
  launchApkInstaller: jest.fn(),
  openInstallPermissionSettings: jest.fn(),
}));

import * as FileSystem from 'expo-file-system/legacy';
import { Linking, Platform } from 'react-native';
import native from '../modules/notification-capture';
import * as apkFallback from '../services/update/apkJsFallback';
import {
  addDownloadProgressListener,
  checkExistingCompleteApk,
  downloadAndInstallApk,
  downloadUpdateApk,
  installDownloadedApk,
  isUpdateDownloadActive,
  warmUpDownload,
} from '../services/update/apkDownloader';

const mockPlatform = Platform as unknown as { OS: string };
const mockLinking = Linking as unknown as { openURL: jest.Mock };
const mockFileSystem = FileSystem as unknown as { getInfoAsync: jest.Mock };
const mockNative = native as unknown as {
  warmUpUpdateDownload: jest.Mock;
  isApkDownloadActive: jest.Mock;
  checkExistingApk: jest.Mock;
  startApkDownload: jest.Mock;
  installApk: jest.Mock | undefined;
};
const mockFallback = apkFallback as unknown as {
  assertDownloadedApk: jest.Mock;
  downloadApkViaFileSystem: jest.Mock;
  launchApkInstaller: jest.Mock;
};

const TRUSTED_URL =
  'https://github.com/Yoge-2004/expense-tracker/releases/download/v1.0.0/app.apk';
const OTHER_URL =
  'https://github.com/Yoge-2004/expense-tracker/releases/download/v1.0.1/app.apk';

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  Object.keys(mockListeners).forEach((k) => delete mockListeners[k]);
  global.fetch = jest.fn().mockResolvedValue({ ok: true }) as unknown as typeof fetch;
  mockNative.checkExistingApk.mockReturnValue(null);
  mockNative.isApkDownloadActive.mockReturnValue(false);
  mockFileSystem.getInfoAsync.mockResolvedValue({ exists: false });
});

describe('warmUpDownload', () => {
  it('ignores empty URLs and uses native Android warm-up when available', () => {
    warmUpDownload('');
    expect(mockNative.warmUpUpdateDownload).not.toHaveBeenCalled();
    warmUpDownload(TRUSTED_URL);
    expect(mockNative.warmUpUpdateDownload).toHaveBeenCalledWith(TRUSTED_URL);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('falls back to JS range fetch if native warm-up throws or on iOS', () => {
    mockNative.warmUpUpdateDownload.mockImplementationOnce(() => {
      throw new Error('fail');
    });
    warmUpDownload(TRUSTED_URL);
    expect(global.fetch).toHaveBeenCalledWith(
      TRUSTED_URL,
      expect.objectContaining({ headers: { Range: 'bytes=0-0' } })
    );
  });
});

describe('checkExistingCompleteApk & isUpdateDownloadActive', () => {
  it('returns native cached APK path when found', async () => {
    mockNative.checkExistingApk.mockReturnValueOnce('file:///native.apk');
    expect(await checkExistingCompleteApk(2048)).toBe('file:///native.apk');
  });

  it('falls back to FileSystem check with size match, mismatch, and error handling', async () => {
    mockNative.checkExistingApk.mockImplementationOnce(() => {
      throw new Error('err');
    });
    mockFileSystem.getInfoAsync.mockResolvedValueOnce({ exists: true, size: 2048 });
    expect(await checkExistingCompleteApk(2048)).toBe('file:///cache/expense-tracker-update.apk');
    mockFileSystem.getInfoAsync.mockResolvedValueOnce({ exists: true, size: 4096 });
    expect(await checkExistingCompleteApk(2048)).toBeNull();
    mockFileSystem.getInfoAsync.mockResolvedValueOnce({ exists: true, size: 500 });
    expect(await checkExistingCompleteApk(2048)).toBeNull();
    mockFileSystem.getInfoAsync.mockRejectedValueOnce(new Error('fs err'));
    expect(await checkExistingCompleteApk()).toBeNull();
  });

  it('checks active download flag on native module', () => {
    mockNative.isApkDownloadActive.mockReturnValueOnce(true);
    expect(isUpdateDownloadActive()).toBe(true);
    mockNative.isApkDownloadActive.mockImplementationOnce(() => {
      throw new Error('err');
    });
    expect(isUpdateDownloadActive()).toBe(false);
  });
});

describe('downloadUpdateApk', () => {
  it('rejects untrusted URLs', async () => {
    await expect(downloadUpdateApk('https://evil.example.com/app.apk')).rejects.toThrow(
      /untrusted/i
    );
  });

  it('returns immediately when verified APK already exists', async () => {
    const listener = jest.fn();
    const unsub = addDownloadProgressListener(listener);
    mockNative.checkExistingApk.mockReturnValueOnce('file:///cached.apk');
    const uri = await downloadUpdateApk(TRUSTED_URL, undefined, 4096);
    expect(uri).toBe('file:///cached.apk');
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ percent: 100, stage: 'ready' }));
    unsub();
  });

  it('completes native Android download, deduplicates concurrent calls, and broadcasts progress', async () => {
    const onProgress = jest.fn();
    mockNative.startApkDownload.mockImplementationOnce(() => {
      mockListeners.onUpdateDownloadProgress({
        downloadedBytes: 50,
        totalBytes: 100,
        percent: 50,
        bytesPerSecond: 1024,
        etaSeconds: 2,
        stage: 'downloading',
      });
      queueMicrotask(() => {
        expect(isUpdateDownloadActive(TRUSTED_URL)).toBe(true);
        expect(isUpdateDownloadActive(OTHER_URL)).toBe(false);
        mockListeners.onUpdateDownloadComplete({ fileUri: 'file:///done.apk' });
      });
    });
    const p1 = downloadUpdateApk(TRUSTED_URL, onProgress, 100, '1.0.0');
    const p2 = downloadUpdateApk(TRUSTED_URL, jest.fn(), 100, '1.0.0');
    const [u1, u2] = await Promise.all([p1, p2]);
    expect(u1).toBe('file:///done.apk');
    expect(u2).toBe('file:///done.apk');
    expect(mockNative.startApkDownload).toHaveBeenCalledTimes(1);
    expect(onProgress).toHaveBeenCalledWith(
      expect.objectContaining({ percent: 50, bytesPerSecond: 1024, etaSeconds: 2, stage: 'downloading' })
    );
  });

  it('rejects on native download error event, empty message fallback, or start exception', async () => {
    mockNative.startApkDownload.mockImplementationOnce(() => {
      mockListeners.onUpdateDownloadError({ message: 'Disk full' });
    });
    await expect(downloadUpdateApk(TRUSTED_URL)).rejects.toThrow('Disk full');
    mockNative.startApkDownload.mockImplementationOnce(() => {
      mockListeners.onUpdateDownloadError({});
    });
    await expect(downloadUpdateApk(TRUSTED_URL)).rejects.toThrow(/download did not finish/i);
    mockNative.startApkDownload.mockImplementationOnce(() => {
      throw new Error('Bridge crash');
    });
    await expect(downloadUpdateApk(TRUSTED_URL)).rejects.toThrow('Bridge crash');
  });

  it('uses JS FileSystem fallback on non-Android platforms', async () => {
    mockPlatform.OS = 'ios';
    mockFallback.downloadApkViaFileSystem.mockResolvedValueOnce('file:///js.apk');
    expect(await downloadUpdateApk(TRUSTED_URL)).toBe('file:///js.apk');
  });
});

describe('installDownloadedApk & downloadAndInstallApk', () => {
  it('handles native install success, permission_required error, and non-Android noop', async () => {
    mockNative.installApk!.mockReturnValueOnce('launched');
    expect(await installDownloadedApk('file:///a.apk', 100)).toBe('launched');
    mockNative.installApk!.mockReturnValueOnce('permission_required');
    await expect(installDownloadedApk('file:///a.apk')).rejects.toThrow(/Allow from this source/i);
    mockPlatform.OS = 'ios';
    expect(await installDownloadedApk('file:///a.apk')).toBe('launched');
  });

  it('falls back to assertDownloadedApk + launchApkInstaller when native installApk is missing', async () => {
    const orig = mockNative.installApk;
    mockNative.installApk = undefined;
    expect(await installDownloadedApk('file:///a.apk', 100)).toBe('launched');
    expect(mockFallback.assertDownloadedApk).toHaveBeenCalledWith('file:///a.apk', 100);
    expect(mockFallback.launchApkInstaller).toHaveBeenCalledWith('file:///a.apk');
    mockNative.installApk = orig;
  });

  it('launches installer on Android and opens URL on iOS in downloadAndInstallApk', async () => {
    mockNative.checkExistingApk.mockReturnValueOnce('file:///a.apk');
    await downloadAndInstallApk(TRUSTED_URL);
    expect(mockFallback.launchApkInstaller).toHaveBeenCalledWith('file:///a.apk');
    mockPlatform.OS = 'ios';
    mockFallback.downloadApkViaFileSystem.mockResolvedValueOnce('file:///ios.apk');
    await downloadAndInstallApk(TRUSTED_URL);
    expect(mockLinking.openURL).toHaveBeenCalledWith(TRUSTED_URL);
  });
});
