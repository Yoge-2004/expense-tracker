/**
 * @file localDataExport.ts
 * @description Chunked client-side CSV, JSON, and plain-text executive summary exporters (SRP).
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { apiRequest } from '../../services/api';
import { toDateOnly } from '../../utils/date';
import { saveFileToDevice } from '../../utils/fileDownloader';
import { ExportExpenseItem, ExportImportActionContext } from './types';

async function fetchFreshExpenses(userId: number | string | null): Promise<ExportExpenseItem[]> {
  if (!userId) return [];
  const latest = await apiRequest(`/expenses/user/${userId}`, { skipCache: true });
  return Array.isArray(latest) ? (latest as ExportExpenseItem[]) : [];
}

export async function saveExportedFile(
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
