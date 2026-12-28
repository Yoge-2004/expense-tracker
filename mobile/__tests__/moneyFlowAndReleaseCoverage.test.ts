/**
 * @file moneyFlowAndReleaseCoverage.test.ts
 * @description Unit tests for moneyFlow rules and releaseMetadata helpers/cache.
 */

const mockAsyncStorage = {
  getItem: jest.fn(),
  setItem: jest.fn(),
};

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (...args: unknown[]) => mockAsyncStorage.getItem(...args),
    setItem: (...args: unknown[]) => mockAsyncStorage.setItem(...args),
  },
}));
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.4.0' } },
}));

import {
  custodyTotal,
  earnedTotal,
  effectiveMonth,
  isCustodyIncome,
  isEarnedIncome,
  kindOf,
  monthKey,
  monthLabel,
  netSpent,
  reimbursedTotal,
  shiftMonth,
} from '../utils/insights/moneyFlow';
import {
  DISPLAY_VERSION,
  FALLBACK_RELEASES_URL,
  formatDownloadEta,
  formatDownloadSpeed,
  formatReleaseNotes,
  isNewerVersion,
  isTrustedGitHubUpdateUrl,
  loadCachedUpdate,
  releaseInfoFromGitHub,
  saveCachedUpdate,
  softWrapLongWords,
  summariseReleaseNotes,
  withCurrentVersion,
} from '../services/update/releaseMetadata';

describe('moneyFlow', () => {
  it('handles month keys, shifting, and labels', () => {
    expect(monthKey(null)).toBe('');
    expect(monthKey('bad')).toBe('');
    expect(monthKey('2026-12-28')).toBe('2026-12');
    expect(monthKey(new Date(2026, 0, 15))).toBe('2026-01');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthLabel('2026-12')).toContain('2026');
  });

  it('classifies income kinds and aggregates earned, custody, reimbursed, and net spent', () => {
    expect(kindOf({ kind: 'NON_ACCOUNTABLE' })).toBe('CUSTODY');
    expect(kindOf({ kind: 'safekeeping' })).toBe('CUSTODY');
    expect(kindOf({ kind: 'REIMBURSEMENT' })).toBe('REIMBURSEMENT');
    expect(kindOf({ kind: 'BORROWED' })).toBe('BORROWED');
    expect(kindOf({ kind: 'SETTLEMENT' })).toBe('SETTLEMENT');
    expect(kindOf({ source: 'Monthly Salary' })).toBe('SALARY');
    expect(kindOf({ source: 'Freelance' })).toBe('OTHER');

    expect(effectiveMonth({ countsTowardMonth: '2027-01', incomeDate: '2026-12-30' })).toBe('2027-01');
    expect(effectiveMonth({ incomeDate: '2026-12-15' })).toBe('2026-12');

    const incomes = [
      { amount: 50000, kind: 'SALARY' },
      { amount: '2000', kind: 'OTHER' },
      { amount: 500, kind: 'REIMBURSEMENT' },
      { amount: 3000, kind: 'CUSTODY' },
      { amount: -100, kind: 'OTHER' },
      { amount: 'NaN', kind: 'OTHER' },
    ];
    expect(isEarnedIncome(incomes[0])).toBe(true);
    expect(isEarnedIncome(incomes[2])).toBe(false);
    expect(isCustodyIncome(incomes[3])).toBe(true);
    expect(earnedTotal(incomes)).toBe(52000);
    expect(custodyTotal(incomes)).toBe(3000);
    expect(reimbursedTotal(incomes)).toBe(500);
    expect(netSpent([{ amount: 1200 }, { amount: 'bad' }], incomes)).toBe(700);
    expect(netSpent([{ amount: 100 }], incomes)).toBe(0);
  });
});

describe('releaseMetadata', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('validates GitHub update URLs, versions, and transfer formatters', () => {
    expect(DISPLAY_VERSION).toBe('v1.4.0');
    expect(isTrustedGitHubUpdateUrl(null)).toBe(false);
    expect(isTrustedGitHubUpdateUrl('not-a-url')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('http://github.com/a')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('https://u:p@github.com/a')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('https://evil.com/a.apk')).toBe(false);
    expect(isTrustedGitHubUpdateUrl('https://objects.githubusercontent.com/a.apk')).toBe(true);

    expect(formatDownloadSpeed(0)).toBe('');
    expect(formatDownloadSpeed(512)).toBe('512 B/s');
    expect(formatDownloadSpeed(4096)).toBe('4 KB/s');
    expect(formatDownloadSpeed(2.5 * 1024 * 1024)).toBe('2.5 MB/s');

    expect(formatDownloadEta(null)).toBe('');
    expect(formatDownloadEta(12)).toBe('~12s left');
    expect(formatDownloadEta(125)).toBe('~2m 5s left');

    expect(isNewerVersion('1.4.0', 'v2.0.0')).toBe(true);
    expect(isNewerVersion('2.0.0', '1.9.9')).toBe(false);
    expect(isNewerVersion('1.4.0', '1.5.0')).toBe(true);
    expect(isNewerVersion('1.5.0', '1.4.9')).toBe(false);
    expect(isNewerVersion('1.4.0', '1.4.1')).toBe(true);
    expect(isNewerVersion('1.4.0', '1.4.0')).toBe(false);
  });

  it('maps GitHub releases, caches metadata, and formats notes', async () => {
    const info = releaseInfoFromGitHub(
      {
        tag_name: 'v1.5.0',
        name: 'Release 1.5',
        body: '## Highlights\n- Added [sync](https://github.com/x)\n',
        html_url: 'https://evil.com/r',
        assets: [
          {
            name: 'app.apk',
            browser_download_url: 'https://github.com/Yoge-2004/expense-tracker/releases/app.apk',
            size: 1024,
          },
        ],
      },
      '1.4.0'
    );
    expect(info.hasUpdate).toBe(true);
    expect(info.releaseUrl).toBe(FALLBACK_RELEASES_URL);
    expect(info.apkDownloadUrl).toContain('github.com');

    const draftInfo = releaseInfoFromGitHub({ draft: true, tag_name: 'v2.0.0' }, '1.4.0');
    expect(draftInfo.hasUpdate).toBe(false);
    expect(withCurrentVersion(info, '1.5.0').hasUpdate).toBe(false);

    mockAsyncStorage.getItem.mockResolvedValueOnce(JSON.stringify(info));
    expect(await loadCachedUpdate()).toEqual(info);
    mockAsyncStorage.getItem.mockResolvedValueOnce('{bad-json');
    expect(await loadCachedUpdate()).toBeNull();
    mockAsyncStorage.getItem.mockResolvedValueOnce(null);
    expect(await loadCachedUpdate()).toBeNull();

    mockAsyncStorage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(saveCachedUpdate(info)).resolves.toBeUndefined();

    expect(summariseReleaseNotes('## Title\n- **Bold** [link](https://x.com)')).toContain(
      '\u2022 Bold link'
    );
    expect(softWrapLongWords('https://example.com/very/long/path/segment/exceeding/limit')).toContain(
      '\u200B'
    );
    expect(formatReleaseNotes('## Notes\n- Item')).toContain('\u2022 Item');
  });
});
