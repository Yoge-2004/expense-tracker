/**
 * @file mobileHardeningCoverage.test.ts
 * @description Unit tests covering self-healing `ErrorBoundary.openReleases()`,
 * dynamic Face Unlock / Fingerprint detection and `biometricsSecurityLevel: 'weak'`
 * in `useBiometricAuth`, and Android `PointerCursor` dispatch in
 * `useDesktopCursorAndFocusStyles`.
 */

const mockHookStates: unknown[] = [];
const mockHookEffects: Array<() => void | (() => void)> = [];
let mockHookStateIdx = 0;

jest.mock('react', () => {
  const actual = jest.requireActual('react');
  return {
    ...actual,
    useState: (initial: unknown) => {
      const idx = mockHookStateIdx++;
      if (!(idx in mockHookStates)) {
        mockHookStates[idx] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
      }
      const setter = (next: unknown) => {
        mockHookStates[idx] =
          typeof next === 'function'
            ? (next as (...mockArgs: unknown[]) => unknown)(mockHookStates[idx])
            : next;
      };
      return [mockHookStates[idx], setter];
    },
    useCallback: (fn: unknown) => fn,
    useEffect: (fn: () => void | (() => void)) => {
      mockHookEffects.push(fn);
    },
  };
});

const mockHasHardwareAsync = jest.fn();
const mockIsEnrolledAsync = jest.fn();
const mockSupportedTypesAsync = jest.fn();
const mockAuthenticateAsync = jest.fn();

jest.mock('expo-local-authentication', () => ({
  AuthenticationType: {
    FINGERPRINT: 1,
    FACIAL_RECOGNITION: 2,
    IRIS: 3,
  },
  hasHardwareAsync: (...args: unknown[]) => mockHasHardwareAsync(...args),
  isEnrolledAsync: (...args: unknown[]) => mockIsEnrolledAsync(...args),
  supportedAuthenticationTypesAsync: (...args: unknown[]) => mockSupportedTypesAsync(...args),
  authenticateAsync: (...args: unknown[]) => mockAuthenticateAsync(...args),
}));

const mockStorage = new Map<string, string>();
const mockApiRequest = jest.fn();
const mockSaveSession = jest.fn();

jest.mock('../services/api', () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(msg: string, status = 500) {
      super(msg);
      this.status = status;
    }
  },
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  isJwtExpired: () => false,
  safeStorageGet: jest.fn(async (k: string) => mockStorage.get(k) ?? null),
  safeStorageSet: jest.fn(async (k: string, v: string) => {
    mockStorage.set(k, v);
  }),
  safeStorageDelete: jest.fn(async (k: string) => {
    mockStorage.delete(k);
  }),
  saveSession: (...args: unknown[]) => mockSaveSession(...args),
}));

const mockApplyNativeAndroidCursor = jest.fn();
jest.mock('../modules/pointer-cursor', () => ({
  applyNativeAndroidCursor: (...args: unknown[]) => mockApplyNativeAndroidCursor(...args),
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(() => Promise.resolve()) }));

import { Linking, Platform } from 'react-native';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { useBiometricAuth } from '../hooks/auth/useBiometricAuth';
import { useDesktopCursorAndFocusStyles } from '../hooks/desktop/desktopCursorStyles';
import { FALLBACK_RELEASES_URL } from '../services/update/releaseMetadata';
import { Colors } from '../constants/theme';

function invokeBiometricHook(
  params: Parameters<typeof useBiometricAuth>[0] = {
    token: 'jwt-token',
    userId: 'u-1',
    userName: 'Yoge',
    onSessionRestored: jest.fn(),
  }
) {
  mockHookStateIdx = 0;
  return useBiometricAuth(params);
}

describe('ErrorBoundary self-healing release recovery', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('opens the GitHub releases URL and swallows Linking errors cleanly', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const boundary = new ErrorBoundary({ children: null });

    await boundary.openReleases();
    expect(openSpy).toHaveBeenCalledWith(FALLBACK_RELEASES_URL);

    openSpy.mockRejectedValueOnce(new Error('No browser'));
    await expect(boundary.openReleases()).resolves.toBeUndefined();
  });
});

describe('useBiometricAuth dynamic Face Unlock / Fingerprint & weak security level', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockHookStates.length = 0;
    mockHookEffects.length = 0;
    mockStorage.clear();
    mockHasHardwareAsync.mockResolvedValue(true);
    mockIsEnrolledAsync.mockResolvedValue(true);
    mockApiRequest.mockResolvedValue({ id: 'u-1' });
    mockSaveSession.mockResolvedValue(undefined);
  });

  it('detects Face Unlock only, Fingerprint only, and Face or Fingerprint dynamically', async () => {
    mockSupportedTypesAsync.mockResolvedValueOnce([2]);
    await invokeBiometricHook().checkBiometricsSupport();
    let state = invokeBiometricHook();
    expect(state.isBiometricsAvailable).toBe(true);
    expect(state.biometricLabel).toBe('Face Unlock');
    expect(state.biometricIcon).toBe('scan-outline');

    mockSupportedTypesAsync.mockResolvedValueOnce([1]);
    await invokeBiometricHook().checkBiometricsSupport();
    state = invokeBiometricHook();
    expect(state.biometricLabel).toBe('Fingerprint');
    expect(state.biometricIcon).toBe('finger-print-outline');

    mockSupportedTypesAsync.mockResolvedValueOnce([1, 2]);
    await invokeBiometricHook().checkBiometricsSupport();
    state = invokeBiometricHook();
    expect(state.biometricLabel).toBe('Face or Fingerprint');
    expect(state.biometricIcon).toBe('finger-print-outline');
  });

  it('passes biometricsSecurityLevel weak on both loginWithBiometrics and toggleBiometrics', async () => {
    mockAuthenticateAsync.mockResolvedValue({ success: true });
    const onSessionRestored = jest.fn();

    const enabled = await invokeBiometricHook({
      token: 'jwt-live',
      userId: 'u-42',
      userName: 'Yoge',
      onSessionRestored,
    }).toggleBiometrics(true);

    expect(enabled).toBe(true);
    expect(mockAuthenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ biometricsSecurityLevel: 'weak' })
    );

    const loggedIn = await invokeBiometricHook({
      token: null,
      userId: null,
      userName: null,
      onSessionRestored,
    }).loginWithBiometrics();

    expect(loggedIn).toBe(true);
    expect(mockAuthenticateAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        biometricsSecurityLevel: 'weak',
        disableDeviceFallback: false,
      })
    );
    expect(onSessionRestored).toHaveBeenCalledWith('jwt-live', 'u-42', 'Yoge');
  });
});

describe('useDesktopCursorAndFocusStyles native Android pointer dispatch', () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockHookEffects.length = 0;
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('dispatches applyNativeAndroidCursor on Android and skips on iOS', () => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    useDesktopCursorAndFocusStyles(Colors.dark, 'luxe', null);
    mockHookEffects.forEach((fn) => fn());
    expect(mockApplyNativeAndroidCursor).toHaveBeenCalledWith(
      'luxe',
      Colors.dark.primary,
      Colors.dark.surface,
      null
    );

    mockApplyNativeAndroidCursor.mockClear();
    mockHookEffects.length = 0;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    useDesktopCursorAndFocusStyles(Colors.dark, 'minimal', null);
    mockHookEffects.forEach((fn) => fn());
    expect(mockApplyNativeAndroidCursor).not.toHaveBeenCalled();
  });
});
