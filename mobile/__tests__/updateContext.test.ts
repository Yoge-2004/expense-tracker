/**
 * @file updateContext.test.ts
 * @description Pure Node Jest tests for `UpdateProvider` and `useUpdate` covering
 * default context callbacks, prompt visibility, setup-only mode, download lifecycle, cancellation,
 * non-Error fallbacks, install errors, and auto-update toggles.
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

const renderProviderEl = () => {
  mockStateIdx = 0;
  return (UpdateProvider as unknown as (p: { children: null }) => {
    props: { value: UpdateContextValue; children: unknown[] };
  })({ children: null });
};

const renderProvider = (): UpdateContextValue => renderProviderEl().props.value;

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
    expect(await def.setAutoUpdateWifiOnly(true)).toBeUndefined();
  });

  it('manages prompt visibility, onboarding dismissal, setup-only prompt, and auto-update settings', async () => {
    const ctx = renderProvider();
    await ctx.startDownload(); // no-op when info is null
    await ctx.installNow(); // no-op when readyFileUri is null
    ctx.openPrompt();
    expect(mockStates[1]).toBe(true);
    ctx.closePrompt();
    expect(mockStates[1]).toBe(false);

    mockStates[7] = true; // installSetupVisible with info=null
    const promptEl = renderProviderEl().props.children[1] as {
      props: { setupOnly: boolean; onClose: () => void };
    };
    expect(promptEl.props.setupOnly).toBe(true);
    promptEl.props.onClose();

    ctx.dismissInstallSetup();
    expect(mockSetOnboarding).toHaveBeenCalledWith(true);
    await ctx.openUnknownAppsSettings();
    expect(mockOpenSettings).toHaveBeenCalledTimes(1);

    await ctx.setAutoUpdateEnabled(false);
    expect(mockSetAutoUpdateConfig).toHaveBeenCalledWith({ enabled: false });
    await ctx.setAutoUpdateWifiOnly(false);
    expect(mockSetAutoUpdateConfig).toHaveBeenCalledWith({ wifiOnly: false });
  });

  it('handles APK download success, missing apkSize, error/non-Error, cancel, and installNow recovery', async () => {
    mockStates[0] = {
      hasUpdate: true,
      currentVersion: '1.0.4',
      latestVersion: 'v1.0.5',
      apkDownloadUrl: 'https://example.com/app.apk',
    };
    mockDownloadApk.mockImplementationOnce(async (_url: string, onProgress: (p: unknown) => void) => {
      onProgress({ downloadedBytes: 10, totalBytes: 100, percent: 10, bytesPerSecond: 10, etaSeconds: 9, stage: 'downloading' });
      return 'file:///tmp/app.apk';
    });

    const ctx = renderProvider();
    await ctx.startDownload();
    expect(mockStates[5]).toBe('file:///tmp/app.apk');
    expect(mockStates[2]).toBe(false);

    const promptWithInfo = renderProviderEl().props.children[1] as {
      props: { setupOnly: boolean; onClose: () => void };
    };
    expect(promptWithInfo.props.setupOnly).toBe(false);
    promptWithInfo.props.onClose();

    mockDownloadApk.mockRejectedValueOnce(new Error('offline'));
    await ctx.startDownload();
    expect(mockStates[4]).toBe('offline');

    mockDownloadApk.mockRejectedValueOnce('raw download failure');
    await ctx.startDownload();
    expect(mockStates[4]).toBe('The download did not finish.');

    ctx.cancelDownload();
    expect(mockCancelDownload).toHaveBeenCalledTimes(1);
    expect(mockStates[3]).toBeNull();

    mockStates[5] = 'file:///tmp/app.apk';
    mockInstallApk.mockRejectedValueOnce(new Error('installer blocked'));
    await renderProvider().installNow();
    expect(mockStates[4]).toBe('installer blocked');

    mockInstallApk.mockRejectedValueOnce('raw install failure');
    await renderProvider().installNow();
    expect(mockStates[4]).toBe('Could not launch package installer.');

    renderProvider().dismissError();
    expect(mockStates[4]).toBeNull();
    renderProvider().installLater();
    expect(mockStates[1]).toBe(false);
  });
});
