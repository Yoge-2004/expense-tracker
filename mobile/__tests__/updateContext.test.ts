/**
 * @file updateContext.test.ts
 * @description Pure Node Jest tests for `UpdateProvider` and `useUpdate` covering default
 * no-op context handlers, prompt visibility, download progress/lifecycle, cancellation,
 * install errors, and auto-update toggles.
 */

const mockStates: unknown[] = [];
let mockStateIdx = 0;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    createContext: (defaultVal: unknown) => ({ _currentValue: defaultVal }),
    useContext: (ctx: { _currentValue?: unknown }) => ctx._currentValue,
    useState: (initial: unknown) => {
      const idx = mockStateIdx++;
      if (!(idx in mockStates)) {
        mockStates[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setter = (next: unknown) => {
        mockStates[idx] = typeof next === 'function' ? (next as (...mockArgs: unknown[]) => unknown)(mockStates[idx]) : next;
      };
      return [mockStates[idx], setter];
    },
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
  };
});

const mockDownloadApk = jest.fn();
const mockCancelDownload = jest.fn();
const mockInstallApk = jest.fn();
const mockCanInstall = jest.fn(() => true);
const mockOpenSettings = jest.fn(() => Promise.resolve());
const mockSetOnboarding = jest.fn(() => Promise.resolve());
const mockSetAutoUpdateConfig = jest.fn(async (patch: Record<string, unknown>) => ({
  enabled: true,
  wifiOnly: false,
  ...patch,
}));

jest.mock('../services/appUpdate', () => ({
  DEFAULT_AUTO_UPDATE_CONFIG: { enabled: true, wifiOnly: true },
  canRequestPackageInstalls: () => mockCanInstall(),
  cancelActiveUpdateDownload: () => mockCancelDownload(),
  downloadUpdateApk: (...args: unknown[]) => mockDownloadApk(...args),
  installDownloadedApk: (...args: unknown[]) => mockInstallApk(...args),
  openInstallPermissionSettings: () => mockOpenSettings(),
  setAutoUpdateConfig: (patch: Record<string, unknown>) => mockSetAutoUpdateConfig(patch),
  setInitialInstallOnboardingDone: (done: boolean) => mockSetOnboarding(done),
}));

jest.mock('../context/update/useUpdateLifecycle', () => ({
  useUpdateLifecycle: jest.fn(),
}));

jest.mock('../components/update/UpdatePrompt', () => ({
  __esModule: true,
  default: 'UpdatePrompt',
}));

import { UpdateProvider, useUpdate, type UpdateContextValue } from '../context/update/UpdateContext';

const renderProvider = (): UpdateContextValue => {
  mockStateIdx = 0;
  const el = (UpdateProvider as unknown as (p: { children: null }) => {
    props: { value: UpdateContextValue };
  })({ children: null });
  return el.props.value;
};

describe('UpdateContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStates.length = 0;
    mockStateIdx = 0;
  });

  it('returns safe default context values and no-op callbacks via useUpdate outside provider', async () => {
    const def = useUpdate();
    expect(def.hasUpdate).toBe(false);
    expect(def.info).toBeNull();
    expect(def.openPrompt()).toBeUndefined();
    expect(def.closePrompt()).toBeUndefined();
    expect(await def.startDownload()).toBeUndefined();
    expect(def.cancelDownload()).toBeUndefined();
    expect(await def.installNow()).toBeUndefined();
    expect(def.installLater()).toBeUndefined();
    expect(def.dismissError()).toBeUndefined();
    expect(await def.openUnknownAppsSettings()).toBeUndefined();
    expect(def.dismissInstallSetup()).toBeUndefined();
    expect(await def.setAutoUpdateEnabled(true)).toBeUndefined();
    expect(await def.setAutoUpdateWifiOnly(false)).toBeUndefined();
  });

  it('manages prompt visibility, onboarding dismissal, and auto-update settings', async () => {
    const ctx = renderProvider();
    ctx.openPrompt();
    expect(mockStates[1]).toBe(true);
    ctx.closePrompt();
    expect(mockStates[1]).toBe(false);

    ctx.dismissInstallSetup();
    expect(mockSetOnboarding).toHaveBeenCalledWith(true);
    await ctx.openUnknownAppsSettings();
    expect(mockOpenSettings).toHaveBeenCalledTimes(1);

    await ctx.setAutoUpdateEnabled(false);
    expect(mockSetAutoUpdateConfig).toHaveBeenCalledWith({ enabled: false });
    await ctx.setAutoUpdateWifiOnly(false);
    expect(mockSetAutoUpdateConfig).toHaveBeenCalledWith({ wifiOnly: false });
  });

  it('handles APK download progress/success/errors, cancel, and installNow error recovery', async () => {
    await renderProvider().startDownload(); // no info guard
    await renderProvider().installNow(); // no readyFileUri guard

    mockStates[0] = {
      hasUpdate: true,
      currentVersion: '1.0.4',
      latestVersion: 'v1.0.5',
      apkDownloadUrl: 'https://example.com/app.apk',
      apkSize: 1024,
    };
    mockDownloadApk.mockImplementationOnce(async (_url: string, onProgress: (p: unknown) => void) => {
      onProgress({ downloadedBytes: 512, totalBytes: 1024, percent: 50, bytesPerSecond: 512, etaSeconds: 1, stage: 'downloading' });
      return 'file:///tmp/app.apk';
    });

    const ctx = renderProvider();
    await ctx.startDownload();
    expect(mockStates[3]).toEqual(expect.objectContaining({ percent: 50 }));
    expect(mockStates[5]).toBe('file:///tmp/app.apk');
    expect(mockStates[2]).toBe(false);

    mockDownloadApk.mockRejectedValueOnce(new Error('offline'));
    await ctx.startDownload();
    expect(mockStates[4]).toBe('offline');

    mockDownloadApk.mockRejectedValueOnce('raw dl err');
    await ctx.startDownload();
    expect(mockStates[4]).toBe('The download did not finish.');

    ctx.cancelDownload();
    expect(mockCancelDownload).toHaveBeenCalledTimes(1);
    expect(mockStates[3]).toBeNull();

    mockStates[5] = 'file:///tmp/app.apk';
    mockInstallApk.mockRejectedValueOnce(new Error('installer blocked'));
    await renderProvider().installNow();
    expect(mockStates[4]).toBe('installer blocked');

    mockInstallApk.mockRejectedValueOnce('raw install err');
    await renderProvider().installNow();
    expect(mockStates[4]).toBe('Could not launch package installer.');

    renderProvider().dismissError();
    expect(mockStates[4]).toBeNull();
    renderProvider().installLater();
    expect(mockStates[1]).toBe(false);
  });
});
