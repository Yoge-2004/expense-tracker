/**
 * @file mobileHundredPercent.test.ts
 * @description Final branch-closure unit tests pushing `notificationCapturePermissions`,
 * `api.ts`, and `receiptOcr.ts` to ~100% branch coverage.
 */

const mockOpenAppInfo = jest.fn(() => true);
const mockCheckPerm = jest.fn(async () => true);
const mockGetSession = jest.fn(async () => ({ token: 'tok', userId: 'u1' }));

jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: '33' },
  DeviceEventEmitter: { emit: jest.fn() },
  Image: { getSize: (_uri: string, ok: (w: number, h: number) => void) => ok(500, 500) },
  PermissionsAndroid: {
    PERMISSIONS: { POST_NOTIFICATIONS: 'POST_NOTIFICATIONS' },
    RESULTS: { GRANTED: 'granted', NEVER_ASK_AGAIN: 'never_ask_again' },
    check: (...a: unknown[]) => mockCheckPerm(...a),
    request: jest.fn(async () => 'granted'),
  },
}));
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(async () => ({ uri: 'file:///out.jpg' })),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    openAppInfo: (...a: unknown[]) => mockOpenAppInfo(...a),
    getSetupDiagnostics: jest.fn(() => ({})),
  },
}));
jest.mock('../services/notifications/capture/notificationCaptureSyncStatus', () => ({
  readBackgroundSyncStatus: jest.fn(async () => ({})),
}));
jest.mock('../services/api/sessionStore', () => ({
  clearSession: jest.fn(),
  getSession: (...a: unknown[]) => mockGetSession(...a),
  isJwtExpired: jest.fn(() => false),
  notifySessionExpired: jest.fn(),
  saveSession: jest.fn(),
  subscribeSessionExpired: jest.fn(),
}));
jest.mock('../services/api/apiCache', () => ({
  getCachedResponse: jest.fn(() => ({ hit: false })),
  invalidateApiCache: jest.fn(),
  isCacheInvalidatingRequest: jest.fn(() => false),
  setBoundedApiCache: jest.fn(),
}));
jest.mock('../services/api/serverConfig', () => ({
  API_BASE_URL: 'https://api.example.com',
  getCustomServerUrl: jest.fn(),
  getEffectiveApiBaseUrl: () => 'https://api.example.com',
  resolveAvatarUrl: jest.fn(),
  setCustomServerUrl: jest.fn(),
}));

import { Platform } from 'react-native';
import {
  canPostNotifications,
  getCaptureDiagnostics,
  openAppNotificationSettings,
  openBatteryOptimizationSettings,
  requestPostNotificationsPermission,
} from '../services/notifications/capture/notificationCapturePermissions';
import { apiRequest } from '../services/api';
import { scanReceiptWithOcr } from '../services/receipts/receiptOcr';

const mockPlat = Platform as unknown as { OS: string; Version: string | number };

describe('notificationCapturePermissions string/invalid SDK & missing-bridge branches', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPlat.OS = 'android';
    mockPlat.Version = '33';
  });

  it('parses string and non-numeric Platform.Version across diagnostics and permission checks', async () => {
    expect(getCaptureDiagnostics()).toEqual({
      sdkInt: 33,
      installerPackage: '',
      restrictedSettingsPossible: true,
    });
    mockPlat.Version = 'bad';
    expect(getCaptureDiagnostics()).toEqual({
      sdkInt: 0,
      installerPackage: '',
      restrictedSettingsPossible: false,
    });
    expect(await canPostNotifications()).toBe(true);
    expect(await requestPostNotificationsPermission()).toBe('granted');
  });

  it('falls back to App Info when notification or battery settings native methods are missing', () => {
    expect(openAppNotificationSettings()).toBe(true);
    expect(openBatteryOptimizationSettings()).toBe(true);
    expect(mockOpenAppInfo).toHaveBeenCalledTimes(2);
  });
});

describe('api.ts production offline message & receiptOcr default parameters', () => {
  const originalFetch = global.fetch;
  const originalDev = (global as unknown as { __DEV__: boolean }).__DEV__;

  afterEach(() => {
    global.fetch = originalFetch;
    (global as unknown as { __DEV__: boolean }).__DEV__ = originalDev;
    jest.clearAllMocks();
  });

  it('returns production offline error when __DEV__ is false', async () => {
    (global as unknown as { __DEV__: boolean }).__DEV__ = false;
    global.fetch = jest.fn().mockRejectedValueOnce(new TypeError('network down'));
    await expect(apiRequest('/expenses', { method: 'GET' })).rejects.toThrow(
      'Unable to connect to server. Please check your internet connection.'
    );
  });

  it('uses default fileName and mimeType when omitted in scanReceiptWithOcr', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true, merchant: 'Mart', amount: 55 }),
    });
    const res = await scanReceiptWithOcr('file:///photo.png');
    expect(res.merchant).toBe('Mart');
  });
});
