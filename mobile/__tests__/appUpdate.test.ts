jest.mock('expo-file-system/legacy', () => ({}));
jest.mock('expo-intent-launcher', () => ({}));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.4' } } }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (k: string) => (k in store ? store[k] : null)),
      setItem: jest.fn(async (k: string, v: string) => { store[k] = v; }),
    },
  };
});

import {
  APP_UPDATE_ROUTE,
  DEFAULT_AUTO_UPDATE_CONFIG,
  formatDownloadEta,
  formatDownloadSpeed,
  getAutoUpdateConfig,
  isNewerVersion,
  loadCachedUpdate,
  releaseInfoFromGitHub,
  saveCachedUpdate,
  setAutoUpdateConfig,
  summariseReleaseNotes,
  formatReleaseNotes, formatVersionLabel,
  softWrapLongWords,
  withCurrentVersion,
} from '../services/appUpdate';

const release = (over: Record<string, unknown> = {}) => ({
  tag_name: 'v1.0.5',
  name: 'Expense Tracker 1.0.5',
  html_url: 'https://github.com/Yoge-2004/expense-tracker/releases/tag/v1.0.5',
  body: '## What is new\n- Faster ledger\n- Update notices',
  published_at: '2026-10-21T10:00:00Z',
  assets: [
    { name: 'notes.txt', browser_download_url: 'https://github.com/Yoge-2004/expense-tracker/releases/download/v1.0.5/notes.txt', size: 10 },
    { name: 'expense-tracker-1.0.5.apk', browser_download_url: 'https://github.com/Yoge-2004/expense-tracker/releases/download/v1.0.5/app.apk', size: 52_428_800 },
  ],
  ...over,
});

describe('isNewerVersion', () => {
  it('compares numbers, not text', () => {
    expect(isNewerVersion('1.0.4', 'v1.0.5')).toBe(true);
    expect(isNewerVersion('1.9.9', 'v1.10.0')).toBe(true);
    expect(isNewerVersion('1.0.5', 'v1.0.5')).toBe(false);
    expect(isNewerVersion('1.0.5', 'v1.0.4')).toBe(false);
  });
});

describe('releaseInfoFromGitHub', () => {
  it('reports an update with the APK to install when the release is newer', () => {
    const info = releaseInfoFromGitHub(release(), '1.0.4');
    expect(info.hasUpdate).toBe(true);
    expect(info.latestVersion).toBe('v1.0.5');
    expect(info.apkDownloadUrl).toBe('https://github.com/Yoge-2004/expense-tracker/releases/download/v1.0.5/app.apk');
    expect(info.apkSize).toBe(52_428_800);
  });

  it('reports no update when the installed version is current or newer', () => {
    expect(releaseInfoFromGitHub(release(), '1.0.5').hasUpdate).toBe(false);
    expect(releaseInfoFromGitHub(release(), '1.1.0').hasUpdate).toBe(false);
  });

  it('never offers a draft or pre-release', () => {
    expect(releaseInfoFromGitHub(release({ draft: true }), '1.0.4').hasUpdate).toBe(false);
    expect(releaseInfoFromGitHub(release({ prerelease: true }), '1.0.4').hasUpdate).toBe(false);
  });

  it('copes with a release that has no APK or no tag', () => {
    expect(releaseInfoFromGitHub(release({ assets: [] }), '1.0.4').apkDownloadUrl).toBeNull();
    expect(releaseInfoFromGitHub({}, '1.0.4').hasUpdate).toBe(false);
    expect(releaseInfoFromGitHub(null, '1.0.4').hasUpdate).toBe(false);
  });
});

describe('withCurrentVersion', () => {
  it('stops reporting an update once the app has been updated to that version', () => {
    const info = releaseInfoFromGitHub(release(), '1.0.4');
    expect(withCurrentVersion(info, '1.0.4').hasUpdate).toBe(true);
    expect(withCurrentVersion(info, '1.0.5').hasUpdate).toBe(false);
  });

  it('never reports an update from a failed check', () => {
    const failed = { ...releaseInfoFromGitHub(release(), '1.0.4'), checkFailed: true };
    expect(withCurrentVersion(failed, '1.0.4').hasUpdate).toBe(false);
  });
});

describe('update cache', () => {
  it('returns what was saved, so a known update still shows offline', async () => {
    expect(await loadCachedUpdate()).toBeNull();
    const info = releaseInfoFromGitHub(release(), '1.0.4');
    await saveCachedUpdate(info);
    expect(await loadCachedUpdate()).toEqual(info);
  });
});

describe('summariseReleaseNotes', () => {
  it('turns markdown into a few plain lines', () => {
    expect(summariseReleaseNotes('## What is new\n- Faster ledger\n* [Update notices](https://x.test)\n\n**Bold** `code`'))
      .toBe('What is new\n\u2022 Faster ledger\n\u2022 Update notices\nBold code');
  });

  it('keeps only the first lines and tolerates empty notes', () => {
    const many = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n');
    expect(summariseReleaseNotes(many, 3)).toBe('line 1\nline 2\nline 3');
    expect(summariseReleaseNotes('')).toBe('');
  });
});

describe('push route', () => {
  it('matches the route the server sends', () => {
    expect(APP_UPDATE_ROUTE).toBe('app-update');
  });
});

describe('release notes layout', () => {
  it('lets long unbroken words wrap instead of running off the screen', () => {
    const url = 'https://github.com/Yoge-2004/expense-tracker/compare/v1.0.6...v1.0.7-with-a-very-long-suffix';
    const wrapped = softWrapLongWords(`Full changelog: ${url}`);

    expect(wrapped.replace(/\u200B/g, '')).toBe(`Full changelog: ${url}`);
    wrapped.split(/\s+/).forEach((word) => {
      word.split('\u200B').forEach((piece) => expect(piece.length).toBeLessThanOrEqual(25));
    });
  });

  it('leaves ordinary text untouched', () => {
    expect(softWrapLongWords('Faster ledger and smoother theme switch')).toBe('Faster ledger and smoother theme switch');
  });

  it('keeps every line of the notes so the popup can scroll', () => {
    const many = Array.from({ length: 20 }, (_, i) => `- change ${i + 1}`).join('\n');
    expect(formatReleaseNotes(many).split('\n')).toHaveLength(20);
  });
});

describe('speed, ETA & auto-update daemon config', () => {
  it('formats download speeds and ETAs cleanly', () => {
    expect(formatDownloadSpeed(0)).toBe('');
    expect(formatDownloadSpeed(512 * 1024)).toBe('512 KB/s');
    expect(formatDownloadSpeed(3.5 * 1024 * 1024)).toBe('3.5 MB/s');
    expect(formatDownloadEta(0)).toBe('');
    expect(formatDownloadEta(9)).toBe('~9s left');
    expect(formatDownloadEta(75)).toBe('~1m 15s left');
  });

  it('persists auto-update daemon config with sensible defaults', async () => {
    const initial = await getAutoUpdateConfig();
    expect(initial).toEqual(DEFAULT_AUTO_UPDATE_CONFIG);

    const updated = await setAutoUpdateConfig({ enabled: false, wifiOnly: true });
    expect(updated.enabled).toBe(false);
    expect(updated.wifiOnly).toBe(true);
    expect(await getAutoUpdateConfig()).toEqual(updated);
  });
});

describe('ABI-aware APK selection', () => {
  const base = release().assets[1].browser_download_url.replace('app.apk', '');
  const splitAssets = [
    { name: 'expense-tracker-x86_64.apk', browser_download_url: `${base}expense-tracker-x86_64.apk`, size: 22_000_000 },
    { name: 'expense-tracker-armeabi-v7a.apk', browser_download_url: `${base}expense-tracker-armeabi-v7a.apk`, size: 17_000_000 },
    { name: 'expense-tracker-arm64-v8a.apk', browser_download_url: `${base}expense-tracker-arm64-v8a.apk`, size: 19_000_000 },
    { name: 'expense-tracker.apk', browser_download_url: `${base}expense-tracker.apk`, size: 41_600_000 },
  ];

  it('picks arm64-v8a APK when device reports arm64-v8a first', () => {
    const info = releaseInfoFromGitHub(release({ assets: splitAssets }), '1.0.4', ['arm64-v8a', 'armeabi-v7a']);
    expect(info.apkName).toBe('expense-tracker-arm64-v8a.apk');
    expect(info.apkSize).toBe(19_000_000);
  });

  it('picks armeabi-v7a APK on 32-bit ARM devices', () => {
    const info = releaseInfoFromGitHub(release({ assets: splitAssets }), '1.0.4', ['armeabi-v7a']);
    expect(info.apkName).toBe('expense-tracker-armeabi-v7a.apk');
  });

  it('does not falsely match x86 to x86_64 and falls back to universal APK', () => {
    const info = releaseInfoFromGitHub(release({ assets: splitAssets }), '1.0.4', ['x86']);
    expect(info.apkName).toBe('expense-tracker.apk');
  });

  it('falls back to universal APK when no ABI matches or ABI list is empty', () => {
    const info = releaseInfoFromGitHub(release({ assets: splitAssets }), '1.0.4', []);
    expect(info.apkName).toBe('expense-tracker.apk');
  });
});
describe('formatVersionLabel', () => {
  it('ensures a single leading v without duplicating existing prefixes', () => {
    expect(formatVersionLabel('1.3.6')).toBe('v1.3.6');
    expect(formatVersionLabel('v1.3.7')).toBe('v1.3.7');
    expect(formatVersionLabel('vv1.3.7')).toBe('v1.3.7');
    expect(formatVersionLabel('V1.3.7')).toBe('v1.3.7');
    expect(formatVersionLabel('')).toBe('');
  });
});
