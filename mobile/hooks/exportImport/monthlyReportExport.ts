/**
 * @file monthlyReportExport.ts
 * @description Shared types, month catalog, and PDF/Excel/HTML file export executors
 * for `useMonthlyReportController` (SRP).
 */

import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { getEffectiveApiBaseUrl, getSession } from '../../services/api';
import { saveFileToDevice } from '../../utils/fileDownloader';

export const ALL_MONTHS = [
  { num: 1, name: 'Jan', full: 'January' },
  { num: 2, name: 'Feb', full: 'February' },
  { num: 3, name: 'Mar', full: 'March' },
  { num: 4, name: 'Apr', full: 'April' },
  { num: 5, name: 'May', full: 'May' },
  { num: 6, name: 'Jun', full: 'June' },
  { num: 7, name: 'Jul', full: 'July' },
  { num: 8, name: 'Aug', full: 'August' },
  { num: 9, name: 'Sep', full: 'September' },
  { num: 10, name: 'Oct', full: 'October' },
  { num: 11, name: 'Nov', full: 'November' },
  { num: 12, name: 'Dec', full: 'December' },
];

export interface MonthlyTransferProgress {
  active: boolean;
  type: 'export' | 'import';
  filename: string;
  stage: string;
  percent: number;
  detail?: string;
  done?: boolean;
}

export interface CategoryBreakdownItem {
  categoryName: string;
  totalAmount: number;
  percentage: number;
}

export interface TopExpenseItem {
  description: string;
  expenseDate: string;
  categoryName?: string;
  amount: number;
}

export interface MonthlyReportData {
  totalOutflow?: number;
  dailyAverage?: number;
  insights?: string[];
  categoryBreakdown?: CategoryBreakdownItem[];
  topExpenses?: TopExpenseItem[];
}

export interface BinaryExportParams {
  kind: 'pdf' | 'excel';
  userId: string;
  currency: string;
  selectedYear: number;
  selectedMonth: number;
  setLoading: (loading: boolean) => void;
  setTransferProgress: (progress: MonthlyTransferProgress | null) => void;
  scheduleClearProgress: (delayMs: number) => void;
  showAlert: (
    title: string,
    message: string,
    buttons?: Array<{ text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }>,
    type?: 'info' | 'success' | 'warning' | 'error' | 'destructive'
  ) => void;
}

/** Streams a monthly PDF statement or Excel workbook from the backend and saves it to device storage. */
export async function exportMonthlyBinaryReport(params: BinaryExportParams): Promise<void> {
  const {
    kind, userId, currency, selectedYear, selectedMonth,
    setLoading, setTransferProgress, scheduleClearProgress, showAlert,
  } = params;
  setLoading(true);
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  const isPdf = kind === 'pdf';
  const monthObj = ALL_MONTHS.find((m) => m.num === selectedMonth);
  const filename = isPdf
    ? `ExpenseTracker_Statement_${monthObj?.name || 'Report'}_${selectedYear}.pdf`
    : `ExpenseTracker_Workbook_${monthObj?.name || 'Report'}_${selectedYear}.xlsx`;

  try {
    const storageDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
    if (!storageDir) throw new Error('Device storage directory is unavailable.');
    setTransferProgress({
      active: true,
      type: 'export',
      filename,
      stage: isPdf ? 'Generating PDF statement...' : 'Generating Excel workbook...',
      percent: 25,
      detail: `Aggregating period: ${monthObj?.full || 'Report'} ${selectedYear}`,
    });

    const padMonth = String(selectedMonth).padStart(2, '0');
    const lastDay = new Date(selectedYear, selectedMonth, 0).getDate();
    const query = new URLSearchParams({
      from: `${selectedYear}-${padMonth}-01`,
      to: `${selectedYear}-${padMonth}-${String(lastDay).padStart(2, '0')}`,
      currency: currency || 'INR',
    });
    const uri = `${storageDir}${filename}`;
    const url = `${getEffectiveApiBaseUrl()}/reports/user/${userId}/export/range/${kind}?${query.toString()}`;

    const session = await getSession();
    const token = session?.token;
    const downloadResumable = FileSystem.createDownloadResumable(
      url,
      uri,
      { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      (downloadData) => {
        const total = downloadData.totalBytesExpectedToWrite;
        const written = downloadData.totalBytesWritten;
        const pct = total > 0 ? Math.round((written / total) * 100) : 75;
        setTransferProgress({
          active: true,
          type: 'export',
          filename,
          stage: isPdf ? 'Streaming PDF document...' : 'Streaming Excel document...',
          percent: Math.min(95, Math.max(30, pct)),
          detail:
            total > 0
              ? `${Math.round(written / 1024)} KB / ${Math.round(total / 1024)} KB (${pct}%)`
              : `${Math.round(written / 1024)} KB received`,
        });
      }
    );
    const result = await downloadResumable.downloadAsync();
    if (!result || result.status !== 200) {
      throw new Error(`Server returned HTTP ${result?.status || 500}`);
    }
    setTransferProgress({
      active: true,
      type: 'export',
      filename,
      stage: 'Saving to device...',
      percent: 98,
      detail: 'Ready to write to local storage',
    });
    await saveFileToDevice(
      result.uri,
      filename,
      isPdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      isPdf ? 'com.adobe.pdf' : 'com.microsoft.excel.xlsx',
      {
        onComplete: () =>
          showAlert('Download Complete', `${filename} saved successfully!`, undefined, 'success'),
      }
    );
    setTransferProgress({
      active: true,
      type: 'export',
      filename,
      stage: isPdf ? 'PDF exported successfully!' : 'Workbook exported successfully!',
      percent: 100,
      done: true,
    });
    scheduleClearProgress(3000);
  } catch (err: unknown) {
    setTransferProgress(null);
    const fallback = isPdf ? 'Could not export PDF statement.' : 'Could not export Excel workbook.';
    showAlert(isPdf ? 'PDF Export Failed' : 'Excel Export Failed', err instanceof Error ? err.message : fallback, undefined, 'error');
  } finally {
    setLoading(false);
  }
}

/** Writes the previewed HTML statement to cache and invokes native share/save. */
export async function shareMonthlyHtmlReport(params: {
  previewHtml: string | null;
  userName?: string | null;
  selectedYear: number;
  selectedMonth: number;
  closeModals: () => void;
  showAlert: BinaryExportParams['showAlert'];
}): Promise<void> {
  const { previewHtml, userName, selectedYear, selectedMonth, closeModals, showAlert } = params;
  if (!previewHtml) {
    showAlert('Notice', 'HTML report content is still compiling. Please retry in a moment.', undefined, 'info');
    return;
  }
  try {
    Haptics.selectionAsync().catch(() => {});
    const sanitizedName = (userName || 'User').trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'User';
    const fileName = `${sanitizedName}_Financial_Statement_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.html`;
    const fileUri = `${FileSystem.cacheDirectory}${fileName}`;
    await FileSystem.writeAsStringAsync(fileUri, previewHtml, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    closeModals();
    setTimeout(async () => {
      try {
        await saveFileToDevice(fileUri, fileName, 'text/html', 'public.html');
      } catch (shareErr: unknown) {
        console.warn('[MonthlyReportModal] Delayed share invocation error:', shareErr);
      }
    }, 300);
  } catch (e: unknown) {
    console.warn('[MonthlyReportModal] File sharing failed:', e);
    showAlert('Export Error', e instanceof Error ? e.message : 'Could not export HTML statement file.', undefined, 'error');
  }
}
