/**
 * @file appUpdateCheck.test.ts
 * @description Unit tests for `checkForAppUpdate()` in `services/appUpdate.ts` covering
 * ETag caching, HTTP 304 rebasing and cache-miss fallback, missing headers, retry behavior,
 * AsyncStorage fault tolerance, Android warm-up, and abort timeout.
 */

const mockGetItem = jest.fn<Promise<string | null>, [string]>();
const mockSetItem = jest.fn<Promise<void>, [string, string]>();
const mockLoadCachedUpdate = jest.fn();
const mockWarmUpDownload = jest.fn();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockGetItem(key),
    setItem: (key: string, value: string) => mockSetItem(key, value),
  },
}));

jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('expo-intent-launcher', () => ({}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.4' } },
}));

jest.mock('../services/update/apkDownloader', () => ({
  warmUpDownload: (url: string) => mockWarmUpDownload(url),
}));

jest.mock('../services/update/releaseMetadata', () => {
  const actual = jest.requireActual('../services/update/releaseMetadata');
  return {
    ...actual,
    CURRENT_APP_VERSION: '1.0.4',
    loadCachedUpdate: () => mockLoadCachedUpdate(),
  };
});

import { Platform } from 'react-native';
import { checkForAppUpdate, UPDATE_ETAG_KEY } from '../services/appUpdate';

const originalFetch = global.fetch;
const originalPlatformOs = Platform.OS;

const sampleGitHubRelease = (tag = 'v1.0.6') => ({
  tag_name: tag,
  name: `Expense Tracker ${tag}`,
  html_url: `https://github.com/Yoge-2004/expense-tracker/releases/tag/${tag}`,
  body: '## Highlights\n- Mutation test coverage',
  published_at: '2026-12-27T00:00:00Z',
  assets: [
    {
      name: `expense-tracker-${tag}.apk`,
      browser_download_url: `https://github.com/Yoge-2004/expense-tracker/releases/download/${tag}/app.apk`,
      size: 12_345_678,
    },
  ],
});

describe('checkForAppUpdate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetItem.mockResolvedValue(null);
    mockSetItem.mockResolvedValue(undefined);
    mockLoadCachedUpdate.mockResolvedValue(null);
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterAll(() => {
    global.fetch = originalFetch;
    Object.defineProperty(Platform, 'OS', { value: originalPlatformOs, configurable: true });
  });

  it('fetches latest release, stores ETag, and warms up APK download on Android', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name.toLowerCase() === 'etag' ? '"etag-v106"' : null) },
      json: async () => sampleGitHubRelease('v1.0.6'),
    }) as unknown as typeof fetch;

    const info = await checkForAppUpdate();

    expect(info.hasUpdate).toBe(true);
    expect(info.latestVersion).toBe('v1.0.6');
    expect(mockSetItem).toHaveBeenCalledWith(UPDATE_ETAG_KEY, '"etag-v106"');
    expect(mockWarmUpDownload).toHaveBeenCalledWith(
      'https://github.com/Yoge-2004/expense-tracker/releases/download/v1.0.6/app.apk'
    );
  });

  it('returns rebased cached release on HTTP 304 and sends If-None-Match', async () => {
    mockGetItem.mockResolvedValue('"etag-cached"');
    mockLoadCachedUpdate.mockResolvedValue({
      hasUpdate: false,
      currentVersion: '1.0.0',
      latestVersion: 'v1.0.5',
      releaseName: 'Expense Tracker 1.0.5',
      releaseUrl: 'https://github.com/Yoge-2004/expense-tracker/releases/tag/v1.0.5',
      apkDownloadUrl: 'https://example.com/v1.0.5.apk',
      apkSize: 1000,
      apkName: 'v1.0.5.apk',
      releaseNotes: 'Notes',
      publishedAt: '2026-12-20T00:00:00Z',
    });

    const fetchSpy = jest.fn().mockResolvedValue({
      ok: false,
      status: 304,
      headers: { get: () => null },
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    const info = await checkForAppUpdate();

    expect(fetchSpy.mock.calls[0][1].headers['If-None-Match']).toBe('"etag-cached"');
    expect(info.hasUpdate).toBe(true);
    expect(info.currentVersion).toBe('1.0.4');
    expect(mockWarmUpDownload).toHaveBeenCalledWith('https://example.com/v1.0.5.apk');
  });

  it('returns cached release without warm-up on HTTP 304 when already on latest version', async () => {
    mockGetItem.mockResolvedValue('"etag-same"');
    mockLoadCachedUpdate.mockResolvedValue({
      hasUpdate: true,
      currentVersion: '1.0.0',
      latestVersion: 'v1.0.4',
      releaseName: 'Expense Tracker 1.0.4',
      releaseUrl: 'https://github.com/Yoge-2004/expense-tracker/releases/tag/v1.0.4',
      apkDownloadUrl: 'https://example.com/v1.0.4.apk',
      apkSize: 1000,
      apkName: 'v1.0.4.apk',
      releaseNotes: 'Notes',
      publishedAt: '2026-12-20T00:00:00Z',
    });
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 304,
      headers: { get: () => null },
    }) as unknown as typeof fetch;

    const info = await checkForAppUpdate();

    expect(info.hasUpdate).toBe(false);
    expect(mockWarmUpDownload).not.toHaveBeenCalled();
  });

  it('tolerates AsyncStorage read/write failures, missing headers, and retries transient errors', async () => {
    mockGetItem.mockRejectedValue(new Error('storage offline'));
    mockSetItem.mockRejectedValue(new Error('write denied'));
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });

    const fetchSpy = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 304 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => sampleGitHubRelease('v1.0.5'),
      });
    global.fetch = fetchSpy as unknown as typeof fetch;

    const info = await checkForAppUpdate();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(info.hasUpdate).toBe(true);
    expect(mockWarmUpDownload).not.toHaveBeenCalled();
  });

  it('returns checkFailed fallback after exhausting retries on HTTP 500', async () => {
    const fetchSpy = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      headers: { get: () => null },
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    const info = await checkForAppUpdate();

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(info.hasUpdate).toBe(false);
    expect(info.checkFailed).toBe(true);
    expect(info.currentVersion).toBe('1.0.4');
  });

  it('aborts hung update check on 12s timeout and falls back after retry', async () => {
    jest.useFakeTimers();
    try {
      const fetchSpy = jest.fn().mockImplementation((_url: string, init: RequestInit) => (
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
      ));
      global.fetch = fetchSpy as unknown as typeof fetch;

      const promise = checkForAppUpdate();
      await jest.advanceTimersByTimeAsync(12000);
      await jest.advanceTimersByTimeAsync(600);
      await jest.advanceTimersByTimeAsync(12000);
      const info = await promise;

      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(info.checkFailed).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
