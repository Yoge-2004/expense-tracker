/**
 * @file transferJobs.ts
 * @description Client for server-side asynchronous export & import jobs (/api/transfers).
 * Jobs continue running on the backend even if the user closes or backgrounds the mobile app,
 * and completed exports remain downloadable for up to 2 hours.
 */

import * as FileSystem from 'expo-file-system/legacy';
import { apiRequest, getEffectiveApiBaseUrl } from './api';
import { saveFileToDevice } from '../utils/fileDownloader';

export type TransferJobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';

export interface TransferJob {
  jobId: string;
  userId: number;
  type: 'EXPORT' | 'IMPORT';
  scope: string;
  format: string;
  status: TransferJobStatus;
  progress: number;
  stage: string;
  filename?: string | null;
  contentType?: string | null;
  sizeBytes?: number;
  downloadReady: boolean;
  summary?: Record<string, unknown>;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

/** Starts an asynchronous backend export job (CSV, Excel, or PDF) and returns its job descriptor. */
export async function startExportJob(
  userId: string | number,
  params: { scope?: string; format?: string; from?: string; to?: string; currency?: string }
): Promise<TransferJob> {
  const qs = new URLSearchParams();
  if (params.scope) qs.set('scope', params.scope);
  if (params.format) qs.set('format', params.format);
  if (params.from) qs.set('from', params.from);
  if (params.to) qs.set('to', params.to);
  if (params.currency) qs.set('currency', params.currency);
  return apiRequest<TransferJob>(`/transfers/user/${userId}/exports?${qs.toString()}`, {
    method: 'POST',
  });
}

/** Uploads a tabular or bank-statement file to start an asynchronous backend import job. */
export async function startImportJob(
  userId: string | number,
  token: string,
  kind: 'expenses' | 'incomes' | 'statement',
  file: { uri: string; name: string; mimeType?: string },
  format?: string
): Promise<TransferJob> {
  const qs = new URLSearchParams({ kind });
  if (format) qs.set('format', format);
  const baseUrl = await getEffectiveApiBaseUrl();
  const url = `${baseUrl}/transfers/user/${userId}/imports?${qs.toString()}`;

  const form = new FormData();
  form.append('file', {
    uri: file.uri,
    name: file.name || 'import.csv',
    type: file.mimeType || 'application/octet-stream',
  } as unknown as Blob);

  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || `Import upload failed (HTTP ${res.status})`);
  }
  return (await res.json()) as TransferJob;
}

/** Lists recent asynchronous export and import jobs for the authenticated user. */
export async function listTransferJobs(userId: string | number): Promise<TransferJob[]> {
  const res = await apiRequest<TransferJob[]>(`/transfers/user/${userId}/jobs`);
  return Array.isArray(res) ? res : [];
}

/** Polls the latest status and progress percentage of a specific transfer job by ID. */
export async function getTransferJob(userId: string | number, jobId: string): Promise<TransferJob> {
  return apiRequest<TransferJob>(`/transfers/user/${userId}/jobs/${encodeURIComponent(jobId)}`);
}

/** Cancels an in-flight asynchronous transfer job. */
export async function cancelTransferJob(userId: string | number, jobId: string): Promise<TransferJob> {
  return apiRequest<TransferJob>(`/transfers/user/${userId}/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  });
}

/** Downloads a completed export job artifact and saves or shares it on the user's device. */
export async function downloadTransferJobToDevice(
  userId: string | number,
  token: string,
  job: Pick<TransferJob, 'jobId' | 'filename' | 'contentType'>
): Promise<string> {
  const baseUrl = await getEffectiveApiBaseUrl();
  const url = `${baseUrl}/transfers/user/${userId}/jobs/${encodeURIComponent(job.jobId)}/download`;
  const safeName = (job.filename || `export-${job.jobId}.bin`).replace(/[^a-zA-Z0-9._-]/g, '_');
  const destUri = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${safeName}`;

  const dl = await FileSystem.downloadAsync(url, destUri, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (dl.status < 200 || dl.status >= 300) {
    throw new Error(`Failed to download completed export (HTTP ${dl.status})`);
  }
  await saveFileToDevice(dl.uri, safeName, job.contentType || 'application/octet-stream');
  return dl.uri;
}

/** Computes or performs `is terminal job status`. */
export function isTerminalJobStatus(status: TransferJobStatus | string): boolean {
  return status === 'COMPLETED' || status === 'FAILED' || status === 'CANCELLED';
}
