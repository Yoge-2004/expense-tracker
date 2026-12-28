/**
 * @file notificationCapturePermissions.test.ts
 * @description Unit tests for Android notification-listener / SMS permission checks,
 * settings navigation, setup diagnostics, and background sync status delegation.
 */

jest.mock('react-native', () => {
  const mockPlat = {
    OS: 'android' as string,
    Version: 34 as number | string,
    select: (obj: Record<string, unknown>) => obj[mockPlat.OS] ?? obj.default,
  };
  return {
    Platform: mockPlat,
    PermissionsAndroid: {
      PERMISSIONS: {
        RECEIVE_SMS: 'android.permission.RECEIVE_SMS',
        READ_SMS: 'android.permission.READ_SMS',
        POST_NOTIFICATIONS: 'android.permission.POST_NOTIFICATIONS',
      },
      RESULTS: { GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again' },
      check: jest.fn(),
      request: jest.fn(),
      requestMultiple: jest.fn(),
    },
    DeviceEventEmitter: { emit: jest.fn() },
  };
});
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    isAccessGranted: jest.fn(),
    isPaused: jest.fn(),
    openAccessSettings: jest.fn(),
    openAppInfo: jest.fn(),
    getSetupDiagnostics: jest.fn(),
    setPaused: jest.fn(),
    canPostNotifications: jest.fn(),
    openAppNotificationSettings: jest.fn(),
    openBatteryOptimizationSettings: jest.fn(),
  },
}));
jest.mock('../services/notifications/capture/notificationCaptureSyncStatus', () => ({
  getCaptureRuntime: jest.fn(() => 'native'),
  isBackgroundSyncSupported: jest.fn(() => true),
  readBackgroundSyncStatus: jest.fn(),
}));

import { DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import native from '../modules/notification-capture';
import { readBackgroundSyncStatus } from '../services/notifications/capture/notificationCaptureSyncStatus';
import {
  CAPTURE_STATUS_EVENT,
  canPostNotifications,
  getBackgroundSyncStatus,
  getCaptureDiagnostics,
  getCaptureState,
  hasSmsPermission,
  isNotificationAccessGranted,
  openAppNotificationSettings,
  openBatteryOptimizationSettings,
  openCaptureAccessSettings,
  openCaptureAppInfo,
  requestPostNotificationsPermission,
  requestSmsPermission,
  requestSmsPermissionWithStatus,
  setCapturePaused,
} from '../services/notifications/capture/notificationCapturePermissions';

const mockPlatform = Platform as unknown as { OS: string; Version: number | string };
const mockPermissionsAndroid = PermissionsAndroid as unknown as { check: jest.Mock; request: jest.Mock; requestMultiple: jest.Mock };
const mockEmit = DeviceEventEmitter.emit as unknown as jest.Mock;
const mockNative = native as unknown as Record<string, jest.Mock>;
const mockReadSyncStatus = readBackgroundSyncStatus as unknown as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockPlatform.OS = 'android';
  mockPlatform.Version = 34;
});

describe('notification & SMS permission checks', () => {
  it('checks notification access on Android and returns false on iOS or error', () => {
    mockNative.isAccessGranted.mockReturnValueOnce(true);
    expect(isNotificationAccessGranted()).toBe(true);
    mockNative.isAccessGranted.mockImplementationOnce(() => { throw new Error('err'); });
    expect(isNotificationAccessGranted()).toBe(false);
    mockPlatform.OS = 'ios';
    expect(isNotificationAccessGranted()).toBe(false);
  });

  it('checks SMS permissions via PermissionsAndroid', async () => {
    mockPermissionsAndroid.check.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await hasSmsPermission()).toBe(true);
    mockPermissionsAndroid.check.mockRejectedValueOnce(new Error('fail'));
    expect(await hasSmsPermission()).toBe(false);
    mockPlatform.OS = 'ios';
    expect(await hasSmsPermission()).toBe(false);
  });

  it('requests SMS permissions returning granted, blocked, or denied', async () => {
    mockPermissionsAndroid.requestMultiple.mockResolvedValueOnce({
      'android.permission.RECEIVE_SMS': 'granted',
      'android.permission.READ_SMS': 'denied',
    });
    expect(await requestSmsPermission()).toBe(true);
    mockPermissionsAndroid.requestMultiple.mockResolvedValueOnce({
      'android.permission.RECEIVE_SMS': 'never_ask_again',
      'android.permission.READ_SMS': 'never_ask_again',
    });
    expect(await requestSmsPermissionWithStatus()).toBe('blocked');
    mockPermissionsAndroid.requestMultiple.mockResolvedValueOnce({
      'android.permission.RECEIVE_SMS': 'denied',
      'android.permission.READ_SMS': 'denied',
    });
    expect(await requestSmsPermissionWithStatus()).toBe('denied');
    mockPermissionsAndroid.requestMultiple.mockRejectedValueOnce(new Error('err'));
    expect(await requestSmsPermissionWithStatus()).toBe('denied');
    mockPlatform.OS = 'ios';
    expect(await requestSmsPermissionWithStatus()).toBe('denied');
  });
});

describe('capture state, settings navigation, and diagnostics', () => {
  it('resolves capture state across all native branches and non-Android', () => {
    mockNative.isAccessGranted.mockReturnValueOnce(false);
    expect(getCaptureState()).toBe('needs-access');
    mockNative.isAccessGranted.mockReturnValueOnce(true);
    mockNative.isPaused.mockReturnValueOnce(true);
    expect(getCaptureState()).toBe('paused');
    mockNative.isAccessGranted.mockReturnValueOnce(true);
    mockNative.isPaused.mockReturnValueOnce(false);
    expect(getCaptureState()).toBe('active');
    mockNative.isAccessGranted.mockImplementationOnce(() => { throw new Error('err'); });
    expect(getCaptureState()).toBe('unsupported');
    mockPlatform.OS = 'ios';
    expect(getCaptureState()).toBe('unsupported');
  });

  it('opens access, app info, notification, and battery settings with fallbacks', () => {
    mockNative.openAccessSettings.mockReturnValueOnce('detail');
    expect(openCaptureAccessSettings()).toBe('detail');
    mockNative.openAccessSettings.mockImplementationOnce(() => { throw new Error('err'); });
    expect(openCaptureAccessSettings()).toBeNull();
    mockNative.openAppInfo.mockReturnValueOnce(true);
    expect(openCaptureAppInfo()).toBe(true);
    mockNative.openAppInfo.mockImplementationOnce(() => { throw new Error('err'); });
    expect(openCaptureAppInfo()).toBe(false);
    mockNative.openAppNotificationSettings.mockReturnValueOnce(true);
    expect(openAppNotificationSettings()).toBe(true);
    mockNative.openAppNotificationSettings.mockImplementationOnce(() => { throw new Error('err'); });
    mockNative.openAppInfo.mockReturnValueOnce(true);
    expect(openAppNotificationSettings()).toBe(true);
    mockNative.openBatteryOptimizationSettings.mockReturnValueOnce(true);
    expect(openBatteryOptimizationSettings()).toBe(true);
    mockNative.openBatteryOptimizationSettings.mockImplementationOnce(() => { throw new Error('err'); });
    mockNative.openAppInfo.mockReturnValueOnce(false);
    expect(openBatteryOptimizationSettings()).toBe(false);
    mockPlatform.OS = 'ios';
    expect(openCaptureAccessSettings()).toBeNull();
    expect(openCaptureAppInfo()).toBe(false);
    expect(openAppNotificationSettings()).toBe(false);
    expect(openBatteryOptimizationSettings()).toBe(false);
  });

  it('returns diagnostics from native or falls back based on SDK level', () => {
    mockNative.getSetupDiagnostics.mockReturnValueOnce({
      sdkInt: 34,
      installerPackage: 'com.android.vending',
      restrictedSettingsPossible: false,
    });
    expect(getCaptureDiagnostics().installerPackage).toBe('com.android.vending');
    mockPlatform.Version = '33';
    mockNative.getSetupDiagnostics.mockImplementationOnce(() => { throw new Error('err'); });
    expect(getCaptureDiagnostics()).toEqual({ sdkInt: 33, installerPackage: '', restrictedSettingsPossible: true });
    mockPlatform.OS = 'ios';
    mockPlatform.Version = '17.0';
    expect(getCaptureDiagnostics().restrictedSettingsPossible).toBe(false);
  });

  it('emits pause event, swallows native errors, skips iOS, and delegates background sync status', async () => {
    setCapturePaused(true);
    expect(mockNative.setPaused).toHaveBeenCalledWith(true);
    expect(mockEmit).toHaveBeenCalledWith(CAPTURE_STATUS_EVENT, { paused: true });
    mockNative.setPaused.mockImplementationOnce(() => { throw new Error('err'); });
    expect(() => setCapturePaused(false)).not.toThrow();
    mockPlatform.OS = 'ios';
    setCapturePaused(true);
    expect(mockNative.setPaused).toHaveBeenCalledTimes(2);
    mockReadSyncStatus.mockResolvedValueOnce({ runtime: 'native' });
    expect(await getBackgroundSyncStatus()).toEqual({ runtime: 'native' });
  });
});

describe('POST_NOTIFICATIONS permissions', () => {
  it('checks canPostNotifications via native, SDK<33 shortcut, PermissionsAndroid, and iOS', async () => {
    mockNative.canPostNotifications.mockReturnValueOnce(false);
    expect(await canPostNotifications()).toBe(false);
    mockNative.canPostNotifications.mockImplementationOnce(() => { throw new Error('err'); });
    mockPlatform.Version = 31;
    expect(await canPostNotifications()).toBe(true);
    mockNative.canPostNotifications.mockImplementationOnce(() => { throw new Error('err'); });
    mockPlatform.Version = '34';
    mockPermissionsAndroid.check.mockResolvedValueOnce(true);
    expect(await canPostNotifications()).toBe(true);
    mockNative.canPostNotifications.mockImplementationOnce(() => { throw new Error('err'); });
    mockPermissionsAndroid.check.mockRejectedValueOnce(new Error('fail'));
    expect(await canPostNotifications()).toBe(false);
    mockPlatform.OS = 'ios';
    expect(await canPostNotifications()).toBe(true);
  });

  it('requests POST_NOTIFICATIONS on Android 13+ and handles blocked/denied/errors/iOS', async () => {
    mockPermissionsAndroid.request.mockResolvedValueOnce('granted');
    expect(await requestPostNotificationsPermission()).toBe('granted');
    mockPermissionsAndroid.request.mockResolvedValueOnce('never_ask_again');
    expect(await requestPostNotificationsPermission()).toBe('blocked');
    mockPermissionsAndroid.request.mockResolvedValueOnce('denied');
    expect(await requestPostNotificationsPermission()).toBe('denied');
    mockPermissionsAndroid.request.mockRejectedValueOnce(new Error('err'));
    expect(await requestPostNotificationsPermission()).toBe('denied');
    mockPlatform.Version = 30;
    expect(await requestPostNotificationsPermission()).toBe('granted');
    mockPlatform.OS = 'ios';
    expect(await requestPostNotificationsPermission()).toBe('granted');
  });
});
