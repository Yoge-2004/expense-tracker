/**
 * @file exportActions.ts
 * @description Async export executors for server-side Excel/PDF/HTML reports.
 * Client-side CSV/JSON/summary exports live in `./localDataExport`.
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { getEffectiveApiBaseUrl } from '../../services/api';
import {
  downloadTransferJobToDevice,
  getTransferJob,
  isTerminalJobStatus,
  startExportJob,
} from '../../services/transferJobs';
import { ExportImportActionContext } from './types';
import { saveExportedFile } from './localDataExport';

export { buildExecutiveSummary, executeDataFileExport } from './localDataExport';

function buildRangeQuery(ctx: ExportImportActionContext): string {
  const params = new URLSearchParams();
  if (ctx.range.from) params.set('from', ctx.range.from);
  if (ctx.range.to) params.set('to', ctx.range.to);
  params.set('currency', ctx.currency || 'INR');
  return params.toString();
}

function resolveStorageUri(filename: string): string {
  const storageDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!storageDir) throw new Error('Device storage directory is unavailable.');
  return `${storageDir}${filename}`;
}

/** Downloads an Excel or PDF report via async server transfer job with streaming fallback. */
export async function executeReportDownload(
  ctx: ExportImportActionContext,
  type: 'excel' | 'pdf'
): Promise<void> {
  if (!ctx.validateRange() || !ctx.userId) return;
  const safeLabel = ctx.range.label.replace(/[^A-Za-z0-9]+/g, '_');
  const filename =
    type === 'excel' ? `ExpenseTracker_${safeLabel}.xlsx` : `ExpenseTracker_${safeLabel}.pdf`;
  try {
    ctx.setBusy(type);
    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Querying transaction ledger...',
      percent: 15,
      detail: `Aggregating period: ${ctx.range.label}`,
    });
    try {
      const queued = await startExportJob(ctx.userId, {
        scope: 'range',
        format: type,
        from: ctx.range.from || undefined,
        to: ctx.range.to || undefined,
        currency: ctx.currency || 'INR',
      });
      void ctx.refreshServerJobs();
      let current = queued;
      const deadline = Date.now() + 180_000;
      while (!isTerminalJobStatus(current.status) && Date.now() < deadline) {
        ctx.updateProgress({
          active: true,
          type: 'export',
          filename: current.filename || filename,
          stage: current.stage || 'Building report on server (safe to close app)...',
          percent: Math.max(15, Math.min(92, current.progress || 40)),
          detail: 'Running in background on server',
        });
        await new Promise((r) => setTimeout(r, 1400));
        current = await getTransferJob(ctx.userId, queued.jobId);
      }
      void ctx.refreshServerJobs();
      if (current.status === 'COMPLETED' && current.downloadReady && ctx.token) {
        ctx.updateProgress({
          active: true,
          type: 'export',
          filename: current.filename || filename,
          stage: 'Saving completed export to device...',
          percent: 96,
        });
        await downloadTransferJobToDevice(ctx.userId, ctx.token, current);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        ctx.updateProgress({
          active: true,
          type: 'export',
          filename: current.filename || filename,
          stage: 'Report downloaded!',
          percent: 100,
          done: true,
        });
        setTimeout(() => ctx.updateProgress(null), 3500);
        return;
      }
      if (current.status === 'CANCELLED') {
        ctx.updateProgress(null);
        return;
      }
      if (current.status === 'FAILED') {
        throw new Error(current.error || 'Background export failed.');
      }
    } catch (bgErr: unknown) {
      const status = (bgErr as { status?: number })?.status;
      if (status && status !== 404 && status !== 405 && status !== 501) throw bgErr;
    }

    const uri = resolveStorageUri(filename);
    const url = `${getEffectiveApiBaseUrl()}/reports/user/${ctx.userId}/export/range/${type}?${buildRangeQuery(ctx)}`;

    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Generating document format...',
      percent: 45,
      detail: type === 'excel' ? 'Formatting executive workbook cells' : 'Rendering PDF vector layouts',
    });

    const downloadResumable = FileSystem.createDownloadResumable(
      url,
      uri,
      { headers: ctx.token ? { Authorization: `Bearer ${ctx.token}` } : {} },
      (downloadData) => {
        const total = downloadData.totalBytesExpectedToWrite;
        const written = downloadData.totalBytesWritten;
        const pct = total > 0 ? Math.round((written / total) * 100) : 75;
        ctx.updateProgress({
          active: true,
          type: 'export',
          filename,
          stage: 'Streaming document payload...',
          percent: Math.min(95, Math.max(50, pct)),
          detail:
            total > 0
              ? `${Math.round(written / 1024)} KB / ${Math.round(total / 1024)} KB (${pct}%)`
              : `${Math.round(written / 1024)} KB received`,
        });
      }
    );
    const result = await downloadResumable.downloadAsync();
    if (!result || result.status !== 200)
      throw new Error(`Server returned HTTP ${result?.status || 500}`);

    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Saving to device...',
      percent: 98,
      detail: 'Ready to write to local storage',
    });

    await saveExportedFile(
      ctx,
      result.uri,
      filename,
      type === 'excel'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/pdf',
      type === 'excel' ? 'com.microsoft.excel.xlsx' : 'com.adobe.pdf'
    );
    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Report generated successfully!',
      percent: 100,
      done: true,
    });
    setTimeout(() => ctx.updateProgress(null), 4000);
  } catch (e: unknown) {
    ctx.updateProgress(null);
    ctx.showAlert('Export Failed', e instanceof Error ? e.message : 'Could not create the report.');
  } finally {
    ctx.setBusy(null);
  }
}

/** Downloads an interactive HTML financial statement for the selected date range. */
export async function executeHtmlReportDownload(ctx: ExportImportActionContext): Promise<void> {
  if (!ctx.userId) return;
  try {
    ctx.setBusy('html');
    ctx.updateProgress({
      active: true,
      type: 'export',
      filename: 'HTML Statement',
      stage: 'Compiling financial metrics & statements...',
      percent: 25,
    });
    const safeLabel = ctx.range.label.replace(/[^A-Za-z0-9]+/g, '_');
    const filename = `ExpenseTracker_Statement_${safeLabel}.html`;
    const uri = resolveStorageUri(filename);
    const url = `${getEffectiveApiBaseUrl()}/reports/user/${ctx.userId}/export/html?${buildRangeQuery(ctx)}`;

    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Rendering interactive obsidian HTML statement...',
      percent: 60,
    });

    const downloadResumable = FileSystem.createDownloadResumable(
      url,
      uri,
      { headers: ctx.token ? { Authorization: `Bearer ${ctx.token}` } : {} },
      (downloadData) => {
        const total = downloadData.totalBytesExpectedToWrite;
        const written = downloadData.totalBytesWritten;
        const pct = total > 0 ? Math.round((written / total) * 100) : 75;
        ctx.updateProgress({
          active: true,
          type: 'export',
          filename,
          stage: 'Transferring statement file...',
          percent: Math.min(95, Math.max(60, pct)),
          detail: `${Math.round(written / 1024)} KB downloaded`,
        });
      }
    );
    const result = await downloadResumable.downloadAsync();
    if (!result || result.status !== 200)
      throw new Error(`Server returned HTTP ${result?.status || 500}`);

    await saveExportedFile(ctx, result.uri, filename, 'text/html', 'public.html');
    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'HTML Statement exported successfully!',
      percent: 100,
      done: true,
    });
    setTimeout(() => ctx.updateProgress(null), 4000);
  } catch (e: unknown) {
    ctx.updateProgress(null);
    ctx.showAlert('Export Failed', e instanceof Error ? e.message : 'Could not export HTML statement.');
  } finally {
    ctx.setBusy(null);
  }
}
