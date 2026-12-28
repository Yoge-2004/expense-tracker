/**
 * @file transferJobs.test.ts
 * @description Unit tests for asynchronous backend export/import transfer job client endpoints,
 * FormData uploads, error handling, download saving, and terminal status checks.
 */

import * as FileSystem from 'expo-file-system/legacy';
import { apiRequest, getEffectiveApiBaseUrl } from '../services/api';
import { saveFileToDevice } from '../utils/fileDownloader';
import {
  cancelTransferJob,
  downloadTransferJobToDevice,
  getTransferJob,
  isTerminalJobStatus,
  listTransferJobs,
  startExportJob,
  startImportJob,
} from '../services/transferJobs';

jest.mock('../services/api', () => ({
  apiRequest: jest.fn(),
  getEffectiveApiBaseUrl: jest.fn(),
}));

jest.mock('../utils/fileDownloader', () => ({
  saveFileToDevice: jest.fn(),
}));

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  documentDirectory: 'file:///docs/',
  downloadAsync: jest.fn(),
}));

describe('transferJobs', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    (getEffectiveApiBaseUrl as jest.Mock).mockResolvedValue('https://api.example.com');
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('starts an export job with populated query params and empty params', async () => {
    (apiRequest as jest.Mock).mockResolvedValue({ jobId: 'j1', status: 'QUEUED' });

    await startExportJob(7, {
      scope: 'expenses',
      format: 'csv',
      from: '2026-01-01',
      to: '2026-01-31',
      currency: 'INR',
    });
    expect(apiRequest).toHaveBeenCalledWith(
      '/transfers/user/7/exports?scope=expenses&format=csv&from=2026-01-01&to=2026-01-31&currency=INR',
      { method: 'POST' }
    );

    await startExportJob(7, {});
    expect(apiRequest).toHaveBeenCalledWith('/transfers/user/7/exports?', { method: 'POST' });
  });

  it('uploads an import job successfully and surfaces HTTP error text or fallback', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ jobId: 'imp-1', status: 'QUEUED' }),
    });

    const job = await startImportJob(
      9,
      'tok-1',
      'expenses',
      { uri: 'file:///tmp/a.csv', name: '', mimeType: undefined },
      'csv'
    );
    expect(job.jobId).toBe('imp-1');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://api.example.com/transfers/user/9/imports?kind=expenses&format=csv',
      expect.objectContaining({
        method: 'POST',
        headers: { Authorization: 'Bearer tok-1' },
      })
    );

    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 413,
      text: async () => 'Payload too large',
    });
    await expect(
      startImportJob(9, 'tok-1', 'statement', { uri: 'file:///tmp/b.pdf', name: 'b.pdf' })
    ).rejects.toThrow('Payload too large');

    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: async () => {
        throw new Error('stream failed');
      },
    });
    await expect(
      startImportJob(9, 'tok-1', 'incomes', { uri: 'file:///tmp/c.csv', name: 'c.csv' })
    ).rejects.toThrow('Import upload failed (HTTP 500)');
  });

  it('lists, gets, and cancels transfer jobs with URL-encoded job IDs', async () => {
    (apiRequest as jest.Mock)
      .mockResolvedValueOnce([{ jobId: 'a' }])
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ jobId: 'a/b' })
      .mockResolvedValueOnce({ jobId: 'a/b', status: 'CANCELLED' });

    expect(await listTransferJobs(3)).toEqual([{ jobId: 'a' }]);
    expect(await listTransferJobs(3)).toEqual([]);
    await getTransferJob(3, 'a/b');
    expect(apiRequest).toHaveBeenCalledWith('/transfers/user/3/jobs/a%2Fb');
    await cancelTransferJob(3, 'a/b');
    expect(apiRequest).toHaveBeenCalledWith('/transfers/user/3/jobs/a%2Fb', { method: 'DELETE' });
  });

  it('downloads completed export artifacts, sanitizes filenames, and rejects non-2xx responses', async () => {
    (FileSystem.downloadAsync as jest.Mock).mockResolvedValueOnce({
      status: 200,
      uri: 'file:///cache/my_export.csv',
    });
    const uri = await downloadTransferJobToDevice(4, 'tok-2', {
      jobId: 'exp/1',
      filename: 'my export:2026.csv',
      contentType: 'text/csv',
    });
    expect(uri).toBe('file:///cache/my_export.csv');
    expect(FileSystem.downloadAsync).toHaveBeenCalledWith(
      'https://api.example.com/transfers/user/4/jobs/exp%2F1/download',
      'file:///cache/my_export_2026.csv',
      { headers: { Authorization: 'Bearer tok-2' } }
    );
    expect(saveFileToDevice).toHaveBeenCalledWith(
      'file:///cache/my_export_2026.csv',
      'my_export_2026.csv',
      'text/csv'
    );

    (FileSystem.downloadAsync as jest.Mock).mockResolvedValueOnce({
      status: 404,
      uri: 'file:///cache/err',
    });
    await expect(
      downloadTransferJobToDevice(4, 'tok-2', { jobId: 'missing' })
    ).rejects.toThrow('Failed to download completed export (HTTP 404)');
  });

  it('identifies terminal job statuses', () => {
    expect(isTerminalJobStatus('COMPLETED')).toBe(true);
    expect(isTerminalJobStatus('FAILED')).toBe(true);
    expect(isTerminalJobStatus('CANCELLED')).toBe(true);
    expect(isTerminalJobStatus('QUEUED')).toBe(false);
    expect(isTerminalJobStatus('RUNNING')).toBe(false);
  });
});
