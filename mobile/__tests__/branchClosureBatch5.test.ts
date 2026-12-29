/**
 * @file branchClosureBatch5.test.ts
 * @description Batch 5 branch and statement closures targeting:
 * - services/update/releaseMetadata.ts
 * - services/update/apkJsFallback.ts
 * - services/notifications/capture/notificationCaptureBatch.ts
 */
var mockState = {
  os: 'android' as 'android' | 'ios',
  getThrow: false,
  setThrow: false,
  storage: new Map<string, string>(),
  expoConfig: { version: undefined as string | undefined, android: { package: 'com.expense.tracker' } as { package?: string } },
};
jest.mock('react-native', () => ({
  Platform: { get OS() { return mockState.os; } },
  DeviceEventEmitter: { emit: jest.fn() },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k: string) =>
      mockState.getThrow ? Promise.reject(new Error('read-err')) : Promise.resolve(mockState.storage.get(k) ?? null)
    ),
    setItem: jest.fn((k: string, v: string) => {
      if (mockState.setThrow) return Promise.reject(new Error('write-err'));
      mockState.storage.set(k, v);
      return Promise.resolve();
    }),
  },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { get expoConfig() { return mockState?.expoConfig; } },
}));
jest.mock('expo-file-system/legacy', () => ({
  getContentUriAsync: jest.fn().mockResolvedValue('content://apk'),
  getInfoAsync: jest.fn(),
  createDownloadResumable: jest.fn(),
}));
jest.mock('expo-intent-launcher', () => ({
  startActivityAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    openInstallPermissionSettings: jest.fn(),
    showUpdateProgressNotification: jest.fn(),
    cancelUpdateProgressNotification: jest.fn(),
    peekQueue: jest.fn(),
    removeQueueKeys: jest.fn(),
    drainQueue: jest.fn(),
    markQueueItemSeen: jest.fn(),
  },
}));
jest.mock('../services/notifications/alerts/notifications', () => ({
  processIncomingFinancialMessage: jest.fn(),
  fetchNotificationCategories: jest.fn().mockResolvedValue([{ id: 1, name: 'Food' }]),
  notifyCapturedBatchSummary: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../services/api', () => ({ invalidateApiCache: jest.fn() }));
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import native from '../modules/notification-capture';
import {
  notifyCapturedBatchSummary,
  processIncomingFinancialMessage,
} from '../services/notifications/alerts/notifications';
import {
  FALLBACK_RELEASES_URL, formatDownloadEta, formatDownloadSpeed, formatReleaseNotes,
  isNewerVersion, isTrustedGitHubUpdateUrl, loadCachedUpdate, releaseInfoFromGitHub,
  saveCachedUpdate, softWrapLongWords, summariseReleaseNotes, UPDATE_CACHE_KEY, withCurrentVersion,
} from '../services/update/releaseMetadata';
import {
  assertDownloadedApk, downloadApkViaFileSystem, launchApkInstaller, MIN_APK_BYTES, openInstallPermissionSettings,
} from '../services/update/apkJsFallback';
import { processCapturedNotificationBatch } from '../services/notifications/capture/notificationCaptureBatch';
const mNative = native as unknown as Record<string, jest.Mock | undefined>;
const mProcess = processIncomingFinancialMessage as jest.Mock;
const mSummary = notifyCapturedBatchSummary as jest.Mock;
describe('Batch 5 branch closures', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.storage.clear();
    mockState.getThrow = false;
    mockState.setThrow = false;
    mockState.os = 'android';
    mockState.expoConfig.android = { package: 'com.expense.tracker' };
  });
  it('covers releaseMetadata URL trust, formatters, semver, mapping, cache errors, and note wrapping', async () => {
    expect(isTrustedGitHubUpdateUrl(null)).toBe(false);
    expect(isTrustedGitHubUpdateUrl('not-a-url')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('http://github.com/a')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('https://u:p@github.com/a')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('https://evil.com/a.apk')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('https://objects.githubusercontent.com/a.apk')).toBe(true);
    expect(formatDownloadSpeed(null)).toBe('');
    expect(formatDownloadSpeed(-5)).toBe('');
    expect(formatDownloadSpeed(500)).toBe('500 B/s');
    expect(formatDownloadSpeed(2048)).toBe('2 KB/s');
    expect(formatDownloadSpeed(2 * 1024 * 1024)).toBe('2.0 MB/s');
    expect(formatDownloadEta(null)).toBe('');
    expect(formatDownloadEta(0)).toBe('');
    expect(formatDownloadEta(45)).toBe('~45s left');
    expect(formatDownloadEta(125)).toBe('~2m 5s left');
    expect(isNewerVersion('1.0.0', '2.0.0')).toBe(true);
    expect(isNewerVersion('2.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('1.1.0', '1.2.0')).toBe(true);
    expect(isNewerVersion('1.2.0', '1.1.0')).toBe(false);
    expect(isNewerVersion('v1.2.3', 'v1.2.4')).toBe(true);
    expect(isNewerVersion('abc', 'def')).toBe(false);
    const empty = releaseInfoFromGitHub(null, '1.0.0');
    expect(empty.hasUpdate).toBe(false);
    expect(empty.releaseUrl).toBe(FALLBACK_RELEASES_URL);
    expect(empty.apkDownloadUrl).toBeNull();
    const draft = releaseInfoFromGitHub(
      { tag_name: 'v2.0.0', draft: true, html_url: 'https://github.com/a', assets: [{ name: 'notes.txt' }] },
      '1.0.0'
    );
    expect(draft.hasUpdate).toBe(false);
    expect(draft.apkName).toBe('expense-tracker.apk');
    expect(withCurrentVersion({ ...empty, checkFailed: true, latestVersion: 'v9.0.0' }, '1.0.0').hasUpdate).toBe(false);
    expect(withCurrentVersion({ ...empty, latestVersion: '' }, '1.0.0').hasUpdate).toBe(false);
    expect(await loadCachedUpdate()).toBeNull();
    mockState.storage.set(UPDATE_CACHE_KEY, JSON.stringify({ nope: 1 }));
    expect(await loadCachedUpdate()).toBeNull();
    mockState.getThrow = true;
    expect(await loadCachedUpdate()).toBeNull();
    mockState.setThrow = true;
    await expect(saveCachedUpdate(empty)).resolves.toBeUndefined();
    expect(summariseReleaseNotes('')).toBe('');
    expect(formatReleaseNotes('## Title\n- [link](https://x.com) **bold**\n\n')).toContain('\u2022 link bold');
    expect(softWrapLongWords('')).toBe('');
    expect(softWrapLongWords('https://example.com/a/b/c/d/e/f/g/h/i/j/k/l/m/n/o')).toContain('\u200B');
  });
  it('covers apkJsFallback permissions, integrity checks, EMA sampling, retries, and fatal HTTP errors', async () => {
    await launchApkInstaller('file:///a.apk');
    expect(IntentLauncher.startActivityAsync).toHaveBeenCalledTimes(1);
    mockState.os = 'ios';
    await openInstallPermissionSettings();
    mockState.os = 'android';
    mNative.openInstallPermissionSettings!.mockReturnValueOnce(true);
    await openInstallPermissionSettings();
    mNative.openInstallPermissionSettings!.mockImplementationOnce(() => { throw new Error('boom'); });
    await openInstallPermissionSettings();
    mockState.expoConfig.android = {};
    mNative.openInstallPermissionSettings!.mockReturnValueOnce(false);
    await openInstallPermissionSettings();
    const getInfo = FileSystem.getInfoAsync as jest.Mock;
    getInfo.mockResolvedValueOnce({ exists: false });
    await expect(assertDownloadedApk('file:///a.apk')).rejects.toThrow('incomplete');
    getInfo.mockResolvedValueOnce({ exists: true, size: MIN_APK_BYTES + 10 });
    await expect(assertDownloadedApk('file:///a.apk', MIN_APK_BYTES + 99)).rejects.toThrow('did not finish');
    getInfo.mockResolvedValueOnce({ exists: true, size: MIN_APK_BYTES });
    await expect(assertDownloadedApk('file:///a.apk', MIN_APK_BYTES)).resolves.toBeUndefined();
    const nowSpy = jest.spyOn(Date, 'now');
    let now = 1000;
    nowSpy.mockImplementation(() => now);
    mNative.showUpdateProgressNotification!.mockImplementation(() => { throw new Error('notif-err'); });
    mNative.cancelUpdateProgressNotification!.mockImplementation(() => { throw new Error('cancel-err'); });
    const createDl = FileSystem.createDownloadResumable as jest.Mock;
    createDl.mockImplementationOnce((_u, _l, _o, cb) => ({
      downloadAsync: async () => {
        now = 1050; cb({ totalBytesExpectedToWrite: -1, totalBytesWritten: 100 });
        now = 1350; cb({ totalBytesExpectedToWrite: 1000, totalBytesWritten: 500 });
        now = 2200; cb({ totalBytesExpectedToWrite: 1000, totalBytesWritten: 500 });
        now = 2500; cb({ totalBytesExpectedToWrite: 1000, totalBytesWritten: 1000 });
        return { status: 200 };
      },
    }));
    getInfo.mockResolvedValueOnce({ exists: true, size: MIN_APK_BYTES });
    const onEmit = jest.fn();
    await downloadApkViaFileSystem({
      downloadUrl: 'https://github.com/a.apk',
      localFileUri: 'file:///a.apk',
      versionLabel: 'v2.0',
      onEmitProgress: onEmit,
    });
    expect(onEmit).toHaveBeenCalledTimes(4);
    createDl.mockReturnValueOnce({ downloadAsync: async () => ({ status: 404 }) });
    await expect(
      downloadApkViaFileSystem({
        downloadUrl: 'https://github.com/a.apk',
        localFileUri: 'file:///a.apk',
        versionLabel: 'v2.0',
        onEmitProgress: jest.fn(),
      })
    ).rejects.toThrow('HTTP 404');
    nowSpy.mockRestore();
  });
  it('covers notificationCaptureBatch storage errors, outcome branches, and drainQueue fallback', async () => {
    const deps = { capturedEventName: 'captured', syncCategoriesToNative: jest.fn() };
    mockState.storage.set('notifCapture.seen.v1', '{}');
    mockState.storage.set('notifCapture.retry.v1', '{bad-json');
    mNative.peekQueue!.mockReturnValueOnce('[]');
    expect(await processCapturedNotificationBatch('u1', deps)).toBe(0);
    const oldAt = Date.now() - 10 * 60_000;
    mNative.peekQueue!.mockReturnValueOnce(JSON.stringify([
      { k: 'k1', t: 'Paid Rs 50 to Tea', p: 'com.upi', at: oldAt },
      { k: 'k2', t: 'Received Rs 100 from Bob', p: 'com.upi', at: oldAt },
      { k: 'k3', t: 'Paid Rs 20 to Cafe', p: 'com.upi', at: oldAt },
      { k: 'k4', t: 'Paid Rs 10 to Bus', p: 'com.upi', at: oldAt },
      { k: 'k5', t: 'Paid Rs 30 to Shop', p: 'com.upi', at: oldAt },
    ]));
    mProcess
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ addedToIncome: true, mlFailed: true })
      .mockResolvedValueOnce({ duplicate: true })
      .mockResolvedValueOnce({ failureKind: 'client' })
      .mockResolvedValueOnce({ failureKind: 'auth' });
    mNative.markQueueItemSeen!.mockImplementation(() => { throw new Error('seen-err'); });
    mockState.setThrow = true;
    expect(await processCapturedNotificationBatch('u1', deps)).toBe(1);
    expect(mSummary).toHaveBeenCalledWith(0, 1);
    mockState.setThrow = false;
    const savedPeek = mNative.peekQueue;
    mNative.peekQueue = undefined;
    mNative.drainQueue!.mockReturnValueOnce(JSON.stringify([
      { k: 'd1', t: 'Paid Rs 40 to Fuel', p: 'com.upi', at: 0 },
      { k: 'd2', t: 'Paid Rs 40 to Toll', p: 'com.upi', at: 0 },
      { k: 'd3', t: 'Paid Rs 40 to Park', p: 'com.upi', at: 0 },
    ]));
    mProcess
      .mockResolvedValueOnce({ failureKind: 'network' })
      .mockRejectedValueOnce(new Error('boom'));
    expect(await processCapturedNotificationBatch('u1', deps)).toBe(0);
    mNative.peekQueue = savedPeek;
  });
});
