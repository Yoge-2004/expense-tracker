/**
 * @file notificationCaptureSyncStatus.test.ts
 * @description Unit tests for capture runtime classification and background-sync diagnostics
 * covering Android native-v2, legacy fallback, Expo Go, iOS/unsupported, and error tolerance.
 */

const mockGetInstantAlerts = jest.fn();
let mockNative: Record<string, unknown> | null = {};

jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  get default() {
    return mockNative;
  },
}));

jest.mock('../services/notifications/alerts/notifications', () => ({
  getInstantDebitAlertsEnabled: () => mockGetInstantAlerts(),
}));

import { Platform } from 'react-native';
import {
  getCaptureRuntime,
  isBackgroundSyncSupported,
  readBackgroundSyncStatus,
} from '../services/notifications/capture/notificationCaptureSyncStatus';

const originalOs = Platform.OS;

describe('notificationCaptureSyncStatus', () => {
  const checks = {
    hasSmsPermission: jest.fn(),
    canPostNotifications: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockNative = {};
    mockGetInstantAlerts.mockResolvedValue(true);
    checks.hasSmsPermission.mockResolvedValue(true);
    checks.canPostNotifications.mockResolvedValue(true);
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('classifies runtime across iOS, Expo Go, native-legacy, and native-v2', () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    expect(isBackgroundSyncSupported()).toBe(false);
    expect(getCaptureRuntime()).toBe('unsupported');

    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
    mockNative = null;
    expect(isBackgroundSyncSupported()).toBe(false);
    expect(getCaptureRuntime()).toBe('expo-go');

    mockNative = { isAccessGranted: () => true };
    expect(isBackgroundSyncSupported()).toBe(false);
    expect(getCaptureRuntime()).toBe('native-legacy');

    mockNative = { triggerBackgroundSync: () => true };
    expect(isBackgroundSyncSupported()).toBe(true);
    expect(getCaptureRuntime()).toBe('native-v2');
  });

  it('returns fallback diagnostics on non-Android or when native module is absent', async () => {
    mockNative = null;
    checks.canPostNotifications.mockResolvedValueOnce(false);
    mockGetInstantAlerts.mockResolvedValueOnce(false);

    const status = await readBackgroundSyncStatus(checks);
    expect(status).toEqual({
      runtime: 'expo-go',
      hasNativeBackgroundSync: false,
      hasSession: null,
      sessionExpired: false,
      queueSize: 0,
      accessGranted: false,
      hasSmsPermission: false,
      canPostNotifications: false,
      ignoringBatteryOptimizations: null,
      instantAlertsEnabled: false,
      isPaused: false,
      lastSyncAtMs: 0,
      lastRecordedAtMs: 0,
      lastSyncError: '',
    });
  });

  it('maps native-v2 getBackgroundSyncStatus object and falls back to JS SMS permission check', async () => {
    checks.hasSmsPermission.mockResolvedValueOnce(true);
    mockNative = {
      triggerBackgroundSync: () => true,
      getBackgroundSyncStatus: () => ({
        hasNativeBackgroundSync: 1,
        hasSession: 1,
        sessionExpired: 0,
        queueSize: 3,
        accessGranted: true,
        hasSmsPermission: false,
        canPostNotifications: true,
        ignoringBatteryOptimizations: true,
        instantAlertsEnabled: true,
        isPaused: false,
        lastSyncAtMs: 1000,
        lastRecordedAtMs: 2000,
        lastSyncError: 'timeout',
      }),
    };

    const status = await readBackgroundSyncStatus(checks);
    expect(status.runtime).toBe('native-v2');
    expect(status.hasSmsPermission).toBe(true);
    expect(status.queueSize).toBe(3);
    expect(status.lastSyncError).toBe('timeout');
    expect(status.lastSyncAtMs).toBe(1000);
    expect(status.lastRecordedAtMs).toBe(2000);
  });

  it('handles non-string lastSyncError and missing numeric fields in native-v2 status', async () => {
    mockNative = {
      triggerBackgroundSync: () => true,
      getBackgroundSyncStatus: () => ({
        hasSmsPermission: true,
        lastSyncError: 42,
      }),
    };
    const status = await readBackgroundSyncStatus(checks);
    expect(status.lastSyncError).toBe('');
    expect(status.queueSize).toBe(0);
    expect(checks.hasSmsPermission).not.toHaveBeenCalled();
  });

  it('falls back to legacy diagnostics when native-v2 status throws or returns non-object', async () => {
    mockNative = {
      triggerBackgroundSync: () => true,
      getBackgroundSyncStatus: () => {
        throw new Error('bridge error');
      },
      isAccessGranted: () => true,
      isPaused: () => false,
      queueSize: () => 5,
    };

    const status = await readBackgroundSyncStatus(checks);
    expect(status.runtime).toBe('native-v2');
    expect(status.hasNativeBackgroundSync).toBe(true);
    expect(status.accessGranted).toBe(true);
    expect(status.queueSize).toBe(5);

    mockNative = {
      getBackgroundSyncStatus: () => null,
      isAccessGranted: () => {
        throw new Error('fail');
      },
      isPaused: () => {
        throw new Error('fail');
      },
      queueSize: () => {
        throw new Error('fail');
      },
    };
    const legacy = await readBackgroundSyncStatus(checks);
    expect(legacy.runtime).toBe('native-legacy');
    expect(legacy.accessGranted).toBe(false);
    expect(legacy.isPaused).toBe(false);
    expect(legacy.queueSize).toBe(0);
  });
});
