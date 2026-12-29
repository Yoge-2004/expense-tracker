/**
 * @file authAndAlertCoverage.test.ts
 * @description Pure Node Jest tests covering AuthInnerProvider inside AuthContext and AlertModalView.
 */
import React from 'react';

const mockStates: unknown[] = [];
let mockStateIdx = 0;
const mockSyncAppearanceFromCloud = jest.fn(() => Promise.resolve());
const mockSetCurrencyState = jest.fn();
let capturedOnSessionRestored: ((t: string, u: string, n: string) => void) | null = null;
let capturedClearAuthState: (() => void) | null = null;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    createContext: (defaultVal: unknown) => ({
      _currentValue: defaultVal,
      Provider: 'ContextProvider',
    }),
    useContext: () => undefined,
    useState: (initial: unknown) => {
      const idx = mockStateIdx++;
      if (!(idx in mockStates)) {
        mockStates[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setter = (next: unknown) => {
        mockStates[idx] =
          typeof next === 'function' ? (next as (...mockArgs: unknown[]) => unknown)(mockStates[idx]) : next;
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
    updateCurrency: jest.fn(() => Promise.resolve()),
    setCurrencyState: mockSetCurrencyState,
    syncAppearanceFromCloud: mockSyncAppearanceFromCloud,
    isStealthMode: false,
    toggleStealthMode: jest.fn(),
    themeColors: { primary: '#7c3aed' },
    activeFonts: {},
    backgroundAsset: null,
  }),
}));

jest.mock('../hooks/auth/useBiometricAuth', () => ({
  useBiometricAuth: (opts: { onSessionRestored: (t: string, u: string, n: string) => void }) => {
    capturedOnSessionRestored = opts.onSessionRestored;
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
  useAuthActions: (opts: { clearAuthState: () => void }) => {
    capturedClearAuthState = opts.clearAuthState;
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

jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

jest.mock('../components/primitives/ThemedText', () => ({
  ThemedText: 'ThemedText',
}));

import { AuthProvider } from '../context/auth/AuthContext';
import { AlertModalView } from '../context/alert/AlertModalView';
import type { ThemeColors } from '../constants/theme';

const mockColors = {
  card: '#111',
  border: '#222',
  primary: '#7c3aed',
  onPrimary: '#fff',
  text: '#fff',
  textMuted: '#aaa',
  inputBg: '#333',
  success: '#10b981',
  onSuccess: '#fff',
  danger: '#ef4444',
  onDanger: '#fff',
  warning: '#f59e0b',
  highlight: '#38bdf8',
} as unknown as ThemeColors;

function findElements(
  node: unknown,
  predicate: (el: React.ReactElement<Record<string, unknown>>) => boolean,
  acc: React.ReactElement<Record<string, unknown>>[] = []
): React.ReactElement<Record<string, unknown>>[] {
  if (!node || typeof node !== 'object') return acc;
  if (Array.isArray(node)) {
    for (const item of node) findElements(item, predicate, acc);
    return acc;
  }
  const el = node as React.ReactElement<Record<string, unknown>>;
  if (el.props) {
    if (predicate(el)) acc.push(el);
    findElements(el.props.children, predicate, acc);
  }
  return acc;
}

describe('AuthInnerProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStates.length = 0;
    mockStateIdx = 0;
    capturedOnSessionRestored = null;
    capturedClearAuthState = null;
  });

  it('initializes auth state, restores biometric session, swallows cloud sync error, and clears state', async () => {
    const outer = AuthProvider({ children: null, initialTheme: 'dark' });
    const innerEl = outer.props.children as React.ReactElement<{ children: React.ReactNode }>;
    const InnerFn = innerEl.type as (props: { children: React.ReactNode }) => React.ReactElement<{
      value: Record<string, unknown>;
    }>;

    const rendered = InnerFn({ children: null });
    expect(rendered.props.value.isLoading).toBe(true);
    expect(rendered.props.value.token).toBeNull();

    mockSyncAppearanceFromCloud.mockRejectedValueOnce(new Error('offline'));
    capturedOnSessionRestored?.('jwt-1', '42', 'Yoge');
    await Promise.resolve();
    expect(mockSyncAppearanceFromCloud).toHaveBeenCalledWith('42');
    expect(mockStates[1]).toBe('jwt-1');
    expect(mockStates[2]).toBe('42');
    expect(mockStates[3]).toBe('Yoge');

    capturedClearAuthState?.();
    expect(mockStates[1]).toBeNull();
    expect(mockStates[2]).toBeNull();
    expect(mockStates[3]).toBeNull();
    expect(mockStates[4]).toBeNull();
  });
});

describe('AlertModalView', () => {
  it('renders all alert types, button styles, stacked layout, and triggers callbacks', () => {
    const onDismiss = jest.fn();
    const onButtonPress = jest.fn();
    const fadeAnim = { _value: 1 } as never;
    const scaleAnim = { _value: 1 } as never;
    const renderView = AlertModalView as unknown as (props: Record<string, unknown>) => React.ReactElement;

    for (const type of ['success', 'error', 'destructive', 'warning', 'info', undefined] as const) {
      const tree = renderView({
        visible: true,
        config: { title: 'Notice', message: 'Body', type, buttons: [] },
        colors: mockColors,
        fadeAnim,
        scaleAnim,
        onDismiss,
        onButtonPress,
      });
      expect(tree).toBeTruthy();
    }

    const buttons = [
      { text: 'Delete', style: 'destructive' as const },
      { text: 'Accent', style: 'accent' as const },
      { text: 'Confirm', style: 'teal' as const },
      { text: 'Later', style: 'secondary' as const },
      { text: 'Cancel', style: 'cancel' as const },
      { text: 'OK' },
    ];
    const tree = renderView({
      visible: true,
      config: { title: 'Choose', type: 'warning', buttons },
      colors: mockColors,
      fadeAnim,
      scaleAnim,
      onDismiss,
      onButtonPress,
    });

    const closeBtn = findElements(tree, (el) => el.props.accessibilityLabel === 'Close alert')[0];
    (closeBtn.props.onPress as () => void)();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const confirmBtn = findElements(tree, (el) => el.props.accessibilityLabel === 'Confirm')[0];
    (confirmBtn.props.onPress as () => void)();
    expect(onButtonPress).toHaveBeenCalledWith(buttons[2]);
  });
});
