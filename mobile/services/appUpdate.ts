/**
 * @file appUpdate.ts
 * @description Facade for GitHub release update checks, auto-update daemon config, and
 * in-app APK downloading/installation. Delegates SRP concerns to `services/update/*`.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  AppReleaseInfo,
  CURRENT_APP_VERSION,
  FALLBACK_RELEASES_URL,
  UPDATE_ETAG_KEY,
  loadCachedUpdate,
  releaseInfoFromGitHub,
  withCurrentVersion,
} from './update/releaseMetadata';
import { warmUpDownload } from './update/apkDownloader';

export * from './update/releaseMetadata';
export * from './update/autoUpdateConfig';
export * from './update/apkDownloader';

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
