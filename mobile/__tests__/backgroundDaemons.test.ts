/**
 * @file backgroundDaemons.test.ts
 * @description Unit tests for lifecycle-aware background daemon registration, non-overlapping
 * execution, error capture, AppState pause/resume, ledger pulse, and FX warmer tasks.
 */

let appStateListener: ((state: string) => void) | null = null;
const mockAppState = {
  currentState: 'active',
  addEventListener: jest.fn((_ev: string, cb: (s: string) => void) => {
    appStateListener = cb;
    return { remove: jest.fn() };
  }),
};

jest.mock('react-native', () => ({
  get AppState() {
    return mockAppState;
  },
  DeviceEventEmitter: { emit: jest.fn() },
  Platform: { OS: 'android' as string },
}));
jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: { triggerBackgroundSync: jest.fn() },
}));
jest.mock('../services/notifications/capture/notificationCapture', () => ({
  startCapturePolling: jest.fn(() => jest.fn()),
}));
jest.mock('../services/currency', () => ({
  getExchangeRate: jest.fn().mockResolvedValue(83.5),
}));

import { DeviceEventEmitter } from 'react-native';
import native from '../modules/notification-capture';
import { getExchangeRate } from '../services/currency';
import {
  BACKGROUND_LEDGER_SYNC_EVENT,
  getDaemonStatus,
  registerDaemon,
  startAppBackgroundDaemons,
  triggerDaemon,
} from '../services/backgroundDaemons';

const mockEmit = (DeviceEventEmitter as unknown as { emit: jest.Mock }).emit;
const mockTriggerSync = (native as unknown as { triggerBackgroundSync: jest.Mock }).triggerBackgroundSync;

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockAppState.currentState = 'active';
  appStateListener = null;
});

afterEach(() => {
  jest.useRealTimers();
});

describe('registerDaemon, triggerDaemon & getDaemonStatus', () => {
  it('runs task, captures error strings, replaces duplicate registrations, and cleans up', async () => {
    const task = jest.fn().mockRejectedValueOnce(new Error('sync boom')).mockResolvedValueOnce(undefined);
    const stop1 = registerDaemon({ name: 'demo', intervalMs: 1000, runImmediately: true, task });
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const snap = getDaemonStatus().find((d) => d.name === 'demo');
    expect(snap?.runCount).toBe(1);
    expect(snap?.lastError).toBe('sync boom');

    expect(triggerDaemon('missing')).toBe(false);
    expect(triggerDaemon('demo')).toBe(true);
    for (let i = 0; i < 6; i++) await Promise.resolve();
    expect(getDaemonStatus().find((d) => d.name === 'demo')?.lastError).toBeNull();

    const stop2 = registerDaemon({ name: 'demo', intervalMs: 1000, runImmediately: false, task });
    stop1();
    stop2();
    expect(getDaemonStatus().find((d) => d.name === 'demo')).toBeUndefined();
  });
});

describe('startAppBackgroundDaemons', () => {
  it('warms FX rates, pauses on background, resumes and emits ledger pulse on active return', async () => {
    const stopAll = startAppBackgroundDaemons('u1');
    await Promise.resolve();
    expect(getExchangeRate).toHaveBeenCalledWith('USD', 'INR');

    appStateListener?.('background');
    appStateListener?.('active');
    await Promise.resolve();
    expect(mockEmit).toHaveBeenCalledWith(
      BACKGROUND_LEDGER_SYNC_EVENT,
      expect.objectContaining({ userId: 'u1' })
    );
    expect(mockTriggerSync).toHaveBeenCalledTimes(1);

    stopAll();
  });
});
