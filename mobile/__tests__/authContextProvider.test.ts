/**
 * @file authContextProvider.test.ts
 * @description Pure Node Jest tests for `AuthProvider`, `AuthInnerProvider`, and `useAuth`
 * covering context composition, biometric restoration, clearAuthState, and currency delegation.
 */

let mockAuthContextValue: unknown = undefined;
const mockStates: unknown[] = [];
let mockStateIdx = 0;

let capturedBiometricOpts: { onSessionRestored?: (t: string, u: string, n: string) => void } = {};
let capturedActionOpts: { clearAuthState?: () => void } = {};

const mockUpdateCurrency = jest.fn(() => Promise.resolve());
const mockSetCurrencyState = jest.fn();
const mockSyncAppearanceFromCloud = jest.fn(() => Promise.resolve());

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    createContext: (defaultVal: unknown) => ({ _currentValue: defaultVal }),
    useContext: () => mockAuthContextValue,
    useState: (initial: unknown) => {
      const idx = mockStateIdx++;
      if (!(idx in mockStates)) {
        mockStates[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setter = (next: unknown) => {
        mockStates[idx] =
          typeof next === 'function'
            ? (next as (...mockArgs: unknown[]) => unknown)(mockStates[idx])
            : next;
      };
      return [mockStates[idx], setter];
    },
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
  };
});

jest.mock('../context/theme/PreferencesContext', () => ({
  PreferencesProvider: 'PreferencesProvider',
  usePreferences: () => ({
    theme: 'dark',
    toggleTheme: jest.fn(),
    currency: 'INR',
    updateCurrency: mockUpdateCurrency,
    isStealthMode: false,
    toggleStealthMode: jest.fn(),
    themeColors: { primary: '#DAA5CB' },
    activeFonts: {},
    backgroundAsset: null,
    setCurrencyState: mockSetCurrencyState,
    syncAppearanceFromCloud: mockSyncAppearanceFromCloud,
  }),
}));

jest.mock('../hooks/auth/useBiometricAuth', () => ({
  useBiometricAuth: (opts: { onSessionRestored?: (t: string, u: string, n: string) => void }) => {
    capturedBiometricOpts = opts;
    return {
      isBiometricsAvailable: true,
      isBiometricEnabled: false,
      checkBiometricsSupport: jest.fn(),
      saveBiometricCredentials: jest.fn(),
      loginWithBiometrics: jest.fn(),
      toggleBiometrics: jest.fn(),
    };
  },
}));

jest.mock('../context/auth/useAuthActions', () => ({
  useAuthActions: (opts: { clearAuthState?: () => void }) => {
    capturedActionOpts = opts;
    return {
      refreshUserProfile: jest.fn(),
      loginWithGoogle: jest.fn(),
      login: jest.fn(),
      sendSignupOtp: jest.fn(),
      register: jest.fn(),
      logout: jest.fn(),
      updateUserProfile: jest.fn(),
      updateUserName: jest.fn(),
    };
  },
}));

jest.mock('../context/auth/useAuthSessionLifecycle', () => ({
  useAuthSessionLifecycle: jest.fn(),
}));

import { AuthProvider, useAuth } from '../context/auth/AuthContext';

describe('AuthContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStates.length = 0;
    mockStateIdx = 0;
    mockAuthContextValue = undefined;
    capturedBiometricOpts = {};
    capturedActionOpts = {};
  });

  it('throws when useAuth is called outside AuthProvider', () => {
    expect(() => useAuth()).toThrow('useAuth must be used within an AuthProvider');
  });

  it('wraps children in PreferencesProvider and runs AuthInnerProvider callbacks', () => {
    const el = (AuthProvider as unknown as (p: Record<string, unknown>) => {
      props: {
        initialTheme?: string;
        initialCustomApplied?: boolean;
        children: { type: (p: { children: unknown }) => { props: { value: Record<string, unknown> } }; props: { children: unknown } };
      };
    })({
      children: null,
      initialTheme: 'light',
      initialCustomApplied: true,
    });
    expect(el.props.initialTheme).toBe('light');
    expect(el.props.initialCustomApplied).toBe(true);

    const inner = el.props.children.type(el.props.children.props);
    expect(inner.props.value.isLoading).toBe(true);
    expect(inner.props.value.isBiometricsAvailable).toBe(true);

    capturedBiometricOpts.onSessionRestored?.('tok-bio', 'u-99', 'Yoge');
    expect(mockSyncAppearanceFromCloud).toHaveBeenCalledWith('u-99');

    capturedActionOpts.clearAuthState?.();
    expect(mockStates.slice(1, 5)).toEqual([null, null, null, null]);
  });

  it('merges auth and preferences state and delegates updateCurrency with active userId', async () => {
    mockAuthContextValue = {
      isLoading: false,
      token: 'jwt-1',
      userId: 'u-42',
      userName: 'Yoge',
      profilePicture: null,
    };

    const ctx = useAuth();
    expect(ctx.userId).toBe('u-42');
    expect(ctx.theme).toBe('dark');
    expect(ctx.currency).toBe('INR');

    await ctx.updateCurrency('USD');
    expect(mockUpdateCurrency).toHaveBeenCalledWith('USD', 'u-42');
  });
});
