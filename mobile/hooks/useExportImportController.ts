/**
 * @file useExportImportController.ts
 * @description Stateful export/import transfer controller hook encapsulating period filtering,
 * background server transfer jobs, Excel/PDF/HTML/CSV/JSON downloads, file ingestion,
 * and device vault backup/restore actions (SRP extraction from ExportImportModal).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { saveFileToDevice } from '../utils/fileDownloader';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { Colors } from '../constants/theme';
import { apiRequest, getEffectiveApiBaseUrl } from '../services/api';
import {
  TransferJob,
  cancelTransferJob,
  downloadTransferJobToDevice,
  getTransferJob,
  isTerminalJobStatus,
  listTransferJobs,
  startExportJob,
} from '../services/transferJobs';
import { applyRestore, computeRestorePlan, exportDeviceCopy, importDeviceCopyFile } from '../services/ledgerVault';
import { planSamples } from '../utils/ledgerReconcile';
import { toDateOnly, toLocalDateString } from '../utils/date';

export interface ExportExpenseItem {
  id?: number | string;
  description?: string;
  amount?: number | string;
  expenseDate?: string;
  date?: string;
  categoryId?: number | string;
  categoryName?: string;
  category?: { name?: string };
  isRecurring?: boolean;
  recurring?: boolean;
}

interface Props {
  visible: boolean;
  expenses: ExportExpenseItem[];
  onClose: () => void;
  onDataImported: () => void;
}

export interface TransferProgressInfo {
  active: boolean;
  type: 'export' | 'import';
  filename: string;
  stage: string;
  percent: number;
  detail?: string;
  done?: boolean;
  timestamp?: number;
}

export type RangeMode = 'month' | 'custom' | 'all';
export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const STORAGE_TRANSFER_JOB_KEY = '@expense_tracker_active_transfer_job';


export function useExportImportController(visible: boolean, onClose: () => void, onDataImported: () => void) {
  const {userId, token, theme, currency, themeColors} = useAuth();
  const { showAlert } = useAlert();
  const c = themeColors || Colors[theme];
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<RangeMode>('month');
  const [month, setMonth] = useState(new Date().getMonth());
  const [year, setYear] = useState(new Date().getFullYear());
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [json, setJson] = useState('');
  const [showJson, setShowJson] = useState(false);
  const [transferProgress, setTransferProgress] = useState<TransferProgressInfo | null>(null);
  const [serverJobs, setServerJobs] = useState<TransferJob[]>([]);

  const refreshServerJobs = useCallback(async () => {
    if (!userId) return;
    try {
      const jobs = await listTransferJobs(userId);
      setServerJobs(jobs.slice(0, 6));
    } catch {
      // Ignore if backend does not support /transfers yet
    }
  }, [userId]);

  useEffect(() => {
    if (!visible || !userId) return;
    void refreshServerJobs();
    const timer = setInterval(() => {
      void refreshServerJobs();
    }, 2500);
    return () => clearInterval(timer);
  }, [visible, userId, refreshServerJobs]);

  // Synchronize and persist transfer status so that OS low-power suspension or screen locks never lose transfer state
  const updateProgress = useCallback((info: TransferProgressInfo | null) => {
    setTransferProgress(info);
    if (!info) {
      AsyncStorage.removeItem(STORAGE_TRANSFER_JOB_KEY).catch(() => {});
    } else {
      AsyncStorage.setItem(
        STORAGE_TRANSFER_JOB_KEY,
        JSON.stringify({ ...info, timestamp: Date.now() })
      ).catch(() => {});
    }
  }, []);

  useEffect(() => {
    // Restore any active/recent transfer task upon mount
    void AsyncStorage.getItem(STORAGE_TRANSFER_JOB_KEY).then((data) => {
      if (data) {
        try {
          const parsed: TransferProgressInfo = JSON.parse(data);
          // If task completed or updated within 2 hours, restore for visibility
          if (Date.now() - (parsed.timestamp || 0) < 7200000) {
            setTransferProgress(parsed);
          } else {
            AsyncStorage.removeItem(STORAGE_TRANSFER_JOB_KEY).catch(() => {});
          }
        } catch (e) {
          console.debug('[ExportImportModal] Corrupted transfer progress cache:', e);
        }
      }
    }).catch(() => {});

    // Listen to device wake/app resume to recover in-flight or background-completed jobs
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        void AsyncStorage.getItem(STORAGE_TRANSFER_JOB_KEY).then((data) => {
          if (data) {
            try {
              const parsed: TransferProgressInfo = JSON.parse(data);
              if (Date.now() - (parsed.timestamp || 0) < 7200000) {
                setTransferProgress(parsed);
              }
            } catch (e) {
              console.debug('[ExportImportModal] Wakeup transfer cache read error:', e);
            }
          }
        }).catch(() => {});
      }
    });

    return () => {
      sub.remove();
    };
  }, []);

  const range = useMemo(() => {
    if (mode === 'month') {
      const end = new Date(year, month + 1, 0);
      const pad = (n: number) => String(n).padStart(2, '0');
      return {
        from: `${year}-${pad(month + 1)}-01`,
        to: `${year}-${pad(month + 1)}-${pad(end.getDate())}`,
        label: `${MONTHS[month]} ${year}`,
      };
    }
    if (mode === 'custom') {
      return {
        from: from.trim(),
        to: to.trim(),
        label: from.trim() && to.trim() ? `${from.trim()} to ${to.trim()}` : 'Custom range',
      };
    }
    return { from: '', to: '', label: 'All Recorded Time' };
  }, [mode, month, year, from, to]);

  const validateRange = () => {
    if (mode === 'custom') {
      const dateRx = /^\d{4}-\d{2}-\d{2}$/;
      if (!from.trim() || !to.trim()) {
        showAlert('Missing dates', 'Please enter both start and end dates (YYYY-MM-DD).');
        return false;
      }
      if (!dateRx.test(from.trim()) || !dateRx.test(to.trim())) {
        showAlert('Invalid format', 'Please use YYYY-MM-DD format.');
        return false;
      }
    }
    if (range.from && range.to && range.to < range.from) {
      showAlert('Invalid range', 'The end date must be on or after the start date.');
      return false;
    }
    return true;
  };

  const freshExpenses = async (): Promise<ExportExpenseItem[]> => {
    if (!userId) return [];
    const latest = await apiRequest(`/expenses/user/${userId}`, { skipCache: true });
    return Array.isArray(latest) ? (latest as ExportExpenseItem[]) : [];
  };

  const save = async (uri: string, filename: string, mime: string, uti: string) => {
    await saveFileToDevice(uri, filename, mime, uti, {
      onComplete: () =>
        showAlert('Download Complete', `${filename} is ready in your selected location.`),
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  };

  const downloadReport = async (type: 'excel' | 'pdf') => {
    if (!validateRange() || !userId) return;
    const safeLabel = range.label.replace(/[^A-Za-z0-9]+/g, '_');
    const filename =
      type === 'excel' ? `ExpenseTracker_${safeLabel}.xlsx` : `ExpenseTracker_${safeLabel}.pdf`;
    try {
      setBusy(type);
      updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'Querying transaction ledger...',
        percent: 15,
        detail: `Aggregating period: ${range.label}`,
      });
      // Submit as an asynchronous server-side job so closing or backgrounding the app never loses the export
      try {
        const queued = await startExportJob(userId, {
          scope: 'range',
          format: type,
          from: range.from || undefined,
          to: range.to || undefined,
          currency: currency || 'INR',
        });
        void refreshServerJobs();
        let current = queued;
        const deadline = Date.now() + 180_000;
        while (!isTerminalJobStatus(current.status) && Date.now() < deadline) {
          updateProgress({
            active: true,
            type: 'export',
            filename: current.filename || filename,
            stage: current.stage || 'Building report on server (safe to close app)...',
            percent: Math.max(15, Math.min(92, current.progress || 40)),
            detail: 'Running in background on server',
          });
          await new Promise((r) => setTimeout(r, 1400));
          current = await getTransferJob(userId, queued.jobId);
        }
        void refreshServerJobs();
        if (current.status === 'COMPLETED' && current.downloadReady && token) {
          updateProgress({
            active: true,
            type: 'export',
            filename: current.filename || filename,
            stage: 'Saving completed export to device...',
            percent: 96,
          });
          await downloadTransferJobToDevice(userId, token, current);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          updateProgress({
            active: true,
            type: 'export',
            filename: current.filename || filename,
            stage: 'Report downloaded!',
            percent: 100,
            done: true,
          });
          setTimeout(() => updateProgress(null), 3500);
          return;
        }
        if (current.status === 'CANCELLED') {
          updateProgress(null);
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
      if (range.from) params.set('from', range.from);
      if (range.to) params.set('to', range.to);
      params.set('currency', currency || 'INR');
      const storageDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!storageDir) throw new Error('Device storage directory is unavailable.');
      const uri = `${storageDir}${filename}`;
      const url = `${getEffectiveApiBaseUrl()}/reports/user/${userId}/export/range/${type}?${params.toString()}`;

      updateProgress({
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
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
        (downloadData) => {
          const total = downloadData.totalBytesExpectedToWrite;
          const written = downloadData.totalBytesWritten;
          const pct = total > 0 ? Math.round((written / total) * 100) : 75;
          updateProgress({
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

      updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'Saving to device...',
        percent: 98,
        detail: 'Ready to write to local storage',
      });

      await save(
        result.uri,
        filename,
        type === 'excel'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/pdf',
        type === 'excel' ? 'com.microsoft.excel.xlsx' : 'com.adobe.pdf'
      );
      updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'Report generated successfully!',
        percent: 100,
        done: true,
      });
      setTimeout(() => updateProgress(null), 4000);
    } catch (e: unknown) {
      updateProgress(null);
      const msg = e instanceof Error ? e.message : 'Could not create the report.';
      showAlert('Export Failed', msg);
    } finally {
      setBusy(null);
    }
  };

  const downloadHtmlReport = async () => {
    if (!userId) return;
    try {
      setBusy('html');
      updateProgress({
        active: true,
        type: 'export',
        filename: 'HTML Statement',
        stage: 'Compiling financial metrics & statements...',
        percent: 25,
      });
      const safeLabel = range.label.replace(/[^A-Za-z0-9]+/g, '_');
      const filename = `ExpenseTracker_Statement_${safeLabel}.html`;
      const storageDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!storageDir) throw new Error('Device storage directory is unavailable.');
      const uri = `${storageDir}${filename}`;
      const params = new URLSearchParams();
      if (range.from) params.set('from', range.from);
      if (range.to) params.set('to', range.to);
      params.set('currency', currency || 'INR');
      const url = `${getEffectiveApiBaseUrl()}/reports/user/${userId}/export/html?${params.toString()}`;

      updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'Rendering interactive obsidian HTML statement...',
        percent: 60,
      });

      const downloadResumable = FileSystem.createDownloadResumable(
        url,
        uri,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
        (downloadData) => {
          const total = downloadData.totalBytesExpectedToWrite;
          const written = downloadData.totalBytesWritten;
          const pct = total > 0 ? Math.round((written / total) * 100) : 75;
          updateProgress({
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

      await save(result.uri, filename, 'text/html', 'public.html');
      updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'HTML Statement exported successfully!',
        percent: 100,
        done: true,
      });
      setTimeout(() => updateProgress(null), 4000);
    } catch (e: unknown) {
      updateProgress(null);
      const msg = e instanceof Error ? e.message : 'Could not export HTML statement.';
      showAlert('Export Failed', msg);
    } finally {
      setBusy(null);
    }
  };

  const exportDataFile = async (type: 'csv' | 'json' | 'summary') => {
    if (!validateRange()) return;
    try {
      setBusy(type);
      updateProgress({
        active: true,
        type: 'export',
        filename: `${type.toUpperCase()} Export`,
        stage: 'Fetching fresh transaction records...',
        percent: 20,
      });
      const latest = await freshExpenses();
      const filtered = latest.filter((e: ExportExpenseItem) => {
        if (!range.from) return true;
        const itemDate = toDateOnly(e.expenseDate || e.date);
        return Boolean(itemDate && itemDate >= range.from && itemDate <= range.to);
      });
      if (!filtered.length) {
        updateProgress(null);
        showAlert('No data', 'There are no transactions in the selected period.');
        return;
      }
      const base = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!base) throw new Error('Device storage directory is unavailable.');
      let filename = '',
        fileData = '',
        mime = 'text/plain',
        uti = 'public.plain-text';
      const safeLabel = range.label.replace(/[^A-Za-z0-9]+/g, '_');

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
          updateProgress({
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
        updateProgress({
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
        fileData = buildSummary(filtered);
      }

      updateProgress({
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

      updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'Launching OS share sheet...',
        percent: 98,
      });

      await save(uri, filename, mime, uti);

      updateProgress({
        active: true,
        type: 'export',
        filename,
        stage: 'Data export completed!',
        percent: 100,
        done: true,
      });
      setTimeout(() => updateProgress(null), 4000);
    } catch (e: unknown) {
      updateProgress(null);
      const msg = e instanceof Error ? e.message : 'Could not export the selected data.';
      showAlert('Export Failed', msg);
    } finally {
      setBusy(null);
    }
  };

  const buildSummary = (items: ExportExpenseItem[]) => {
    const total = items.reduce((s, e) => s + Number(e.amount || 0), 0);
    const byCat: Record<string, number> = {};
    items.forEach((e) => {
      const k = e.categoryName || e.category?.name || 'Uncategorized';
      byCat[k] = (byCat[k] || 0) + Number(e.amount || 0);
    });
    const top = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    return [
      `EXPENSETRACKER EXECUTIVE SUMMARY`,
      `Period: ${range.label}`,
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
  };

  const importFile = async (kind: 'excel' | 'csv' | 'json') => {
    try {
      setBusy(`import-${kind}`);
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
        setBusy(null);
        return;
      }
      const asset = result.assets[0];
      updateProgress({
        active: true,
        type: 'import',
        filename: asset.name || `${kind.toUpperCase()} file`,
        stage: 'Connecting to import service...',
        percent: 15,
        detail: 'Preparing multipart payload stream',
      });

      const uploadTask = FileSystem.createUploadTask(
        `${getEffectiveApiBaseUrl()}/expenses/user/${userId}/import/${kind}`,
        asset.uri,
        {
          fieldName: 'file',
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.MULTIPART,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
        (uploadData) => {
          const total = uploadData.totalBytesExpectedToSend;
          const sent = uploadData.totalBytesSent;
          const pct = total > 0 ? Math.round((sent / total) * 100) : 50;
          updateProgress({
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

      updateProgress({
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
        showAlert(
          'Import Complete',
          `Imported ${(data.imported ?? 0).toLocaleString()} transaction(s).${
            data.failedRows ? ` ${data.failedRows} row(s) were skipped.` : ''
          }`
        );
        onDataImported();
        onClose();
      }, 1200);
    } catch (e: unknown) {
      updateProgress(null);
      const msg = e instanceof Error ? e.message : 'Could not import the file.';
      showAlert('Import Failed', msg);
    } finally {
      setBusy(null);
    }
  };

  const describePlan = (p: { categories: unknown[]; expenses: unknown[]; incomes: unknown[]; goals: unknown[]; loans: unknown[]; budgets: unknown[]; subscriptions: unknown[] }) =>
    `${p.expenses.length} expenses, ${p.incomes.length} incomes, ${p.goals.length} goals, ${p.loans.length} loans, ` +
    `${p.budgets.length} budgets, ${p.subscriptions.length} recurring, ${p.categories.length} categories`;

  const conflictNote = (n: number) =>
    n > 0 ? `\n\n${n} more look like records the server already has in an edited form; those are left alone.` : '';

  const runDeviceAction = async (key: 'export' | 'check' | 'restore' | 'import') => {
    if (!userId) return;
    setBusy(`device-${key}`);
    try {
      if (key === 'export') {
        const r = await exportDeviceCopy(userId);
        showAlert(r.ok ? 'Device copy saved' : 'Nothing to export', r.ok ? `${r.records.toLocaleString()} records saved to a file.` : 'This device holds no cached data.');
        return;
      }
      if (key === 'import') {
        const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'text/plain', '*/*'], copyToCacheDirectory: true });
        if (picked.canceled || !picked.assets?.[0]) return;
        const r = await importDeviceCopyFile(userId, picked.assets[0].uri);
        const foreign = r.fromUserId && r.fromUserId !== String(userId)
          ? ' The file came from a different account id; records are still matched by content.'
          : '';
        showAlert('Device copy loaded', `${r.records.toLocaleString()} records read, ${r.added.toLocaleString()} new to this phone's safety copy. Nothing has been sent to the server yet; use Compare with server, then Restore to server.${foreign}`);
        return;
      }
      const result = await computeRestorePlan(userId);
      if (!result) {
        showAlert('Nothing on this device', 'No cached data was found for this account on this phone.');
        return;
      }
      if (key === 'check') {
        showAlert(
          result.total === 0 ? 'Server is up to date' : 'Server is missing data',
          result.total === 0
            ? `All ${result.deviceRecords.toLocaleString()} records on this device are already on the server.`
            : `Missing on the server: ${describePlan(result.plan)}.\n\nExamples:\n${planSamples(result.plan).join('\n')}${conflictNote(result.conflicts)}`
        );
        return;
      }
      if (result.total === 0) {
        showAlert('Already in sync', 'The server already has everything this device holds.');
        return;
      }
      const startRestore = (includeConflicts: boolean) => {
        setBusy('device-restore');
        applyRestore(userId, undefined, { includeConflicts })
          .then((r) => {
            onDataImported();
            showAlert(
              r.verified ? 'Restore verified' : 'Restore finished with gaps',
              r.verified
                ? `${r.created.toLocaleString()} records added. A fresh comparison shows the server now has everything on this device.${r.conflicts ? ` ${r.conflicts} look-alike records were left as the server has them.` : ''}`
                : `${r.created.toLocaleString()} of ${r.attempted.toLocaleString()} added. Still missing: ${r.remainingAfterVerify}. Failed: ${r.failures.length}. Run Restore again to retry.`
            );
          })
          .catch((e: unknown) => {
            const msg = e instanceof Error ? e.message : 'Could not reach the server. Nothing was lost; try again.';
            showAlert('Restore stopped', msg);
          })
          .finally(() => setBusy(null));
      };
      showAlert('Restore to server?', `This adds only what the server is missing: ${describePlan(result.plan)}. Nothing is edited or deleted.\n\nExamples:\n${planSamples(result.plan).join('\n')}${conflictNote(result.conflicts)}`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Restore', onPress: () => startRestore(false) },
        ...(result.conflicts > 0 ? [{ text: 'Restore incl. look-alikes', onPress: () => startRestore(true) }] : []),
      ]);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Please try again.';
      showAlert('Could not complete', msg);
    } finally {
      setBusy(null);
    }
  };

  const importJson = async () => {
    try {
      const items = JSON.parse(json);
      if (!Array.isArray(items) || !items.length) {
        throw new Error('Please provide an array with at least one transaction.');
      }
      setBusy('import-json-paste');
      updateProgress({
        active: true,
        type: 'import',
        filename: 'Pasted JSON Records',
        stage: 'Ingesting transactions...',
        percent: 10,
        detail: `Starting batch ingest for ${items.length.toLocaleString()} items`,
      });

      let count = 0;
      // 2026 Batch chunking with event loop yields
      const CHUNK_SIZE = 50;
      for (let i = 0; i < items.length; i += CHUNK_SIZE) {
        const chunk = items.slice(i, i + CHUNK_SIZE);
        await Promise.all(
          chunk.map(async (item: Record<string, unknown>) => {
            if (item.amount && item.description) {
              await apiRequest(`/expenses/user/${userId}`, {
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
        updateProgress({
          active: true,
          type: 'import',
          filename: 'Pasted JSON Records',
          stage: 'Batch importing records...',
          percent: Math.min(95, pct),
          detail: `Committed ${count.toLocaleString()} of ${items.length.toLocaleString()} records`,
        });
        await new Promise((r) => setTimeout(r, 0));
      }

      updateProgress({
        active: true,
        type: 'import',
        filename: 'Pasted JSON Records',
        stage: 'Import complete!',
        percent: 100,
        done: true,
        detail: `Successfully imported ${count.toLocaleString()} expense(s)`,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showAlert('Import Complete', `Imported ${count.toLocaleString()} expense(s).`);
      setJson('');
      setShowJson(false);
      onDataImported();
      setTimeout(() => updateProgress(null), 4000);
      onClose();
    } catch (e: unknown) {
      updateProgress(null);
      const msg = e instanceof Error ? e.message : 'Please paste a valid JSON array of expenses.';
      showAlert('Invalid JSON', msg);
    } finally {
      setBusy(null);
    }
  };


  return {
    c,
    userId,
    token,
    showAlert,
    updateProgress,
    width,
    mode,
    setMode,
    month,
    setMonth,
    year,
    setYear,
    from,
    setFrom,
    to,
    setTo,
    busy,
    json,
    setJson,
    showJson,
    setShowJson,
    transferProgress,
    serverJobs,
    range,
    refreshServerJobs,
    downloadReport,
    downloadHtmlReport,
    exportDataFile,
    importFile,
    runDeviceAction,
    importJson,
    cancelTransferJob,
    downloadTransferJobToDevice,
  };
}
