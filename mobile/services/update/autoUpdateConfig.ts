/**
 * @file autoUpdateConfig.ts
 * @description Auto-update configuration persistence, install-permission onboarding state,
 * native Android update daemon synchronization, and native update event subscriptions.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import native from '../../modules/notification-capture';
import {
  AppReleaseInfo,
  AutoUpdateConfig,
  CURRENT_APP_VERSION,
  DEFAULT_AUTO_UPDATE_CONFIG,
  DownloadProgress,
  GitHubReleaseResponse,
  releaseInfoFromGitHub,
} from './releaseMetadata';

const AUTO_UPDATE_CONFIG_KEY = '@expense_tracker/auto_update_config_v1';
const INSTALL_ONBOARDING_KEY = '@expense_tracker/install_perm_onboarding_v1';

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

/** Reads persisted auto-update daemon preferences with safe defaults. */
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

/** Pushes current auto-update preferences to the native Android background update daemon. */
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

/** Merges and persists auto-update preferences, syncing the native Android daemon. */
export async function setAutoUpdateConfig(next: Partial<AutoUpdateConfig>): Promise<AutoUpdateConfig> {
  const current = await getAutoUpdateConfig();
  const merged: AutoUpdateConfig = { ...current, ...next };
  await AsyncStorage.setItem(AUTO_UPDATE_CONFIG_KEY, JSON.stringify(merged)).catch(() => undefined);
  syncNativeAutoUpdateDaemon(merged);
  return merged;
}

/** Refreshes the native "ready to install" notification when a verified APK is cached locally. */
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

/** Cancels any active native Android APK download in progress. */
export function cancelActiveUpdateDownload(): void {
  if (Platform.OS === 'android' && typeof native?.cancelApkDownload === 'function') {
    try {
      native.cancelApkDownload();
    } catch {
      // non-fatal
    }
  }
}

/** Subscribes to native Android auto-update progress, completion, error, and discovery events. */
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
