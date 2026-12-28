/**
 * @file googleAuth.test.ts
 * @description Unit tests for `performGoogleSignIn()` covering native Google Sign-In SDK
 * success, coded error mappings, missing-module diagnostics, and web OAuth flows.
 */

const mockConfigure = jest.fn();
const mockHasPlayServices = jest.fn();
const mockSignIn = jest.fn();
const mockIsSuccessResponse = jest.fn();
const mockIsErrorWithCode = jest.fn();
const mockPromptAsync = jest.fn();

let mockAppOwnership: string | null = null;
let mockExecutionEnvironment: string | null = null;

jest.mock('expo-constants', () => ({
  __esModule: true,
  AppOwnership: { Expo: 'expo' },
  ExecutionEnvironment: { StoreClient: 'storeClient' },
  default: {
    get appOwnership() {
      return mockAppOwnership;
    },
    get executionEnvironment() {
      return mockExecutionEnvironment;
    },
  },
}));

jest.mock('expo-auth-session', () => ({
  ResponseType: { IdToken: 'id_token' },
  makeRedirectUri: jest.fn(() => 'expensetracker://auth'),
  AuthRequest: jest.fn().mockImplementation(() => ({
    promptAsync: (discovery: unknown) => mockPromptAsync(discovery),
  })),
}));

jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'fixed-nonce-uuid'),
}));

jest.mock('../constants/auth', () => ({
  GOOGLE_OAUTH_CONFIG: {
    webClientId: 'web-client-id.apps.googleusercontent.com',
    iosClientId: 'ios-client-id.apps.googleusercontent.com',
  },
}));

const mockNativeModule = {
  GoogleSignin: {
    configure: mockConfigure,
    hasPlayServices: mockHasPlayServices,
    signIn: mockSignIn,
  },
  isSuccessResponse: mockIsSuccessResponse,
  isErrorWithCode: mockIsErrorWithCode,
  statusCodes: {
    SIGN_IN_CANCELLED: 'CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES',
  },
};

jest.mock('@react-native-google-signin/google-signin', () => mockNativeModule, { virtual: true });

import { Platform } from 'react-native';
import { performGoogleSignIn } from '../services/googleAuth';

const originalOs = Platform.OS;

describe('performGoogleSignIn', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAppOwnership = null;
    mockExecutionEnvironment = null;
    mockHasPlayServices.mockResolvedValue(true);
    mockIsSuccessResponse.mockReturnValue(true);
    mockIsErrorWithCode.mockReturnValue(false);
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('configures native SDK, checks Play Services on Android, and returns idToken', async () => {
    mockSignIn.mockResolvedValue({ data: { idToken: 'google-id-token-123' } });

    const token = await performGoogleSignIn();

    expect(mockConfigure).toHaveBeenCalledWith(
      expect.objectContaining({
        webClientId: 'web-client-id.apps.googleusercontent.com',
        offlineAccess: false,
      })
    );
    expect(mockHasPlayServices).toHaveBeenCalledWith({ showPlayServicesUpdateDialog: true });
    expect(token).toBe('google-id-token-123');
  });

  it('skips Play Services check on iOS, throws on missing token, and returns null on non-success', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    mockSignIn.mockResolvedValueOnce({ data: { idToken: 'ios-tok' } });
    await expect(performGoogleSignIn()).resolves.toBe('ios-tok');
    expect(mockHasPlayServices).not.toHaveBeenCalled();

    mockSignIn.mockResolvedValue({ data: {} });
    await expect(performGoogleSignIn()).rejects.toThrow(/without an ID token/i);

    mockIsSuccessResponse.mockReturnValue(false);
    await expect(performGoogleSignIn()).resolves.toBeNull();
  });

  it('maps coded and uncoded native Google Sign-In errors to clear diagnostics', async () => {
    mockIsErrorWithCode.mockReturnValue(true);

    mockSignIn.mockRejectedValueOnce({ code: 'CANCELLED', message: 'cancelled' });
    await expect(performGoogleSignIn()).resolves.toBeNull();

    mockSignIn.mockRejectedValueOnce({ code: 'IN_PROGRESS', message: 'busy' });
    await expect(performGoogleSignIn()).rejects.toThrow(/already in progress/i);

    mockSignIn.mockRejectedValueOnce({ code: 'PLAY_SERVICES', message: 'missing' });
    await expect(performGoogleSignIn()).rejects.toThrow(/Play Services/i);

    mockSignIn.mockRejectedValueOnce({ code: 10, message: 'DEVELOPER_ERROR' });
    await expect(performGoogleSignIn()).rejects.toThrow(/SHA-1/i);

    mockSignIn.mockRejectedValueOnce({ code: 'developer_error', message: 'bad sha' });
    await expect(performGoogleSignIn()).rejects.toThrow(/SHA-1/i);

    mockSignIn.mockRejectedValueOnce({ code: 99, message: '' });
    await expect(performGoogleSignIn()).rejects.toThrow('Google Sign-In failed (99): Unknown error');

    mockIsErrorWithCode.mockReturnValue(false);
    mockSignIn.mockRejectedValueOnce(new Error('raw boom'));
    await expect(performGoogleSignIn()).rejects.toThrow('raw boom');
  });

  it('handles missing native module in Expo Go and standalone builds', async () => {
    jest.resetModules();
    jest.doMock('@react-native-google-signin/google-signin', () => {
      throw new Error('module not found');
    }, { virtual: true });
    let isolatedSignIn: () => Promise<string | null> = async () => null;
    jest.isolateModules(() => {
      ({ performGoogleSignIn: isolatedSignIn } = require('../services/googleAuth'));
    });

    mockAppOwnership = 'expo';
    await expect(isolatedSignIn()).rejects.toThrow(/Expo Go/i);

    mockAppOwnership = null;
    mockExecutionEnvironment = null;
    await expect(isolatedSignIn()).rejects.toThrow(/native module is unavailable/i);
  });

  it('handles web OAuth success, missing token, error variants, and cancellation', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });

    mockPromptAsync.mockResolvedValueOnce({ type: 'success', params: { id_token: 'web-tok-1' } });
    await expect(performGoogleSignIn()).resolves.toBe('web-tok-1');

    mockPromptAsync.mockResolvedValueOnce({
      type: 'success',
      params: {},
      authentication: { idToken: 'web-tok-2' },
    });
    await expect(performGoogleSignIn()).resolves.toBe('web-tok-2');

    mockPromptAsync.mockResolvedValueOnce({ type: 'success', params: {} });
    await expect(performGoogleSignIn()).rejects.toThrow(/no ID token/i);

    mockPromptAsync.mockResolvedValueOnce({ type: 'error', error: { message: 'popup closed' }, params: {} });
    await expect(performGoogleSignIn()).rejects.toThrow('Google Sign-In Error: popup closed');

    mockPromptAsync.mockResolvedValueOnce({ type: 'error', params: { error_description: 'access_denied' } });
    await expect(performGoogleSignIn()).rejects.toThrow('Google Sign-In Error: access_denied');

    mockPromptAsync.mockResolvedValueOnce({ type: 'error', params: {} });
    await expect(performGoogleSignIn()).rejects.toThrow('Google Sign-In Error: OAuth error');

    mockPromptAsync.mockResolvedValueOnce({ type: 'dismiss' });
    await expect(performGoogleSignIn()).resolves.toBeNull();
  });
});
