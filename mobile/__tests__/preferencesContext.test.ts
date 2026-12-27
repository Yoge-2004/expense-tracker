/**
 * @file preferencesContext.test.ts
 * @description Pure Node Jest tests for `PreferencesProvider`, `usePreferences`,
 * `useOptionalPreferences`, and `useOptionalActiveFonts` covering theme, stealth,
 * currency, fonts, custom theme apply/deactivate, and full appearance reset.
 */

let mockPrefsCtxVal: unknown = undefined;
const mockStates: unknown[] = [];
const mockRefs: Array<{ current: unknown }> = [];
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
    useEffect: () => undefined,
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
  };
});

const mockSafeStorageSet = jest.fn(() => Promise.resolve());
const mockPersistSavedTheme = jest.fn(() => Promise.resolve());
const mockApiRequest = jest.fn(() => Promise.resolve({}));
const mockPushCloud = jest.fn(() => Promise.resolve());
const mockMarkLocalEdit = jest.fn();
const mockLatestAppearanceRef = {
  current: { fontChoice: 'fraunces', customFontFamily: null, backgroundAsset: { type: 'preset', presetId: 'default' }, customPalette: null, theme: 'dark' },
};

jest.mock('../services/api', () => ({
  safeStorageSet: (...args: unknown[]) => mockSafeStorageSet(...args),
  persistSavedTheme: (...args: unknown[]) => mockPersistSavedTheme(...args),
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  getSession: jest.fn(() => Promise.resolve({ userId: null })),
}));

jest.mock('../context/theme/useAppearanceCloudBridge', () => ({
  useAppearanceCloudBridge: () => ({
    latestAppearanceRef: mockLatestAppearanceRef,
    markLocalEdit: mockMarkLocalEdit,
    pushAppearanceToCloud: mockPushCloud,
    syncAppearanceFromCloud: jest.fn(() => Promise.resolve()),
  }),
}));

jest.mock('../context/theme/preferencesHydration', () => ({
  hydrateStoredPreferences: jest.fn(() => Promise.resolve({})),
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

const renderProvider = (props: Record<string, unknown> = {}): PreferencesContextType => {
  mockStateIdx = 0;
  mockRefIdx = 0;
  const el = (PreferencesProvider as unknown as (p: Record<string, unknown>) => {
    props: { value: PreferencesContextType };
  })({ children: null, ...props });
  return el.props.value;
};

describe('PreferencesContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStates.length = 0;
    mockRefs.length = 0;
    mockStateIdx = 0;
    mockRefIdx = 0;
    mockPrefsCtxVal = undefined;
    mockLatestAppearanceRef.current.theme = 'dark';
    global.requestAnimationFrame = ((cb: () => void) => {
      cb();
      return 0;
    }) as typeof requestAnimationFrame;
  });

  it('guards usePreferences and exposes safe optional hooks outside provider', () => {
    expect(() => usePreferences()).toThrow('usePreferences must be used within a PreferencesProvider');
    expect(useOptionalPreferences()).toBeNull();
    expect(useOptionalActiveFonts()).toBeDefined();
  });

  it('toggles theme, stealth mode, and updates currency with optional API sync', async () => {
    const ctx = renderProvider({ initialTheme: 'dark' });

    await ctx.toggleTheme();
    expect(mockPersistSavedTheme).toHaveBeenCalledWith('light');
    expect(mockPushCloud).toHaveBeenCalledWith({ theme: 'light' });

    await ctx.toggleStealthMode();
    expect(mockSafeStorageSet).toHaveBeenCalledWith('app_stealth_mode', 'true');

    await ctx.updateCurrency('   ');
    expect(mockApiRequest).not.toHaveBeenCalled();

    await ctx.updateCurrency(' usd ', 'u-9');
    expect(mockApiRequest).toHaveBeenCalledWith('/users/u-9/currency', expect.objectContaining({ method: 'PUT' }));
    expect(mockSafeStorageSet).toHaveBeenCalledWith('user_currency', 'USD');

    ctx.setCurrencyState('EUR');
    expect(mockStates[2]).toBe('EUR');
  });

  it('manages fonts, custom theme apply/deactivate, background asset, palette, and reset', async () => {
    const ctx = renderProvider();

    await ctx.setFontChoice('inter');
    expect(mockSafeStorageSet).toHaveBeenCalledWith('app_font_choice', 'inter');

    await ctx.setCustomFont('MyFont', 'file:///font.ttf');
    expect(mockSafeStorageSet).toHaveBeenCalledWith('app_custom_font_uri', 'file:///font.ttf');

    await ctx.setBackgroundAsset({ type: 'preset', presetId: 'obsidian-gold' } as never);
    await ctx.setCustomPalette({ primary: '#123456' } as never);
    await ctx.applyCustomTheme();
    expect(mockSafeStorageSet).toHaveBeenCalledWith('app_custom_applied', 'true');

    await ctx.deactivateCustomTheme();
    expect(mockSafeStorageSet).toHaveBeenCalledWith('app_custom_applied', 'false');

    await ctx.resetAppearance();
    expect(mockMarkLocalEdit).toHaveBeenCalled();
    expect(mockPushCloud).toHaveBeenLastCalledWith(
      expect.objectContaining({ font: 'fraunces', customFont: null, palette: null })
    );
  });
});
