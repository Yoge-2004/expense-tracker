/**
 * @file useExportImportController.ts
 * @description Stateful export/import transfer controller hook managing period filtering,
 * persisted transfer progress, background server job polling, and delegation to focused
 * export/import/vault action executors (`hooks/exportImport/*`).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { Colors } from '../constants/theme';
import {
  TransferJob,
  cancelTransferJob,
  downloadTransferJobToDevice,
  listTransferJobs,
} from '../services/transferJobs';
import {
  ExportImportActionContext,
  MONTHS,
  RangeMode,
  TransferProgressInfo,
} from './exportImport/types';
import {
  executeDataFileExport,
  executeHtmlReportDownload,
  executeReportDownload,
} from './exportImport/exportActions';
import {
  executeDeviceVaultAction,
  executeFileImport,
  executeJsonPasteImport,
} from './exportImport/importAndVaultActions';

export { MONTHS } from './exportImport/types';
export type { ExportExpenseItem, RangeMode, TransferProgressInfo } from './exportImport/types';

const STORAGE_TRANSFER_JOB_KEY = '@expense_tracker_active_transfer_job';

export function useExportImportController(
  visible: boolean,
  onClose: () => void,
  onDataImported: () => void
) {
  const { userId, token, theme, currency, themeColors } = useAuth();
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

  // Synchronize and persist transfer status so OS suspension or screen locks never lose transfer state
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
    const restoreRecentTransfer = (logTag: string) => {
      void AsyncStorage.getItem(STORAGE_TRANSFER_JOB_KEY)
        .then((data) => {
          if (!data) return;
          try {
            const parsed: TransferProgressInfo = JSON.parse(data);
            if (Date.now() - (parsed.timestamp || 0) < 7200000) {
              setTransferProgress(parsed);
            } else {
              AsyncStorage.removeItem(STORAGE_TRANSFER_JOB_KEY).catch(() => {});
            }
          } catch (e) {
            console.debug(logTag, e);
          }
        })
        .catch(() => {});
    };

    restoreRecentTransfer('[ExportImportModal] Corrupted transfer progress cache:');
    const sub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        restoreRecentTransfer('[ExportImportModal] Wakeup transfer cache read error:');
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

  const actionCtx: ExportImportActionContext = {
    userId,
    token,
    currency,
    range,
    validateRange,
    setBusy,
    updateProgress,
    refreshServerJobs,
    showAlert,
    onDataImported,
    onClose,
  };

  const downloadReport = (type: 'excel' | 'pdf') => executeReportDownload(actionCtx, type);
  const downloadHtmlReport = () => executeHtmlReportDownload(actionCtx);
  const exportDataFile = (type: 'csv' | 'json' | 'summary') => executeDataFileExport(actionCtx, type);
  const importFile = (kind: 'excel' | 'csv' | 'json') => executeFileImport(actionCtx, kind);
  const runDeviceAction = (key: 'export' | 'check' | 'restore' | 'import') =>
    executeDeviceVaultAction(actionCtx, key);
  const importJson = () =>
    executeJsonPasteImport(actionCtx, json, () => {
      setJson('');
      setShowJson(false);
    });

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
