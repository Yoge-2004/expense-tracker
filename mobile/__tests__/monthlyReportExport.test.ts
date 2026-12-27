/**
 * @file monthlyReportExport.test.ts
 * @description Unit tests for monthly PDF/Excel binary report downloads and HTML report sharing.
 */

let mockDownloadProgressCb: ((data: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void) | null = null;
const mockDownloadAsync = jest.fn();

jest.mock('../services/api', () => ({
  getEffectiveApiBaseUrl: () => 'https://api.example.com',
  getSession: jest.fn(),
}));
jest.mock('../utils/fileDownloader', () => ({ saveFileToDevice: jest.fn() }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/' as string | null,
  documentDirectory: 'file:///docs/' as string | null,
  EncodingType: { UTF8: 'utf8' },
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
  createDownloadResumable: jest.fn(
    (
      _url: string,
      _uri: string,
      _opts: unknown,
      cb: (data: { totalBytesWritten: number; totalBytesExpectedToWrite: number }) => void
    ) => {
      mockDownloadProgressCb = cb;
      return { downloadAsync: mockDownloadAsync };
    }
  ),
}));

import * as FileSystem from 'expo-file-system/legacy';
import { getSession } from '../services/api';
import { saveFileToDevice } from '../utils/fileDownloader';
import {
  ALL_MONTHS,
  exportMonthlyBinaryReport,
  shareMonthlyHtmlReport,
} from '../hooks/exportImport/monthlyReportExport';
import type { BinaryExportParams } from '../hooks/exportImport/monthlyReportExport';

const mockGetSession = getSession as unknown as jest.Mock;
const mockSaveFileToDevice = saveFileToDevice as unknown as jest.Mock;
const mockFileSystem = FileSystem as unknown as {
  cacheDirectory: string | null;
  documentDirectory: string | null;
  writeAsStringAsync: jest.Mock;
  createDownloadResumable: jest.Mock;
};

const makeParams = (overrides: Partial<BinaryExportParams> = {}): BinaryExportParams => ({
  kind: 'pdf',
  userId: 'u-1',
  currency: 'INR',
  selectedYear: 2026,
  selectedMonth: 4,
  setLoading: jest.fn(),
  setTransferProgress: jest.fn(),
  scheduleClearProgress: jest.fn(),
  showAlert: jest.fn(),
  ...overrides,
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockDownloadProgressCb = null;
  mockFileSystem.cacheDirectory = 'file:///cache/';
  mockFileSystem.documentDirectory = 'file:///docs/';
  mockGetSession.mockResolvedValue({ token: 'tok-123' });
  mockDownloadAsync.mockResolvedValue({ status: 200, uri: 'file:///cache/report.pdf' });
  mockSaveFileToDevice.mockImplementation(async (_u, _f, _m, _t, opts?: { onComplete?: () => void }) => {
    opts?.onComplete?.();
  });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ALL_MONTHS', () => {
  it('lists all 12 calendar months', () => {
    expect(ALL_MONTHS).toHaveLength(12);
    expect(ALL_MONTHS[0]).toEqual({ num: 1, name: 'Jan', full: 'January' });
    expect(ALL_MONTHS[11]).toEqual({ num: 12, name: 'Dec', full: 'December' });
  });
});

describe('exportMonthlyBinaryReport', () => {
  it('downloads and saves PDF report with progress updates and auth header', async () => {
    const params = makeParams({ kind: 'pdf' });
    mockDownloadAsync.mockImplementationOnce(async () => {
      mockDownloadProgressCb?.({ totalBytesWritten: 2048, totalBytesExpectedToWrite: 4096 });
      mockDownloadProgressCb?.({ totalBytesWritten: 1024, totalBytesExpectedToWrite: 0 });
      return { status: 200, uri: 'file:///cache/report.pdf' };
    });
    await exportMonthlyBinaryReport(params);
    expect(mockFileSystem.createDownloadResumable).toHaveBeenCalledWith(
      expect.stringContaining('/reports/user/u-1/export/range/pdf?'),
      'file:///cache/ExpenseTracker_Statement_Apr_2026.pdf',
      { headers: { Authorization: 'Bearer tok-123' } },
      expect.any(Function)
    );
    expect(params.showAlert).toHaveBeenCalledWith('Download Complete', expect.stringContaining('Apr_2026.pdf'), undefined, 'success');
    expect(params.scheduleClearProgress).toHaveBeenCalledWith(3000);
    expect(params.setLoading).toHaveBeenLastCalledWith(false);
  });

  it('downloads Excel report without auth token when session is absent', async () => {
    mockGetSession.mockResolvedValueOnce(null);
    const params = makeParams({ kind: 'excel', currency: '', selectedMonth: 13 });
    await exportMonthlyBinaryReport(params);
    expect(mockFileSystem.createDownloadResumable).toHaveBeenCalledWith(
      expect.stringContaining('/export/range/excel?'),
      'file:///cache/ExpenseTracker_Workbook_Report_2026.xlsx',
      { headers: {} },
      expect.any(Function)
    );
    expect(params.setTransferProgress).toHaveBeenCalledWith(expect.objectContaining({ percent: 100, done: true }));
  });

  it('reports HTTP and storage errors cleanly', async () => {
    mockDownloadAsync.mockResolvedValueOnce({ status: 503, uri: '' });
    const paramsHttp = makeParams({ kind: 'pdf' });
    await exportMonthlyBinaryReport(paramsHttp);
    expect(paramsHttp.showAlert).toHaveBeenCalledWith('PDF Export Failed', 'Server returned HTTP 503', undefined, 'error');

    mockFileSystem.cacheDirectory = null;
    mockFileSystem.documentDirectory = null;
    const paramsDir = makeParams({ kind: 'excel' });
    await exportMonthlyBinaryReport(paramsDir);
    expect(paramsDir.showAlert).toHaveBeenCalledWith('Excel Export Failed', 'Device storage directory is unavailable.', undefined, 'error');
  });
});

describe('shareMonthlyHtmlReport', () => {
  it('alerts Notice when previewHtml is null', async () => {
    const showAlert = jest.fn();
    const closeModals = jest.fn();
    await shareMonthlyHtmlReport({ previewHtml: null, selectedYear: 2026, selectedMonth: 4, closeModals, showAlert });
    expect(showAlert).toHaveBeenCalledWith('Notice', expect.stringContaining('still compiling'), undefined, 'info');
    expect(closeModals).not.toHaveBeenCalled();
  });

  it('writes HTML, closes modals, and invokes delayed share', async () => {
    const showAlert = jest.fn();
    const closeModals = jest.fn();
    await shareMonthlyHtmlReport({ previewHtml: '<html>ok</html>', userName: 'Jane Doe!', selectedYear: 2026, selectedMonth: 4, closeModals, showAlert });
    expect(mockFileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      'file:///cache/Jane_Doe__Financial_Statement_2026_04.html',
      '<html>ok</html>',
      { encoding: 'utf8' }
    );
    expect(closeModals).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(350);
    expect(mockSaveFileToDevice).toHaveBeenCalledWith(
      'file:///cache/Jane_Doe__Financial_Statement_2026_04.html',
      'Jane_Doe__Financial_Statement_2026_04.html',
      'text/html',
      'public.html'
    );
  });

  it('handles write failure and delayed share warning cleanly', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const showAlert = jest.fn();
    mockFileSystem.writeAsStringAsync.mockRejectedValueOnce(new Error('disk err'));
    await shareMonthlyHtmlReport({ previewHtml: '<html></html>', selectedYear: 2026, selectedMonth: 4, closeModals: jest.fn(), showAlert });
    expect(showAlert).toHaveBeenCalledWith('Export Error', 'disk err', undefined, 'error');

    mockSaveFileToDevice.mockRejectedValueOnce(new Error('share cancelled'));
    await shareMonthlyHtmlReport({ previewHtml: '<html></html>', userName: '   ', selectedYear: 2026, selectedMonth: 4, closeModals: jest.fn(), showAlert });
    await jest.advanceTimersByTimeAsync(350);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
