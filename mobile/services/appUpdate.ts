/**
 * @file appUpdate.ts
 * @description Service to query GitHub releases for mobile app updates and handle
 * in-app APK downloading with live progress tracking and native installation.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform, Linking } from 'react-native';
import native from '../modules/notification-capture';

export interface AppReleaseInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseName: string;
  releaseUrl: string;
  apkDownloadUrl?: string | null;
  apkSize?: number | null;
  apkName?: string | null;
  releaseNotes: string;
  publishedAt: string;
  /** True when GitHub could not be reached, so the other fields are placeholders and not a real answer. */
  checkFailed?: boolean;
}

/** The `route` the server puts on its "update available" push notification. */
export const APP_UPDATE_ROUTE = 'app-update';

const UPDATE_CACHE_KEY = '@expense_tracker/app_update_cache';
const UPDATE_ETAG_KEY = '@expense_tracker/app_update_etag';
const AUTO_UPDATE_CONFIG_KEY = '@expense_tracker/auto_update_config_v1';
const INSTALL_ONBOARDING_KEY = '@expense_tracker/install_perm_onboarding_v1';
const FALLBACK_RELEASES_URL = 'https://github.com/Yoge-2004/expense-tracker/releases';

/** Only allow HTTPS URLs hosted on GitHub or GitHub release asset CDNs (blocks intent:/file:/arbitrary hosts). */
export function isTrustedGitHubUpdateUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'github.com' || host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

export const PLAY_PROTECT_GUIDANCE =
  'If Google Play Protect asks to scan this app before installing, choose "Scan app" or "Install anyway" — releases are built and signed directly from our GitHub pipeline.';

export interface DownloadProgress {
  totalBytes: number;
  downloadedBytes: number;
  percent: number;
  bytesPerSecond?: number | null;
  etaSeconds?: number | null;
  stage?: string;
}

export interface AutoUpdateConfig {
  enabled: boolean;
  wifiOnly: boolean;
  intervalMinutes: number;
}

export const DEFAULT_AUTO_UPDATE_CONFIG: AutoUpdateConfig = {
  enabled: true,
  wifiOnly: false,
  intervalMinutes: 30,
};

/** Formats a byte-per-second transfer rate into a human-readable speed label (e.g., `2.4 MB/s`). */
export function formatDownloadSpeed(bps?: number | null): string {
  if (!bps || !Number.isFinite(bps) || bps <= 0) return '';
  if (bps >= 1024 * 1024) return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  if (bps >= 1024) return `${Math.round(bps / 1024)} KB/s`;
  return `${Math.round(bps)} B/s`;
}

/** Formats remaining download seconds into a concise ETA label (e.g., `12s left`). */
export function formatDownloadEta(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '';
  const whole = Math.ceil(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return mins > 0 ? `~${mins}m ${secs}s left` : `~${secs}s left`;
}

export const CURRENT_APP_VERSION = Constants.expoConfig?.version || '1.3.0';
export const DISPLAY_VERSION = `v${CURRENT_APP_VERSION}`;

/**
 * Strips 'v' prefix and compares two semantic version strings.
 * Returns true if candidate > current.
 */
export function isNewerVersion(current: string, candidate: string): boolean {
  const parse = (v: string) =>
    v.replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const [cMaj = 0, cMin = 0, cPatch = 0] = parse(current);
  const [tMaj = 0, tMin = 0, tPatch = 0] = parse(candidate);

  if (tMaj > cMaj) return true;
  if (tMaj < cMaj) return false;
  if (tMin > cMin) return true;
  if (tMin < cMin) return false;
  return tPatch > cPatch;
}

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
}

export interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  html_url?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

/** Turns a GitHub "latest release" response into update info, judged against the installed version. */
export function releaseInfoFromGitHub(data: GitHubReleaseResponse | null | undefined, currentVersion: string): AppReleaseInfo {
  const latestTag: string = typeof data?.tag_name === 'string' ? data.tag_name : '';
  const apkAsset = Array.isArray(data?.assets)
    ? data.assets.find((a) => typeof a?.name === 'string' && a.name.endsWith('.apk'))
    : null;
  const unfinished = data?.draft === true || data?.prerelease === true;

  return {
    hasUpdate: !!latestTag && !unfinished && isNewerVersion(currentVersion, latestTag),
    currentVersion,
    latestVersion: latestTag || currentVersion,
    releaseName: data?.name || latestTag || 'Latest Release',
    releaseUrl: isTrustedGitHubUpdateUrl(data?.html_url) ? data!.html_url! : FALLBACK_RELEASES_URL,
    apkDownloadUrl: isTrustedGitHubUpdateUrl(apkAsset?.browser_download_url) ? apkAsset!.browser_download_url! : null,
    apkSize: apkAsset?.size || null,
    apkName: apkAsset?.name || 'expense-tracker.apk',
    releaseNotes: (data?.body || '').trim(),
    publishedAt: data?.published_at || '',
  };
}

/** Re-judges stored update info against the installed version, e.g. after the app itself was updated. */
export function withCurrentVersion(info: AppReleaseInfo, currentVersion: string): AppReleaseInfo {
  return {
    ...info,
    currentVersion,
    hasUpdate: !info.checkFailed && !!info.latestVersion && isNewerVersion(currentVersion, info.latestVersion),
  };
}

/** Queries the latest release metadata and determines whether a newer app version is available. */
export async function checkForAppUpdate(): Promise<AppReleaseInfo> {
  let etag: string | null = null;
  try {
    etag = await AsyncStorage.getItem(UPDATE_ETAG_KEY);
  } catch {
    etag = null;
  }

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), 12000);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github.v3+json',
        'User-Agent': 'ExpenseTrackerMobileApp',
      };
      if (etag && attempt === 1) {
        headers['If-None-Match'] = etag;
      }

      const response = await fetch(
        'https://api.github.com/repos/Yoge-2004/expense-tracker/releases/latest',
        { headers, signal: controller?.signal }
      );

      if (response.status === 304) {
        const cached = await loadCachedUpdate();
        if (cached) {
          const rebased = withCurrentVersion(cached, CURRENT_APP_VERSION);
          if (rebased.hasUpdate && rebased.apkDownloadUrl) warmUpDownload(rebased.apkDownloadUrl);
          return rebased;
        }
      }

      if (!response.ok) {
        throw new Error(`GitHub releases returned HTTP ${response.status}`);
      }

      const newEtag = typeof response.headers?.get === 'function' ? response.headers.get('etag') : null;
      if (newEtag) {
        await AsyncStorage.setItem(UPDATE_ETAG_KEY, newEtag).catch(() => undefined);
      }

      const info = releaseInfoFromGitHub(await response.json(), CURRENT_APP_VERSION);
      if (info.hasUpdate && info.apkDownloadUrl && Platform.OS === 'android') {
        warmUpDownload(info.apkDownloadUrl);
      }
      return info;
    } catch {
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    hasUpdate: false,
    currentVersion: CURRENT_APP_VERSION,
    latestVersion: CURRENT_APP_VERSION,
    releaseName: 'Latest Release',
    releaseUrl: FALLBACK_RELEASES_URL,
    apkDownloadUrl: null,
    apkSize: null,
    apkName: null,
    releaseNotes: '',
    publishedAt: '',
    checkFailed: true,
  };
}

/** The last successful check, so a known update still shows when the phone is offline. */
export async function loadCachedUpdate(): Promise<AppReleaseInfo | null> {
  try {
    const raw = await AsyncStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.latestVersion === 'string' ? (parsed as AppReleaseInfo) : null;
  } catch {
    return null;
  }
}

/** Caches downloaded release metadata locally for offline prompt display. */
export async function saveCachedUpdate(info: AppReleaseInfo): Promise<void> {
  try {
    await AsyncStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(info));
  } catch {
    // The cache only helps offline starts; a failed write is harmless.
  }
}

/** A few readable lines of release notes for the popup: headings, bullets and links reduced to plain text. */
export function summariseReleaseNotes(notes: string, maxLines = 6): string {
  return (notes || '')
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s*/, '')
        .replace(/^\s*[-*+]\s+/, '\u2022 ')
        .replace(/!?\[([^[\\\]]+)\]\(([^()]+)\)/g, '$1')
        .replace(/[*_`]/g, '')
        .trim()
    )
    .filter((line) => line.length > 0)
    .slice(0, maxLines)
    .join('\n');
}

/**
 * Lets long words (URLs, commit hashes, file paths) break onto the next line. React Native text
 * only wraps at spaces, so a single long token would otherwise run off the right edge.
 */
export function softWrapLongWords(text: string, maxRun = 24): string {
  const zwsp = '\u200B';
  return (text || '').replace(new RegExp(`\\S{${maxRun + 1},}`, 'g'), (word) =>
    word
      .replace(/([/._\-?&=:#,])/g, `$1${zwsp}`)
      .replace(new RegExp(`(\\S{${maxRun}})(?=\\S)`, 'g'), `$1${zwsp}`)
  );
}

/** Plain-text release notes for the update popup: every line (it scrolls), long words made wrappable. */
export function formatReleaseNotes(notes: string, maxLines = 80): string {
  return softWrapLongWords(summariseReleaseNotes(notes, maxLines));
}

/** Smallest plausible size for the app package; anything below is an error page, not an APK. */
const MIN_APK_BYTES = 1_000_000;

async function assertDownloadedApk(localFileUri: string, expectedBytes?: number | null): Promise<void> {
  const info = await FileSystem.getInfoAsync(localFileUri);
  const size = info.exists && typeof (info as { size?: number }).size === 'number'
    ? (info as { size: number }).size
    : 0;
  if (!info.exists || size < MIN_APK_BYTES) {
    throw new Error('The downloaded update file is incomplete. Please try again.');
  }
  if (expectedBytes && expectedBytes > 0 && size !== expectedBytes) {
    throw new Error('The download did not finish. Please check your connection and try again.');
  }
}

/**
 * Primes DNS, TLS and the CDN for the APK while the popup is still open, so the real download
 * starts sooner when the person taps "Update now". Fetches a single byte and never throws.
 */
export function warmUpDownload(url: string): void {
  if (!url) return;
  if (Platform.OS === 'android' && typeof native?.warmUpUpdateDownload === 'function') {
    try {
      native.warmUpUpdateDownload(url);
      return;
    } catch {
      // Fallback to JS warm-up below.
    }
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => controller?.abort(), 8000);
  fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0' }, signal: controller?.signal })
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));
}

/** True on Android once "Install unknown apps" is allowed for Expense Tracker (or below Android 8). */
export function canRequestPackageInstalls(): boolean {
  if (Platform.OS !== 'android') return true;
  if (typeof native?.canRequestPackageInstalls === 'function') {
    try {
      return Boolean(native.canRequestPackageInstalls());
    } catch {
      return true;
    }
  }
  return true;
}

/** Returns whether the first-run install/update onboarding banner has been dismissed. */
export async function getInitialInstallOnboardingDone(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(INSTALL_ONBOARDING_KEY)) === 'true';
  } catch {
    return false;
  }
}

/** Marks the first-run install/update onboarding banner as completed. */
export async function setInitialInstallOnboardingDone(done = true): Promise<void> {
  try {
    await AsyncStorage.setItem(INSTALL_ONBOARDING_KEY, done ? 'true' : 'false');
  } catch {
    // non-fatal
  }
}

/** Computes or performs `get auto update config`. */
export async function getAutoUpdateConfig(): Promise<AutoUpdateConfig> {
  try {
    const raw = await AsyncStorage.getItem(AUTO_UPDATE_CONFIG_KEY);
    if (!raw) return DEFAULT_AUTO_UPDATE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AutoUpdateConfig>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : DEFAULT_AUTO_UPDATE_CONFIG.enabled,
      wifiOnly: typeof parsed.wifiOnly === 'boolean' ? parsed.wifiOnly : DEFAULT_AUTO_UPDATE_CONFIG.wifiOnly,
      intervalMinutes:
        typeof parsed.intervalMinutes === 'number' && parsed.intervalMinutes >= 5
          ? parsed.intervalMinutes
          : DEFAULT_AUTO_UPDATE_CONFIG.intervalMinutes,
    };
  } catch {
    return DEFAULT_AUTO_UPDATE_CONFIG;
  }
}

/** Computes or performs `sync native auto update daemon`. */
export function syncNativeAutoUpdateDaemon(config: AutoUpdateConfig): void {
  if (Platform.OS !== 'android') return;
  if (typeof native?.setAutoUpdateConfig === 'function') {
    try {
      native.setAutoUpdateConfig(
        config.enabled,
        config.wifiOnly,
        config.intervalMinutes,
        CURRENT_APP_VERSION
      );
    } catch {
      // non-fatal outside native build
    }
  }
}

/** Computes or performs `set auto update config`. */
export async function setAutoUpdateConfig(next: Partial<AutoUpdateConfig>): Promise<AutoUpdateConfig> {
  const current = await getAutoUpdateConfig();
  const merged: AutoUpdateConfig = { ...current, ...next };
  await AsyncStorage.setItem(AUTO_UPDATE_CONFIG_KEY, JSON.stringify(merged)).catch(() => undefined);
  syncNativeAutoUpdateDaemon(merged);
  return merged;
}

/** Computes or performs `refresh ready install notification`. */
export function refreshReadyInstallNotification(versionLabel: string, expectedBytes?: number | null): void {
  if (Platform.OS !== 'android') return;
  if (typeof native?.refreshReadyNotification === 'function') {
    try {
      native.refreshReadyNotification(versionLabel || 'Latest', expectedBytes || 0);
    } catch {
      // non-fatal
    }
  }
}

/** Computes or performs `cancel active update download`. */
export function cancelActiveUpdateDownload(): void {
  if (Platform.OS === 'android' && typeof native?.cancelApkDownload === 'function') {
    try {
      native.cancelApkDownload();
    } catch {
      // non-fatal
    }
  }
}

/** Computes or performs `subscribe native auto update events`. */
export function subscribeNativeAutoUpdateEvents(handlers: {
  onProgress?: (progress: DownloadProgress) => void;
  onComplete?: (fileUri: string, versionLabel: string) => void;
  onError?: (message: string) => void;
  onAutoUpdateFound?: (info: AppReleaseInfo) => void;
}): () => void {
  if (Platform.OS !== 'android' || typeof native?.addListener !== 'function') {
    return () => undefined;
  }
  const subs: { remove: () => void }[] = [];
  if (handlers.onProgress) {
    const fn = handlers.onProgress;
    subs.push(
      native.addListener('onUpdateDownloadProgress', (ev) => {
        fn({
          downloadedBytes: Number(ev.downloadedBytes || 0),
          totalBytes: Number(ev.totalBytes || 0),
          percent: Number(ev.percent || 0),
          bytesPerSecond: typeof ev.bytesPerSecond === 'number' ? ev.bytesPerSecond : null,
          etaSeconds: typeof ev.etaSeconds === 'number' && ev.etaSeconds >= 0 ? ev.etaSeconds : null,
          stage: typeof ev.stage === 'string' ? ev.stage : undefined,
        });
      })
    );
  }
  if (handlers.onComplete) {
    const fn = handlers.onComplete;
    subs.push(
      native.addListener('onUpdateDownloadComplete', (ev) => {
        if (typeof ev.fileUri === 'string') {
          fn(ev.fileUri, String(ev.versionLabel || ''));
        }
      })
    );
  }
  if (handlers.onError) {
    const fn = handlers.onError;
    subs.push(
      native.addListener('onUpdateDownloadError', (ev) => {
        fn(String(ev.message || 'Download did not finish.'));
      })
    );
  }
  if (handlers.onAutoUpdateFound) {
    const fn = handlers.onAutoUpdateFound;
    subs.push(
      native.addListener('onAutoUpdateFound', (ev) => {
        if (typeof ev.releaseJson === 'string') {
          try {
            const parsed = JSON.parse(ev.releaseJson) as GitHubReleaseResponse;
            const info = releaseInfoFromGitHub(parsed, CURRENT_APP_VERSION);
            if (info.hasUpdate) fn(info);
          } catch {
            // ignore malformed JSON
          }
        }
      })
    );
  }
  return () => {
    subs.forEach((s) => s.remove());
  };
}

/** Opens Android's package installer for a file that is already downloaded. */
export async function launchApkInstaller(localFileUri: string): Promise<void> {
  const contentUri = await FileSystem.getContentUriAsync(localFileUri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: 'application/vnd.android.package-archive',
  });
}

/** Opens the system screen where the user allows this app to install updates ("Install unknown apps"). */
export async function openInstallPermissionSettings(): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (typeof native?.openInstallPermissionSettings === 'function') {
    try {
      if (native.openInstallPermissionSettings()) return;
    } catch {
      // Fall back to IntentLauncher below.
    }
  }
  const packageName = Constants.expoConfig?.android?.package;
  if (!packageName) return;
  await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', {
    data: `package:${packageName}`,
  });
}

const progressListeners = new Set<(progress: DownloadProgress) => void>();
let activeDownloadPromise: Promise<string> | null = null;
let activeDownloadUrl: string | null = null;

/** Computes or performs `add download progress listener`. */
export function addDownloadProgressListener(listener: (progress: DownloadProgress) => void): () => void {
  progressListeners.add(listener);
  return () => { progressListeners.delete(listener); };
}

/** Computes or performs `is update download active`. */
export function isUpdateDownloadActive(url?: string): boolean {
  if (Platform.OS === 'android' && typeof native?.isApkDownloadActive === 'function') {
    try {
      if (native.isApkDownloadActive()) return true;
    } catch {
      // fall through
    }
  }
  if (!activeDownloadPromise) return false;
  if (url && activeDownloadUrl !== url) return false;
  return true;
}

/**
 * Checks if a verified, complete update APK already exists on local storage.
 */
export async function checkExistingCompleteApk(expectedBytes?: number | null): Promise<string | null> {
  if (Platform.OS === 'android' && typeof native?.checkExistingApk === 'function') {
    try {
      const hit = native.checkExistingApk(expectedBytes || 0);
      if (hit) return hit;
    } catch {
      // fall through to FileSystem check
    }
  }
  const targetDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
  const localFileUri = `${targetDir}expense-tracker-update.apk`;
  try {
    const fileInfo = await FileSystem.getInfoAsync(localFileUri);
    const size = fileInfo.exists && typeof (fileInfo as { size?: number }).size === 'number'
      ? (fileInfo as { size: number }).size
      : 0;
    if (fileInfo.exists && size >= MIN_APK_BYTES) {
      if (!expectedBytes || expectedBytes <= 0 || size === expectedBytes) {
        return localFileUri;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Downloads the update APK on a resilient background daemon thread (native Android) or
 * with rolling speed/ETA and retries (JS fallback).
 */
export async function downloadUpdateApk(
  downloadUrl: string,
  onProgress?: (progress: DownloadProgress) => void,
  expectedBytes?: number | null,
  versionLabel: string = 'Latest'
): Promise<string> {
  if (!isTrustedGitHubUpdateUrl(downloadUrl)) {
    throw new Error('Blocked untrusted APK download URL. Updates must come from HTTPS GitHub releases.');
  }
  if (onProgress) {
    progressListeners.add(onProgress);
  }

  // Check if complete APK already exists in local storage
  const existing = await checkExistingCompleteApk(expectedBytes);
  if (existing) {
    const total = expectedBytes || 1;
    const p: DownloadProgress = {
      totalBytes: total,
      downloadedBytes: total,
      percent: 100,
      bytesPerSecond: null,
      etaSeconds: 0,
      stage: 'ready',
    };
    for (const listener of progressListeners) {
      listener(p);
    }
    if (onProgress) progressListeners.delete(onProgress);
    return existing;
  }

  // If download is already actively in progress for this URL, reuse the existing promise!
  if (activeDownloadPromise && activeDownloadUrl === downloadUrl) {
    try {
      const result = await activeDownloadPromise;
      if (onProgress) progressListeners.delete(onProgress);
      return result;
    } catch (e) {
      if (onProgress) progressListeners.delete(onProgress);
      throw e;
    }
  }

  // Native Android daemon downloader with Range resume, fast redirect caching & notification progress
  if (
    Platform.OS === 'android' &&
    typeof native?.startApkDownload === 'function' &&
    typeof native?.addListener === 'function'
  ) {
    activeDownloadUrl = downloadUrl;
    activeDownloadPromise = new Promise<string>((resolve, reject) => {
      const subs: { remove: () => void }[] = [];
      const cleanup = () => subs.forEach((s) => s.remove());
      subs.push(
        native!.addListener!('onUpdateDownloadProgress', (ev) => {
          const p: DownloadProgress = {
            downloadedBytes: Number(ev.downloadedBytes || 0),
            totalBytes: Number(ev.totalBytes || expectedBytes || 0),
            percent: Number(ev.percent || 0),
            bytesPerSecond: typeof ev.bytesPerSecond === 'number' ? ev.bytesPerSecond : null,
            etaSeconds: typeof ev.etaSeconds === 'number' && ev.etaSeconds >= 0 ? ev.etaSeconds : null,
            stage: typeof ev.stage === 'string' ? ev.stage : 'downloading',
          };
          for (const listener of progressListeners) {
            listener(p);
          }
        })
      );
      subs.push(
        native!.addListener!('onUpdateDownloadComplete', (ev) => {
          cleanup();
          resolve(String(ev.fileUri || ''));
        })
      );
      subs.push(
        native!.addListener!('onUpdateDownloadError', (ev) => {
          cleanup();
          reject(new Error(String(ev.message || 'The download did not finish. Please try again.')));
        })
      );
      try {
        native!.startApkDownload!(downloadUrl, expectedBytes || 0, versionLabel);
      } catch (err) {
        cleanup();
        reject(err);
      }
    }).finally(() => {
      activeDownloadPromise = null;
      activeDownloadUrl = null;
    });

    try {
      const result = await activeDownloadPromise;
      if (onProgress) progressListeners.delete(onProgress);
      return result;
    } catch (e) {
      if (onProgress) progressListeners.delete(onProgress);
      throw e;
    }
  }

  const targetDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
  const localFileUri = `${targetDir}expense-tracker-update.apk`;

  activeDownloadUrl = downloadUrl;
  activeDownloadPromise = (async () => {
    try {
      const maxAttempts = 4;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const startedAt = Date.now();
          let lastSampleAt = startedAt;
          let lastSampleBytes = 0;
          let lastNotifAt = 0;
          let lastNotifPct = -1;
          let emaBps = 0;

          const pushNotif = (
            written: number,
            total: number,
            percent: number,
            bps: number,
            eta: number | null,
            stage: string,
            force = false
          ) => {
            if (Platform.OS !== 'android' || typeof native?.showUpdateProgressNotification !== 'function') {
              return;
            }
            const now = Date.now();
            if (!force && lastNotifAt > 0 && now - lastNotifAt < 700 && percent - lastNotifPct < 2) {
              return;
            }
            lastNotifAt = now;
            lastNotifPct = percent;
            try {
              native.showUpdateProgressNotification(
                written,
                total,
                percent,
                bps,
                eta ?? -1,
                stage,
                versionLabel
              );
            } catch {
              // Non-fatal if notification helper unavailable.
            }
          };

          pushNotif(0, expectedBytes || 0, 0, 0, null, attempt > 1 ? `retrying_${attempt}` : 'connecting', true);

          const downloadResumable = FileSystem.createDownloadResumable(
            downloadUrl,
            localFileUri,
            { headers: { 'User-Agent': 'ExpenseTrackerMobileApp', Accept: 'application/octet-stream, */*' } },
            (downloadProgress) => {
              const rawTotal = downloadProgress.totalBytesExpectedToWrite;
              const total = rawTotal > 0 ? rawTotal : (expectedBytes || 0);
              const written = downloadProgress.totalBytesWritten;
              const now = Date.now();
              const dt = now - lastSampleAt;
              if (dt >= 250) {
                const delta = written - lastSampleBytes;
                const instantBps = delta > 0 ? (delta * 1000) / dt : 0;
                emaBps =
                  emaBps <= 0
                    ? instantBps
                    : delta <= 0 && dt >= 750
                    ? emaBps * 0.5
                    : 0.30 * instantBps + 0.70 * emaBps;
                lastSampleAt = now;
                lastSampleBytes = written;
              }
              const elapsedMs = Math.max(1, now - startedAt);
              const overallBps = written > 0 ? (written * 1000) / elapsedMs : 0;
              const displayBps = emaBps > 0 ? emaBps : overallBps;
              const percent = total > 0 ? Math.min(100, Math.round((written / total) * 100)) : 0;
              const etaSeconds =
                total > written && displayBps > 256 ? Math.max(1, Math.round((total - written) / displayBps)) : null;
              const stage = attempt > 1 ? `retrying_${attempt}` : 'downloading';
              const p: DownloadProgress = {
                totalBytes: total,
                downloadedBytes: written,
                percent,
                bytesPerSecond: displayBps > 0 ? displayBps : null,
                etaSeconds,
                stage,
              };
              pushNotif(written, total, percent, displayBps, etaSeconds, stage, percent >= 100);
              for (const listener of progressListeners) {
                listener(p);
              }
            }
          );

          const result = await downloadResumable.downloadAsync();
          if (!result || result.status !== 200) {
            const statusCode = result?.status || 500;
            const err = new Error(`Failed to download APK. Server returned HTTP ${statusCode}`);
            if (statusCode >= 400 && statusCode < 500) {
              throw Object.assign(err, { fatal: true });
            }
            throw err;
          }
          break;
        } catch (err) {
          if ((err as { fatal?: boolean })?.fatal || attempt >= maxAttempts) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, attempt * 600));
        }
      }
      if (Platform.OS === 'android') {
        try {
          native?.cancelUpdateProgressNotification?.();
        } catch {
          // non-fatal
        }
        await assertDownloadedApk(localFileUri, expectedBytes);
      }
      return localFileUri;
    } catch (err) {
      if (Platform.OS === 'android') {
        try {
          native?.cancelUpdateProgressNotification?.();
        } catch {
          // non-fatal
        }
      }
      throw err;
    } finally {
      activeDownloadPromise = null;
      activeDownloadUrl = null;
    }
  })();

  try {
    const result = await activeDownloadPromise;
    if (onProgress) progressListeners.delete(onProgress);
    return result;
  } catch (e) {
    if (onProgress) progressListeners.delete(onProgress);
    throw e;
  }
}

/** Installs an already downloaded and verified APK. */
export async function installDownloadedApk(
  localFileUri: string,
  expectedBytes?: number | null
): Promise<'launched' | 'permission_required'> {
  if (Platform.OS === 'android') {
    if (typeof native?.installApk === 'function') {
      const outcome = native.installApk(localFileUri, expectedBytes || 0);
      if (outcome === 'permission_required') {
        throw new Error(
          'Please enable "Allow from this source" in Install unknown apps, then return and tap Install Now.'
        );
      }
      return outcome;
    }
    await assertDownloadedApk(localFileUri, expectedBytes);
    await launchApkInstaller(localFileUri);
  }
  return 'launched';
}

/**
 * Downloads the release APK and opens the installer. Resolves with the local file so the caller
 * can reopen the installer without downloading again.
 */
export async function downloadAndInstallApk(
  downloadUrl: string,
  onProgress?: (progress: DownloadProgress) => void,
  expectedBytes?: number | null
): Promise<string> {
  const localFileUri = await downloadUpdateApk(downloadUrl, onProgress, expectedBytes);
  if (Platform.OS === 'android') {
    await launchApkInstaller(localFileUri);
  } else if (isTrustedGitHubUpdateUrl(downloadUrl)) {
    await Linking.openURL(downloadUrl);
  }
  return localFileUri;
}
