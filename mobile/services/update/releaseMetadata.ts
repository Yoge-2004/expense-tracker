/**
 * @file releaseMetadata.ts
 * @description Types, URL trust verification, semantic version comparison, GitHub release
 * mapping, local update cache, and release-note/transfer-rate formatters.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import native from '../../modules/notification-capture';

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

export const UPDATE_CACHE_KEY = '@expense_tracker/app_update_cache';
export const UPDATE_ETAG_KEY = '@expense_tracker/app_update_etag';
export const FALLBACK_RELEASES_URL = 'https://github.com/Yoge-2004/expense-tracker/releases';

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

/** Reads the Android device's preferred ABI list from the native module when available. */
export function getDeviceSupportedAbis(): string[] {
  try {
    if (typeof native?.getSupportedAbis === 'function') {
      const abis = native.getSupportedAbis();
      if (Array.isArray(abis)) {
        return abis.filter((a): a is string => typeof a === 'string' && a.trim().length > 0);
      }
    }
  } catch {
    // Fall back to universal APK when native module is unavailable (Expo Go / older builds).
  }
  return [];
}

function assetMatchesAbi(lowerName: string, abi: string): boolean {
  const normAbi = abi.trim().toLowerCase();
  if (!normAbi) return false;
  if (normAbi === 'x86' && lowerName.includes('x86_64')) return false;
  return (
    lowerName.includes(`-${normAbi}.apk`) ||
    lowerName.includes(`_${normAbi}.apk`) ||
    lowerName.includes(`.${normAbi}.apk`)
  );
}

/**
 * Selects the best APK release asset for the device's supported ABI list, falling back to
 * the universal APK (`expense-tracker.apk` / `*universal*.apk`) and then the first `.apk` asset.
 */
export function selectBestApkAsset(
  assets: GitHubReleaseAsset[] | null | undefined,
  supportedAbis: string[] = getDeviceSupportedAbis()
): GitHubReleaseAsset | null {
  if (!Array.isArray(assets)) return null;
  const apkAssets = assets.filter((a) => typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk'));
  if (apkAssets.length === 0) return null;

  for (const abi of supportedAbis) {
    const match = apkAssets.find((a) => assetMatchesAbi(a.name!.toLowerCase(), abi));
    if (match) return match;
  }

  const universal = apkAssets.find((a) => {
    const lower = a.name!.toLowerCase();
    return lower.includes('universal') || lower === 'expense-tracker.apk';
  });
  return universal || apkAssets[0];
}
/** Formats a version or release tag with a single leading `v` (e.g. `1.3.6` or `v1.3.7` → `v1.3.7`). */
export function formatVersionLabel(version: string | null | undefined): string {
  const cleaned = typeof version === 'string' ? version.trim().replace(/^v+/i, '') : '';
  return cleaned ? `v${cleaned}` : '';
}

/** Turns a GitHub "latest release" response into update info, judged against the installed version. */
export function releaseInfoFromGitHub(
  data: GitHubReleaseResponse | null | undefined,
  currentVersion: string,
  supportedAbis?: string[]
): AppReleaseInfo {
  const latestTag: string = typeof data?.tag_name === 'string' ? data.tag_name : '';
  const apkAsset = selectBestApkAsset(data?.assets, supportedAbis);
  const unfinished = data?.draft === true || data?.prerelease === true;

  return {
    hasUpdate: !!latestTag && !unfinished && isNewerVersion(currentVersion, latestTag),
    currentVersion,
    latestVersion: latestTag || currentVersion,
    releaseName: data?.name || latestTag || 'Latest Release',
    releaseUrl: isTrustedGitHubUpdateUrl(data?.html_url) ? data!.html_url! : FALLBACK_RELEASES_URL,
    apkDownloadUrl: isTrustedGitHubUpdateUrl(apkAsset?.browser_download_url)
      ? apkAsset!.browser_download_url!
      : null,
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
