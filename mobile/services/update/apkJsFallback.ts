/**
 * @file apkJsFallback.ts
 * @description Expo FileSystem fallback downloader with retry backoff, EMA speed/ETA,
 * Android progress notification updates, downloaded APK integrity assertions, and
 * Android package-installer intent helpers (SRP).
 */

import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';
import native from '../../modules/notification-capture';
import { DownloadProgress } from './releaseMetadata';

/** Smallest plausible size for the app package; anything below is an error page, not an APK. */
export const MIN_APK_BYTES = 1_000_000;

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

export async function assertDownloadedApk(localFileUri: string, expectedBytes?: number | null): Promise<void> {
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

export async function downloadApkViaFileSystem(params: {
  downloadUrl: string;
  localFileUri: string;
  expectedBytes?: number | null;
  versionLabel: string;
  onEmitProgress: (progress: DownloadProgress) => void;
}): Promise<string> {
  const { downloadUrl, localFileUri, expectedBytes, versionLabel, onEmitProgress } = params;
  const maxAttempts = 4;

  try {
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
            onEmitProgress(p);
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
  }
}
