/**
 * @file preferencesContext.test.ts
 * @description Pure Node Jest tests for `PreferencesProvider`, `usePreferences`,
 * `useOptionalPreferences`, and `useOptionalActiveFonts` covering theme, stealth,
 * currency, fonts, custom theme apply/deactivate, hydration effects, error guards, and reset.
 */

let mockPrefsCtxVal: unknown = undefined;
const mockStates: unknown[] = [];
const mockRefs: Array<{ current: unknown }> = [];
const mockEffects: Array<() => void | (() => void)> = [];
let mockStateIdx = 0;
let mockRefIdx = 0;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    createContext: (defaultVal: unknown) => ({ _currentValue: defaultVal }),
    useContext: () => mockPrefsCtxVal,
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
    useRef: (initial: unknown) => {
      const idx = mockRefIdx++;
      if (!(idx in mockRefs)) mockRefs[idx] = { current: initial };
      return mockRefs[idx];
    },
    useEffect: (fn: () => void | (() => void)) => {
      mockEffects.push(fn);
    },
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
  };
});

const mockSafeStorageSet = jest.fn(() => Promise.resolve());
const mockPersistSavedTheme = jest.fn(() => Promise.resolve());
const mockApiRequest = jest.fn(() => Promise.resolve({}));
const mockGetSession = jest.fn(() => Promise.resolve({ userId: null as string | null }));
const mockPushCloud = jest.fn(() => Promise.resolve());
const mockSyncFromCloud = jest.fn(() => Promise.resolve());
const mockMarkLocalEdit = jest.fn();
const mockHydrate = jest.fn(() => Promise.resolve<Record<string, unknown>>({}));
const mockLatestAppearanceRef = {
  current: { fontChoice: 'fraunces', customFontFamily: null, backgroundAsset: { type: 'preset', presetId: 'default' }, customPalette: null, theme: 'dark' },
};

jest.mock('../services/api', () => ({
  safeStorageSet: (...args: unknown[]) => mockSafeStorageSet(...args),
  persistSavedTheme: (...args: unknown[]) => mockPersistSavedTheme(...args),
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  getSession: () => mockGetSession(),
}));

jest.mock('../context/theme/useAppearanceCloudBridge', () => ({
  useAppearanceCloudBridge: () => ({
    latestAppearanceRef: mockLatestAppearanceRef,
    markLocalEdit: mockMarkLocalEdit,
    pushAppearanceToCloud: mockPushCloud,
    syncAppearanceFromCloud: mockSyncFromCloud,
  }),
}));

jest.mock('../context/theme/preferencesHydration', () => ({
  hydrateStoredPreferences: () => mockHydrate(),
}));

jest.mock('../utils/bootTheme', () => ({
  buildBootTheme: jest.fn(() => ({})),
  writeBootTheme: jest.fn(),
}));

import {
  PreferencesProvider,
  useOptionalActiveFonts,
  useOptionalPreferences,
  usePreferences,
  type PreferencesContextType,
} from '../context/theme/PreferencesContext';
import { writeBootTheme } from '../utils/bootTheme';

const renderProvider = (props: Record<string, unknown> = {}): PreferencesContextType => {
  mockStateIdx = 0;
  mockRefIdx = 0;
  mockEffects.length = 0;
  const el = (PreferencesProvider as unknown as (p: Record<string, unknown>) => {
    props: { value: PreferencesContextType };
  })({ children: null, ...props });
  return el.props.value;
};

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('PreferencesContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStates.length = 0;
    mockRefs.length = 0;
    mockEffects.length = 0;
    mockStateIdx = 0;
    mockRefIdx = 0;
    mockPrefsCtxVal = undefined;
    mockLatestAppearanceRef.current.theme = 'dark';
    mockHydrate.mockResolvedValue({});
    mockGetSession.mockResolvedValue({ userId: null });
    mockSafeStorageSet.mockResolvedValue(undefined);
    mockPersistSavedTheme.mockResolvedValue(undefined);
    global.requestAnimationFrame = ((cb: () => void) => {
      cb();
      return 0;
    }) as typeof requestAnimationFrame;
  });

  it('guards usePreferences and exposes active/optional hooks', () => {
    expect(() => usePreferences()).toThrow('usePreferences must be used within a PreferencesProvider');
    expect(useOptionalPreferences()).toBeNull();
    expect(useOptionalActiveFonts()).toBeDefined();
    mockPrefsCtxVal = { theme: 'light', activeFonts: { display: 'F' } };
    expect(usePreferences()).toBe(mockPrefsCtxVal);
    expect(useOptionalPreferences()).toBe(mockPrefsCtxVal);
    expect(useOptionalActiveFonts()).toEqual({ display: 'F' });
  });

  it('hydrates stored preferences, triggers cloud sync, syncs initialTheme, and handles errors', async () => {
    mockHydrate.mockResolvedValueOnce({
      theme: 'light',
      isStealthMode: true,
      currency: 'USD',
      customFontFamily: 'CustomSans',
      fontChoice: 'inter',
      backgroundAsset: { type: 'preset', presetId: 'obsidian-gold' },
      customPalette: { primary: '#112233' },
      isCustomApplied: true,
    });
    mockGetSession.mockResolvedValueOnce({ userId: 'user-7' });

    renderProvider({ initialTheme: 'light' });
    const cleanups = mockEffects.map((fn) => fn());
    await flush();

    expect(mockStates[0]).toBe('light');
    expect(mockStates[1]).toBe(true);
    expect(mockStates[2]).toBe('USD');
    expect(mockStates[3]).toBe('inter');
    expect(mockStates[4]).toBe('CustomSans');
    expect(mockStates[7]).toBe(true);
    expect(mockStates[8]).toBe(true);
    expect(mockSyncFromCloud).toHaveBeenCalledWith('user-7');
    expect(writeBootTheme).toHaveBeenCalled();

    const rerendered = renderProvider({ initialTheme: 'dark', initialCustomApplied: true });
    mockEffects.forEach((fn) => fn());
    await flush();
    expect(mockStates[0]).toBe('dark');
    expect(rerendered.activeFonts).toBeDefined();
    expect(rerendered.themeColors).toBeDefined();
    cleanups.forEach((c) => typeof c === 'function' && c());

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockHydrate.mockRejectedValueOnce(new Error('disk fail'));
    mockGetSession.mockRejectedValueOnce(new Error('session fail'));
    renderProvider();
    mockEffects.forEach((fn) => fn());
    await flush();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Error hydrating preferences'), expect.any(Error));
    warnSpy.mockRestore();
  });

  it('toggles theme (with re-entrancy guard), stealth mode, and updates currency with optional API sync', async () => {
    const queued: Array<() => void> = [];
    global.requestAnimationFrame = ((cb: () => void) => {
      queued.push(cb);
      return 0;
    }) as typeof requestAnimationFrame;
    const ctx = renderProvider({ initialTheme: 'dark' });

    await ctx.toggleTheme();
    await ctx.toggleTheme(); // ignored while re-entrancy lock is held
    expect(mockPersistSavedTheme).toHaveBeenCalledTimes(1);
    queued.forEach((cb) => cb());
    expect(mockPersistSavedTheme).toHaveBeenCalledWith('light');
    expect(mockPushCloud).toHaveBeenCalledWith({ theme: 'light' });

    await ctx.toggleStealthMode();
    expect(mockSafeStorageSet).toHaveBeenCalledWith('app_stealth_mode', 'true');
    await ctx.toggleStealthMode();
    expect(mockSafeStorageSet).toHaveBeenCalledWith('app_stealth_mode', 'false');

    await ctx.updateCurrency('   ');
    expect(mockApiRequest).not.toHaveBeenCalled();

    await ctx.updateCurrency(' usd ', 'u-9');
    expect(mockApiRequest).toHaveBeenCalledWith('/users/u-9/currency', expect.objectContaining({ method: 'PUT' }));
    expect(mockSafeStorageSet).toHaveBeenCalledWith('user_currency', 'USD');

    ctx.setCurrencyState('EUR');
    expect(mockStates[2]).toBe('EUR');
  });

  it('manages fonts, custom theme apply/deactivate, background asset, palette, reset, and storage failures', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const ctx = renderProvider();

    await ctx.setFontChoice('inter');
    await ctx.setCustomFont('MyFont', 'file:///font.ttf');
    await ctx.setBackgroundAsset({ type: 'preset', presetId: 'obsidian-gold' } as never);
    await ctx.setCustomPalette({ primary: '#123456' } as never);
    await ctx.applyCustomTheme();
    await ctx.deactivateCustomTheme();
    await ctx.resetAppearance();
    expect(mockMarkLocalEdit).toHaveBeenCalled();

    mockSafeStorageSet.mockRejectedValue(new Error('quota'));
    mockPersistSavedTheme.mockRejectedValueOnce(new Error('theme fail'));
    await ctx.toggleTheme();
    await ctx.updateCurrency('GBP');
    await ctx.setFontChoice('inter');
    await ctx.setCustomFont('FailFont');
    await ctx.setBackgroundAsset({ type: 'preset', presetId: 'default' } as never);
    await ctx.setCustomPalette(null);
    await ctx.applyCustomTheme();
    await ctx.deactivateCustomTheme();
    await ctx.resetAppearance();
    await flush();

    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
