/**
 * @file apkDownloader.ts
 * @description Resilient APK download manager (native Android daemon + Expo FileSystem fallback),
 * download warm-up, progress fan-out, integrity verification, and Android package installer bridge.
 */

import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';
import native from '../../modules/notification-capture';
import { DownloadProgress, isTrustedGitHubUpdateUrl } from './releaseMetadata';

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

/** Registers a listener for live APK download progress updates. */
export function addDownloadProgressListener(listener: (progress: DownloadProgress) => void): () => void {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

/** Returns true if a native or JS-managed APK download is currently active. */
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

/** Checks if a verified, complete update APK already exists on local storage. */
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
