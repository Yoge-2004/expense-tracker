/**
 * @file backgroundDaemons.test.ts
 * @description Unit tests for lifecycle-aware background daemon registration, non-overlapping
 * execution, error capture, AppState pause/resume, ledger pulse, and FX warmer tasks.
 */

jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active' as string,
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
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

import { AppState, DeviceEventEmitter } from 'react-native';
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
const mockAddListener = AppState.addEventListener as jest.Mock;
const mutableAppState = AppState as unknown as { currentState: string };

const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mutableAppState.currentState = 'active';
});

afterEach(() => {
  jest.useRealTimers();
});

describe('registerDaemon, triggerDaemon & getDaemonStatus', () => {
  it('runs task, captures Error and non-Error failures, replaces duplicates, and cleans up', async () => {
    const task = jest
      .fn()
      .mockRejectedValueOnce(new Error('sync boom'))
      .mockRejectedValueOnce('raw string fail')
      .mockResolvedValueOnce(undefined);
    const stop1 = registerDaemon({ name: 'demo', intervalMs: 1000, runImmediately: true, task });
    await flushMicrotasks();
    const snap = getDaemonStatus().find((d) => d.name === 'demo');
    expect(snap?.runCount).toBe(1);
    expect(snap?.lastError).toBe('sync boom');

    expect(triggerDaemon('missing')).toBe(false);
    expect(triggerDaemon('demo')).toBe(true);
    await flushMicrotasks();
    expect(getDaemonStatus().find((d) => d.name === 'demo')?.lastError).toBe('Background task failed');

    expect(triggerDaemon('demo')).toBe(true);
    await flushMicrotasks();
    expect(getDaemonStatus().find((d) => d.name === 'demo')?.lastError).toBeNull();

    const stop2 = registerDaemon({ name: 'demo', intervalMs: 1000, runImmediately: false, task });
    stop1();
    stop2();
    expect(getDaemonStatus().find((d) => d.name === 'demo')).toBeUndefined();
  });

  it('defers starting timers when AppState is backgrounded', () => {
    mutableAppState.currentState = 'background';
    const task = jest.fn();
    const stop = registerDaemon({ name: 'bg-only', intervalMs: 500, runImmediately: true, task });
    jest.advanceTimersByTime(1500);
    expect(task).not.toHaveBeenCalled();
    stop();
  });
});

describe('startAppBackgroundDaemons', () => {
  it('warms FX rates, pauses on background, resumes and emits ledger pulse on active return', async () => {
    const stopAll = startAppBackgroundDaemons('u1');
    await flushMicrotasks();
    expect(getExchangeRate).toHaveBeenCalledWith('USD', 'INR');

    const listener = mockAddListener.mock.calls[0]?.[1] as ((state: string) => void) | undefined;
    expect(listener).toBeDefined();

    listener?.('background');
    listener?.('active');
    await flushMicrotasks();
    expect(mockEmit).toHaveBeenCalledWith(
      BACKGROUND_LEDGER_SYNC_EVENT,
      expect.objectContaining({ userId: 'u1' })
    );
    expect(mockTriggerSync).toHaveBeenCalledTimes(1);

    mockTriggerSync.mockImplementationOnce(() => {
      throw new Error('native unavailable');
    });
    expect(() => listener?.('active')).not.toThrow();

    stopAll();
  });
});
