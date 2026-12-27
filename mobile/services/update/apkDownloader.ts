/**
 * @file apkDownloader.ts
 * @description Resilient APK download manager (native Android daemon + Expo FileSystem fallback),
 * download warm-up, progress fan-out, and Android package installer bridge.
 * JS FileSystem fallback, integrity checks, and installer intents live in `./apkJsFallback`.
 */

import * as FileSystem from 'expo-file-system/legacy';
import { Linking, Platform } from 'react-native';
import native from '../../modules/notification-capture';
import { DownloadProgress, isTrustedGitHubUpdateUrl } from './releaseMetadata';
import {
  MIN_APK_BYTES,
  assertDownloadedApk,
  downloadApkViaFileSystem,
  launchApkInstaller,
  openInstallPermissionSettings,
} from './apkJsFallback';

export { launchApkInstaller, openInstallPermissionSettings };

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

const progressListeners = new Set<(progress: DownloadProgress) => void>();
let activeDownloadPromise: Promise<string> | null = null;
let activeDownloadUrl: string | null = null;

function broadcastProgress(progress: DownloadProgress): void {
  for (const listener of progressListeners) {
    listener(progress);
  }
}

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
  if (onProgress) progressListeners.add(onProgress);

  const existing = await checkExistingCompleteApk(expectedBytes);
  if (existing) {
    const total = expectedBytes || 1;
    broadcastProgress({
      totalBytes: total,
      downloadedBytes: total,
      percent: 100,
      bytesPerSecond: null,
      etaSeconds: 0,
      stage: 'ready',
    });
    if (onProgress) progressListeners.delete(onProgress);
    return existing;
  }

  if (activeDownloadPromise && activeDownloadUrl === downloadUrl) {
    try {
      return await activeDownloadPromise;
    } finally {
      if (onProgress) progressListeners.delete(onProgress);
    }
  }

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
          broadcastProgress({
            downloadedBytes: Number(ev.downloadedBytes || 0),
            totalBytes: Number(ev.totalBytes || expectedBytes || 0),
            percent: Number(ev.percent || 0),
            bytesPerSecond: typeof ev.bytesPerSecond === 'number' ? ev.bytesPerSecond : null,
            etaSeconds: typeof ev.etaSeconds === 'number' && ev.etaSeconds >= 0 ? ev.etaSeconds : null,
            stage: typeof ev.stage === 'string' ? ev.stage : 'downloading',
          });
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
      return await activeDownloadPromise;
    } finally {
      if (onProgress) progressListeners.delete(onProgress);
    }
  }

  const targetDir = FileSystem.cacheDirectory || FileSystem.documentDirectory || '';
  const localFileUri = `${targetDir}expense-tracker-update.apk`;
  activeDownloadUrl = downloadUrl;
  activeDownloadPromise = downloadApkViaFileSystem({
    downloadUrl,
    localFileUri,
    expectedBytes,
    versionLabel,
    onEmitProgress: broadcastProgress,
  }).finally(() => {
    activeDownloadPromise = null;
    activeDownloadUrl = null;
  });

  try {
    return await activeDownloadPromise;
  } finally {
    if (onProgress) progressListeners.delete(onProgress);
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

/** Downloads the release APK and opens the installer. */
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
