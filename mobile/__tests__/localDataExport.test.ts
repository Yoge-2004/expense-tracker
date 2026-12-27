/**
 * @file localDataExport.test.ts
 * @description Unit tests for executive summary formatting and chunked CSV/JSON/summary
 * local data exporters.
 */

jest.mock('../services/api', () => ({ apiRequest: jest.fn() }));
jest.mock('../utils/fileDownloader', () => ({ saveFileToDevice: jest.fn() }));
jest.mock('expo-haptics', () => ({
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/' as string | null,
  documentDirectory: 'file:///docs/' as string | null,
  EncodingType: { UTF8: 'utf8' },
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
}));

import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { apiRequest } from '../services/api';
import { saveFileToDevice } from '../utils/fileDownloader';
import {
  buildExecutiveSummary,
  executeDataFileExport,
  saveExportedFile,
} from '../hooks/exportImport/localDataExport';
import type { ExportExpenseItem, ExportImportActionContext } from '../hooks/exportImport/types';

const mockApiRequest = apiRequest as unknown as jest.Mock;
const mockSaveFileToDevice = saveFileToDevice as unknown as jest.Mock;
const mockHaptics = Haptics as unknown as { notificationAsync: jest.Mock };
const mockFileSystem = FileSystem as unknown as {
  cacheDirectory: string | null;
  documentDirectory: string | null;
  writeAsStringAsync: jest.Mock;
};

const makeCtx = (overrides: Partial<ExportImportActionContext> = {}): ExportImportActionContext =>
  ({
    userId: 'u-1',
    currency: 'INR',
    range: { from: '2026-04-01', to: '2026-04-30', label: 'April 2026' },
    validateRange: jest.fn(() => true),
    setBusy: jest.fn(),
    updateProgress: jest.fn(),
    showAlert: jest.fn(),
    ...overrides,
  }) as unknown as ExportImportActionContext;

const sampleExpenses: ExportExpenseItem[] = [
  { id: 1, expenseDate: '2026-04-05', categoryName: 'Food', description: 'Lunch "Cafe"', amount: 250, isRecurring: true },
  { id: 2, date: '2026-04-12', expenseDate: '2026-04-12', category: { name: 'Travel' }, description: 'Cab', amount: 500, recurring: false },
  { id: 3, expenseDate: '2026-04-20', description: 'Misc', amount: 100 },
];

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockFileSystem.cacheDirectory = 'file:///cache/';
  mockFileSystem.documentDirectory = 'file:///docs/';
  mockHaptics.notificationAsync.mockResolvedValue(undefined);
  mockSaveFileToDevice.mockImplementation(async (_u, _f, _m, _t, opts?: { onComplete?: () => void }) => {
    opts?.onComplete?.();
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('buildExecutiveSummary', () => {
  it('formats totals, category rankings, and currency', () => {
    const out = buildExecutiveSummary(sampleExpenses, 'April 2026', 'USD');
    expect(out).toContain('Period: April 2026');
    expect(out).toContain('Total spend: USD 850.00');
    expect(out).toContain('Largest category: Travel (500.00)');
    expect(out).toContain('Uncategorized: 100.00');
  });

  it('defaults currency to INR and handles empty list', () => {
    const out = buildExecutiveSummary([], 'Empty');
    expect(out).toContain('INR 0.00');
    expect(out).toContain('Largest category: N/A');
  });
});

describe('saveExportedFile', () => {
  it('invokes saveFileToDevice, triggers completion alert and haptic', async () => {
    const ctx = makeCtx();
    mockHaptics.notificationAsync.mockRejectedValueOnce(new Error('no haptic'));
    await saveExportedFile(ctx, 'file:///cache/a.csv', 'a.csv', 'text/csv', 'public.csv');
    expect(ctx.showAlert).toHaveBeenCalledWith('Download Complete', expect.stringContaining('a.csv'));
  });
});

describe('executeDataFileExport', () => {
  it('returns early when validateRange fails', async () => {
    const ctx = makeCtx({ validateRange: jest.fn(() => false) });
    await executeDataFileExport(ctx, 'csv');
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it('alerts No data when userId is missing or no expenses match the range', async () => {
    const ctxNoUser = makeCtx({ userId: null });
    await executeDataFileExport(ctxNoUser, 'csv');
    expect(ctxNoUser.showAlert).toHaveBeenCalledWith('No data', expect.stringContaining('no transactions'));
    expect(ctxNoUser.setBusy).toHaveBeenCalledWith(null);

    mockApiRequest.mockResolvedValueOnce('not-an-array');
    const ctxBadResp = makeCtx();
    await executeDataFileExport(ctxBadResp, 'json');
    expect(ctxBadResp.showAlert).toHaveBeenCalledWith('No data', expect.stringContaining('no transactions'));
  });

  it('exports CSV with escaped quotes and clears progress after delay', async () => {
    mockApiRequest.mockResolvedValueOnce(sampleExpenses);
    const ctx = makeCtx();
    const promise = executeDataFileExport(ctx, 'csv');
    await jest.runOnlyPendingTimersAsync();
    await promise;
    expect(mockFileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      'file:///cache/Expenses_April_2026.csv',
      expect.stringContaining('"Lunch ""Cafe"""'),
      { encoding: 'utf8' }
    );
    expect(ctx.updateProgress).toHaveBeenCalledWith(expect.objectContaining({ done: true }));
    jest.advanceTimersByTime(4000);
    expect(ctx.updateProgress).toHaveBeenLastCalledWith(null);
  });

  it('exports JSON and summary files without date filter when range.from is empty', async () => {
    mockApiRequest.mockResolvedValueOnce(sampleExpenses);
    const ctxJson = makeCtx({ range: { from: '', to: '', label: 'All Time' } });
    await executeDataFileExport(ctxJson, 'json');
    expect(mockFileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      'file:///cache/Expenses_All_Time.json',
      expect.stringContaining('"category": "Travel"'),
      { encoding: 'utf8' }
    );
    mockApiRequest.mockResolvedValueOnce(sampleExpenses);
    const ctxSum = makeCtx();
    await executeDataFileExport(ctxSum, 'summary');
    expect(mockFileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      'file:///cache/Summary_April_2026.txt',
      expect.stringContaining('EXPENSETRACKER EXECUTIVE SUMMARY'),
      { encoding: 'utf8' }
    );
  });

  it('alerts Export Failed when storage directories are unavailable or write fails', async () => {
    mockApiRequest.mockResolvedValueOnce(sampleExpenses);
    mockFileSystem.cacheDirectory = null;
    mockFileSystem.documentDirectory = null;
    const ctx = makeCtx();
    await executeDataFileExport(ctx, 'summary');
    expect(ctx.showAlert).toHaveBeenCalledWith('Export Failed', 'Device storage directory is unavailable.');
    expect(ctx.setBusy).toHaveBeenCalledWith(null);

    mockApiRequest.mockRejectedValueOnce('non-error rejection');
    const ctx2 = makeCtx();
    await executeDataFileExport(ctx2, 'summary');
    expect(ctx2.showAlert).toHaveBeenCalledWith('Export Failed', 'Could not export the selected data.');
  });
});
