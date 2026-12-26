/**
 * @file exportActions.ts
 * @description Async export executors for server-side Excel/PDF/HTML reports and
 * chunked client-side CSV/JSON/summary exports.
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { apiRequest, getEffectiveApiBaseUrl } from '../../services/api';
import {
  downloadTransferJobToDevice,
  getTransferJob,
  isTerminalJobStatus,
  startExportJob,
} from '../../services/transferJobs';
import { toDateOnly } from '../../utils/date';
import { saveFileToDevice } from '../../utils/fileDownloader';
import { ExportExpenseItem, ExportImportActionContext } from './types';

async function fetchFreshExpenses(userId: number | string | null): Promise<ExportExpenseItem[]> {
  if (!userId) return [];
  const latest = await apiRequest(`/expenses/user/${userId}`, { skipCache: true });
  return Array.isArray(latest) ? (latest as ExportExpenseItem[]) : [];
}

async function saveExportedFile(
  ctx: ExportImportActionContext,
  uri: string,
  filename: string,
  mime: string,
  uti: string
): Promise<void> {
  await saveFileToDevice(uri, filename, mime, uti, {
    onComplete: () =>
      ctx.showAlert('Download Complete', `${filename} is ready in your selected location.`),
  });
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/** Builds a plain-text executive spending summary for the selected date range. */
export function buildExecutiveSummary(
  items: ExportExpenseItem[],
  rangeLabel: string,
  currency?: string
): string {
  const total = items.reduce((s, e) => s + Number(e.amount || 0), 0);
  const byCat: Record<string, number> = {};
  items.forEach((e) => {
    const k = e.categoryName || e.category?.name || 'Uncategorized';
    byCat[k] = (byCat[k] || 0) + Number(e.amount || 0);
  });
  const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  return [
    `EXPENSETRACKER EXECUTIVE SUMMARY`,
    `Period: ${rangeLabel}`,
    `Transactions: ${items.length.toLocaleString()}`,
    `Total spend: ${currency || 'INR'} ${total.toFixed(2)}`,
    `Largest category: ${top ? `${top[0]} (${top[1].toFixed(2)})` : 'N/A'}`,
    `Average transaction: ${(total / items.length).toFixed(2)}`,
    '',
    'Top categories:',
    ...Object.entries(byCat)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([k, v]) => `${k}: ${v.toFixed(2)}`),
  ].join('\n');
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
    // Submit as an asynchronous server-side job so closing or backgrounding the app never loses the export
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
      if (status && status !== 404 && status !== 405 && status !== 501) {
        throw bgErr;
      }
    }

    const params = new URLSearchParams();
    if (ctx.range.from) params.set('from', ctx.range.from);
    if (ctx.range.to) params.set('to', ctx.range.to);
    params.set('currency', ctx.currency || 'INR');
    const storageDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!storageDir) throw new Error('Device storage directory is unavailable.');
    const uri = `${storageDir}${filename}`;
    const url = `${getEffectiveApiBaseUrl()}/reports/user/${ctx.userId}/export/range/${type}?${params.toString()}`;

    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Generating document format...',
      percent: 45,
      detail:
        type === 'excel'
          ? 'Formatting executive workbook cells'
          : 'Rendering PDF vector layouts',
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
    const msg = e instanceof Error ? e.message : 'Could not create the report.';
    ctx.showAlert('Export Failed', msg);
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
    const storageDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!storageDir) throw new Error('Device storage directory is unavailable.');
    const uri = `${storageDir}${filename}`;
    const params = new URLSearchParams();
    if (ctx.range.from) params.set('from', ctx.range.from);
    if (ctx.range.to) params.set('to', ctx.range.to);
    params.set('currency', ctx.currency || 'INR');
    const url = `${getEffectiveApiBaseUrl()}/reports/user/${ctx.userId}/export/html?${params.toString()}`;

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
    const msg = e instanceof Error ? e.message : 'Could not export HTML statement.';
    ctx.showAlert('Export Failed', msg);
  } finally {
    ctx.setBusy(null);
  }
}

/** Exports fresh filtered transactions as a local CSV, JSON, or plain-text summary file. */
export async function executeDataFileExport(
  ctx: ExportImportActionContext,
  type: 'csv' | 'json' | 'summary'
): Promise<void> {
  if (!ctx.validateRange()) return;
  try {
    ctx.setBusy(type);
    ctx.updateProgress({
      active: true,
      type: 'export',
      filename: `${type.toUpperCase()} Export`,
      stage: 'Fetching fresh transaction records...',
      percent: 20,
    });
    const latest = await fetchFreshExpenses(ctx.userId);
    const filtered = latest.filter((e: ExportExpenseItem) => {
      if (!ctx.range.from) return true;
      const itemDate = toDateOnly(e.expenseDate || e.date);
      return Boolean(itemDate && itemDate >= ctx.range.from && itemDate <= ctx.range.to);
    });
    if (!filtered.length) {
      ctx.updateProgress(null);
      ctx.showAlert('No data', 'There are no transactions in the selected period.');
      return;
    }
    const base = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!base) throw new Error('Device storage directory is unavailable.');
    let filename = '',
      fileData = '',
      mime = 'text/plain',
      uti = 'public.plain-text';
    const safeLabel = ctx.range.label.replace(/[^A-Za-z0-9]+/g, '_');

    if (type === 'csv') {
      filename = `Expenses_${safeLabel}.csv`;
      mime = 'text/csv';
      uti = 'public.comma-separated-values-text';

      // Prevents Hermes/V8 heap allocation spikes or OOM crashes on thousands/lakhs of transactions
      const CHUNK_SIZE = 2500;
      const rows: string[] = ['Date,Category,Description,Amount,Recurring'];
      for (let i = 0; i < filtered.length; i += CHUNK_SIZE) {
        const chunk = filtered.slice(i, i + CHUNK_SIZE);
        for (const e of chunk) {
          const row = [
            e.expenseDate,
            e.categoryName || e.category?.name || 'Uncategorized',
            e.description || '',
            e.amount || 0,
            e.isRecurring || e.recurring ? 'Yes' : 'No',
          ]
            .map((v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`)
            .join(',');
          rows.push(row);
        }
        const pct = Math.round(25 + ((i + chunk.length) / filtered.length) * 50);
        ctx.updateProgress({
          active: true,
          type: 'export',
          filename,
          stage: 'Encoding CSV ledger rows...',
          percent: Math.min(75, pct),
          detail: `Processed ${Math.min(i + chunk.length, filtered.length).toLocaleString()} of ${filtered.length.toLocaleString()} rows`,
        });
        // Yield to event loop for low-power device responsiveness
        await new Promise((r) => setTimeout(r, 0));
      }
      fileData = rows.join('\n');
    } else if (type === 'json') {
      filename = `Expenses_${safeLabel}.json`;
      mime = 'application/json';
      uti = 'public.json';
      ctx.updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'Serializing JSON ledger...',
        percent: 50,
        detail: `Serializing ${filtered.length.toLocaleString()} objects`,
      });
      fileData = JSON.stringify(
        filtered.map((e) => ({
          id: e.id,
          date: e.expenseDate,
          category: e.categoryName || e.category?.name || 'Uncategorized',
          description: e.description,
          amount: e.amount,
          isRecurring: Boolean(e.isRecurring || e.recurring),
        })),
        null,
        2
      );
    } else {
      filename = `Summary_${safeLabel}.txt`;
      fileData = buildExecutiveSummary(filtered, ctx.range.label, ctx.currency);
    }

    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Flushing to device storage...',
      percent: 85,
    });

    const uri = `${base}${filename}`;
    await FileSystem.writeAsStringAsync(uri, fileData, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Launching OS share sheet...',
      percent: 98,
    });

    await saveExportedFile(ctx, uri, filename, mime, uti);

    ctx.updateProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Data export completed!',
      percent: 100,
      done: true,
    });
    setTimeout(() => ctx.updateProgress(null), 4000);
  } catch (e: unknown) {
    ctx.updateProgress(null);
    const msg = e instanceof Error ? e.message : 'Could not export the selected data.';
    ctx.showAlert('Export Failed', msg);
  } finally {
    ctx.setBusy(null);
  }
}
