/**
 * @file backgroundDaemons.test.ts
 * @description Tests for the unified AppState-aware background daemon coordinator.
 */

import { AppState } from 'react-native';

jest.mock('../services/notifications/capture/notificationCapture', () => ({
  startCapturePolling: jest.fn(() => jest.fn()),
}));

jest.mock('../services/currency', () => ({
  getExchangeRate: jest.fn(async () => 84),
}));

jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: {
    triggerBackgroundSync: jest.fn(() => true),
  },
}));

import {
  getDaemonStatus,
  registerDaemon,
  startAppBackgroundDaemons,
  triggerDaemon,
} from '../services/backgroundDaemons';
import { startCapturePolling } from '../services/notifications/capture/notificationCapture';
import { getExchangeRate } from '../services/currency';

describe('backgroundDaemons coordinator', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  });

  it('prevents overlapping executions for the same daemon and reports diagnostics', async () => {
    let resolveTask: (() => void) | null = null;
    const task = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveTask = resolve;
        })
    );

    const stop = registerDaemon({
      name: 'test-no-overlap',
      intervalMs: 60_000,
      runImmediately: true,
      task,
    });

    try {
      // Second trigger while first promise is unresolved must be skipped.
      expect(triggerDaemon('test-no-overlap')).toBe(true);
      await Promise.resolve();
      expect(task).toHaveBeenCalledTimes(1);

      const snapDuring = getDaemonStatus().find((d) => d.name === 'test-no-overlap');
      expect(snapDuring?.running).toBe(true);
      expect(snapDuring?.runCount).toBe(1);

      resolveTask?.();
      await new Promise<void>((resolve) => setImmediate(resolve));

      const snapAfter = getDaemonStatus().find((d) => d.name === 'test-no-overlap');
      expect(snapAfter?.running).toBe(false);
      expect(snapAfter?.lastSuccessAtMs).toBeGreaterThan(0);
    } finally {
      stop();
    }
    expect(getDaemonStatus().find((d) => d.name === 'test-no-overlap')).toBeUndefined();
  });

  it('starts capture polling, ledger pulse, and FX warmer and cleans them all up on stop', async () => {
    const stopCapture = jest.fn();
    (startCapturePolling as jest.Mock).mockReturnValueOnce(stopCapture);

    const stopAll = startAppBackgroundDaemons('user-42');
    try {
      await Promise.resolve();
      await Promise.resolve();

      expect(startCapturePolling).toHaveBeenCalledWith('user-42');
      expect(getExchangeRate).toHaveBeenCalledWith('USD', 'INR');
      expect(getExchangeRate).toHaveBeenCalledWith('EUR', 'INR');
      expect(getExchangeRate).toHaveBeenCalledWith('GBP', 'INR');
      expect(getDaemonStatus().map((d) => d.name)).toEqual(
        expect.arrayContaining(['ledger-sync-pulse', 'fx-rates-warmer'])
      );
    } finally {
      stopAll();
    }
    expect(stopCapture).toHaveBeenCalledTimes(1);
    expect(getDaemonStatus().find((d) => d.name === 'ledger-sync-pulse')).toBeUndefined();
    expect(getDaemonStatus().find((d) => d.name === 'fx-rates-warmer')).toBeUndefined();
  });
});
