/**
 * @file branchClosureBatch4.test.ts
 * @description Batch 4 branch, statement, and function closures targeting:
 * - utils/insights/insightEngineCore.ts
 * - services/backgroundDaemons.ts
 * - services/ledgerVault.ts
 */

import {
  mean,
  num,
  parseLocalDate,
  stdDev,
} from '../utils/insights/insightEngineCore';

const mockAppState = {
  currentState: 'active',
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
};

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  DeviceEventEmitter: { emit: jest.fn() },
  AppState: {
    get currentState() {
      return mockAppState.currentState;
    },
    addEventListener: (...args: unknown[]) => (mockAppState.addEventListener as (...a: unknown[]) => unknown)(...args),
  },
}));

jest.mock('../services/notifications/capture/notificationCapture', () => ({
  startCapturePolling: jest.fn(() => jest.fn()),
}));

jest.mock('../services/currency', () => ({
  getExchangeRate: jest.fn().mockResolvedValue(83),
}));

jest.mock('../modules/notification-capture', () => ({
  __esModule: true,
  default: null,
}));

const mockStorage = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((k: string) => Promise.resolve(mockStorage.get(k) ?? null)),
    setItem: jest.fn((k: string, v: string) => {
      mockStorage.set(k, v);
      return Promise.resolve();
    }),
    getAllKeys: jest.fn(() => Promise.resolve(Array.from(mockStorage.keys()))),
  },
}));

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: null,
  documentDirectory: 'file:///docs/',
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
  readAsStringAsync: jest.fn(),
}));

jest.mock('../utils/fileDownloader', () => ({
  saveFileToDevice: jest.fn().mockResolvedValue(undefined),
}));

import { registerDaemon, triggerDaemon, getDaemonStatus } from '../services/backgroundDaemons';
import {
  captureVaultIfMissing,
  exportAllDeviceCopies,
  exportDeviceCopy,
  importDeviceCopyFile,
} from '../services/ledgerVault';
import * as FileSystem from 'expo-file-system/legacy';

describe('Batch 4 branch closures', () => {
  beforeEach(() => {
    mockStorage.clear();
    mockAppState.currentState = 'active';
    jest.clearAllMocks();
  });

  describe('insightEngineCore edge branches', () => {
    it('covers Date instance, null/undefined, non-ISO string, invalid string, num, mean, and stdDev', () => {
      const d = new Date(2026, 5, 10);
      expect(parseLocalDate(d)).toBe(d);
      expect(parseLocalDate(null)).toBeNull();
      expect(parseLocalDate(undefined)).toBeNull();
      expect(parseLocalDate('2026-06-10T12:00:00Z')?.getFullYear()).toBe(2026);
      expect(parseLocalDate('June 10, 2026')?.getFullYear()).toBe(2026);
      expect(parseLocalDate('not-a-date')).toBeNull();

      expect(num('42')).toBe(42);
      expect(num(NaN)).toBe(0);
      expect(num(Infinity)).toBe(0);
      expect(mean([])).toBe(0);
      expect(stdDev([10])).toBe(0);
    });
  });

  describe('backgroundDaemons edge branches', () => {
    it('skips timer in background state, guards overlapping runs, and handles non-Error rejections', async () => {
      mockAppState.currentState = 'background';
      let resolveTask!: () => void;
      const stopBg = registerDaemon({
        name: 'bg-daemon',
        intervalMs: 0,
        runImmediately: false,
        task: () =>
          new Promise<void>((res) => {
            resolveTask = res;
          }),
      });
      expect(triggerDaemon('missing-daemon')).toBe(false);
      expect(triggerDaemon('bg-daemon')).toBe(true);
      expect(triggerDaemon('bg-daemon')).toBe(true);
      await Promise.resolve();
      resolveTask?.();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      stopBg();

      mockAppState.currentState = 'active';
      const stopFail = registerDaemon({
        name: 'non-error-daemon',
        intervalMs: 0,
        runImmediately: true,
        task: () => Promise.reject('raw-string-error'),
      });
      for (let i = 0; i < 6; i++) await Promise.resolve();
      const snap = getDaemonStatus().find((s) => s.name === 'non-error-daemon');
      expect(snap?.lastError).toBe('Background task failed');
      stopFail();
    });
  });

  describe('ledgerVault edge branches', () => {
    it('handles null cache, documentDirectory fallback, empty account skip, and import fallbacks', async () => {
      await captureVaultIfMissing('u1', null);
      await captureVaultIfMissing('u1', { expenses: [] });
      expect(mockStorage.size).toBe(0);

      mockStorage.set('expense_cache_v4_empty', JSON.stringify({ expenses: [] }));
      mockStorage.set('expense_cache_v4_u2', JSON.stringify({ expenses: [{ id: 1, amount: 100, expenseDate: '2026-12-01' }] }));

      const emptyExport = await exportDeviceCopy('empty');
      expect(emptyExport).toEqual({ ok: false, records: 0 });

      const allExport = await exportAllDeviceCopies();
      expect(allExport.files).toBe(1);
      expect(allExport.records).toBe(1);
      expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
        expect.stringContaining('file:///docs/expense-tracker-device-copy-useru2-'),
        expect.any(String)
      );

      (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValueOnce(
        JSON.stringify({
          format: 'expense-tracker-device-copy',
          data: { expenses: [{ id: 2, amount: 250, description: 'Tea', expenseDate: '2026-12-02' }] },
        })
      );
      const imported = await importDeviceCopyFile('u-fresh', 'file:///docs/in.json');
      expect(imported.fromUserId).toBeNull();
      expect(imported.records).toBe(1);
      expect(imported.added).toBe(1);
    });
  });
});
