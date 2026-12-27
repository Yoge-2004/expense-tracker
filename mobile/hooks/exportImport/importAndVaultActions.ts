/**
 * @file importAndVaultActions.ts
 * @description Async executors for multipart Excel/CSV/JSON file import, pasted JSON batch
 * ingestion, and re-exported on-device ledger safety-copy operations.
 */

import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { apiRequest, getEffectiveApiBaseUrl } from '../../services/api';
import { toLocalDateString } from '../../utils/date';
import { ExportImportActionContext } from './types';

export { executeDeviceVaultAction } from './deviceVaultActions';

/** Picks and uploads an Excel, CSV, or JSON file to the server import endpoint. */
export async function executeFileImport(
  ctx: ExportImportActionContext,
  kind: 'excel' | 'csv' | 'json'
): Promise<void> {
  try {
    ctx.setBusy(`import-${kind}`);
    const result = await DocumentPicker.getDocumentAsync({
      type:
        kind === 'excel'
          ? [
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              'application/vnd.ms-excel',
            ]
          : kind === 'csv'
          ? ['text/csv', 'text/comma-separated-values', 'application/csv']
          : ['application/json'],
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets?.length) {
      ctx.setBusy(null);
      return;
    }
    const asset = result.assets[0];
    ctx.updateProgress({
      active: true,
      type: 'import',
      filename: asset.name || `${kind.toUpperCase()} file`,
      stage: 'Connecting to import service...',
      percent: 15,
      detail: 'Preparing multipart payload stream',
    });

    const uploadTask = FileSystem.createUploadTask(
      `${getEffectiveApiBaseUrl()}/expenses/user/${ctx.userId}/import/${kind}`,
      asset.uri,
      {
        fieldName: 'file',
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        headers: ctx.token ? { Authorization: `Bearer ${ctx.token}` } : {},
      },
      (uploadData) => {
        const total = uploadData.totalBytesExpectedToSend;
        const sent = uploadData.totalBytesSent;
        const pct = total > 0 ? Math.round((sent / total) * 100) : 50;
        ctx.updateProgress({
          active: true,
          type: 'import',
          filename: asset.name || `${kind.toUpperCase()} file`,
          stage:
            pct >= 100
              ? 'Server ledger parsing & schema validation...'
              : 'Streaming multipart payload...',
          percent: Math.min(96, Math.max(15, pct)),
          detail:
            total > 0
              ? `${Math.round(sent / 1024)} KB / ${Math.round(total / 1024)} KB (${pct}%)`
              : `${Math.round(sent / 1024)} KB uploaded`,
        });
      }
    );

    const res = await uploadTask.uploadAsync();
    if (!res || res.status < 200 || res.status >= 300)
      throw new Error(res?.body || `HTTP ${res?.status || 500}`);
    const data = JSON.parse(res.body || '{}');

    ctx.updateProgress({
      active: true,
      type: 'import',
      filename: asset.name || `${kind.toUpperCase()} file`,
      stage: 'Import finalized successfully!',
      percent: 100,
      done: true,
      detail: `Committed ${(data.imported ?? 0).toLocaleString()} transaction(s)`,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setTimeout(() => {
      ctx.showAlert(
        'Import Complete',
        `Imported ${(data.imported ?? 0).toLocaleString()} transaction(s).${
          data.failedRows ? ` ${data.failedRows} row(s) were skipped.` : ''
        }`
      );
      ctx.onDataImported();
      ctx.onClose();
    }, 1200);
  } catch (e: unknown) {
    ctx.updateProgress(null);
    const msg = e instanceof Error ? e.message : 'Could not import the file.';
    ctx.showAlert('Import Failed', msg);
  } finally {
    ctx.setBusy(null);
  }
}

/** Parses and batch-ingests a pasted JSON array of expense records. */
export async function executeJsonPasteImport(
  ctx: ExportImportActionContext,
  rawJson: string,
  onSuccessReset: () => void
): Promise<void> {
  try {
    const items = JSON.parse(rawJson);
    if (!Array.isArray(items) || !items.length) {
      throw new Error('Please provide an array with at least one transaction.');
    }
    ctx.setBusy('import-json-paste');
    ctx.updateProgress({
      active: true,
      type: 'import',
      filename: 'Pasted JSON Records',
      stage: 'Ingesting transactions...',
      percent: 10,
      detail: `Starting batch ingest for ${items.length.toLocaleString()} items`,
    });

    let count = 0;
    const CHUNK_SIZE = 50;
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const chunk = items.slice(i, i + CHUNK_SIZE);
      await Promise.all(
        chunk.map(async (item: Record<string, unknown>) => {
          if (item.amount && item.description) {
            await apiRequest(`/expenses/user/${ctx.userId}`, {
              method: 'POST',
              body: JSON.stringify({
                description: String(item.description),
                amount: Number(item.amount),
                expenseDate: (item.expenseDate as string) || toLocalDateString(),
                categoryId: (item.categoryId as number) || 1,
              }),
            });
            count++;
          }
        })
      );
      const pct = Math.round(10 + ((i + chunk.length) / items.length) * 85);
      ctx.updateProgress({
        active: true,
        type: 'import',
        filename: 'Pasted JSON Records',
        stage: 'Batch importing records...',
        percent: Math.min(95, pct),
        detail: `Committed ${count.toLocaleString()} of ${items.length.toLocaleString()} records`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }

    ctx.updateProgress({
      active: true,
      type: 'import',
      filename: 'Pasted JSON Records',
      stage: 'Import complete!',
      percent: 100,
      done: true,
      detail: `Successfully imported ${count.toLocaleString()} expense(s)`,
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    ctx.showAlert('Import Complete', `Imported ${count.toLocaleString()} expense(s).`);
    onSuccessReset();
    ctx.onDataImported();
    setTimeout(() => ctx.updateProgress(null), 4000);
    ctx.onClose();
  } catch (e: unknown) {
    ctx.updateProgress(null);
    const msg = e instanceof Error ? e.message : 'Please paste a valid JSON array of expenses.';
    ctx.showAlert('Invalid JSON', msg);
  } finally {
    ctx.setBusy(null);
  }
}
