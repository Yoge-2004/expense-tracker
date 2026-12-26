/**
 * @file useMonthlyReportController.ts
 * @description Stateful controller hook for MonthlyReportModal: computes account inception
 * bounds, validates selectable periods, fetches structured JSON/HTML statements, dispatches
 * emailed statements, and streams PDF/Excel/HTML exports to device storage.
 */

import { useEffect, useRef, useState } from 'react';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../context/AuthContext';
import { useAlert } from '../context/AlertContext';
import { Colors } from '../constants/theme';
import { apiRequest, ApiError, getEffectiveApiBaseUrl, getSession } from '../services/api';
import { getCurrencySymbol } from '../services/currency';
import { parseLocalDate } from '../utils/date';
import { saveFileToDevice } from '../utils/fileDownloader';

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

export function useMonthlyReportController(visible: boolean, onClose: () => void) {
  const { userId, userName, theme, currency, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const c = themeColors || Colors[theme || 'dark'];
  const currSym = getCurrencySymbol(currency);

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1; // 1-indexed

  const [startYear, setStartYear] = useState<number>(currentYear);
  const [startMonth, setStartMonth] = useState<number>(currentMonth);
  const [availableYears, setAvailableYears] = useState<number[]>([currentYear]);

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [loading, setLoading] = useState(false);
  const [transferProgress, setTransferProgress] = useState<MonthlyTransferProgress | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [reportData, setReportData] = useState<MonthlyReportData | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);

  useEffect(() => {
    return () => {
      if (progressTimerRef.current) {
        clearTimeout(progressTimerRef.current);
        progressTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    async function determineInception() {
      if (!userId || !visible) return;
      try {
        const expenses = await apiRequest(`/expenses/user/${userId}`);
        if (Array.isArray(expenses) && expenses.length > 0) {
          const dates = expenses
            .map((e) => e.expenseDate)
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b));
          if (dates.length > 0) {
            const earliest = parseLocalDate(dates[0]) ?? new Date(dates[0]);
            const eYear = earliest.getFullYear();
            const eMonth = earliest.getMonth() + 1;
            if (!Number.isNaN(eYear) && eYear >= 2020 && eYear <= currentYear) {
              setStartYear(eYear);
              setStartMonth(eMonth);
              const yearsList: number[] = [];
              for (let y = eYear; y <= currentYear; y++) {
                yearsList.push(y);
              }
              setAvailableYears(yearsList.reverse());
              setSelectedYear(currentYear);
              setSelectedMonth(currentMonth);
              return;
            }
          }
        }
      } catch (e) {
        console.warn('[MonthlyReportModal] Could not compute inception date:', e);
      }
      setStartYear(currentYear);
      setStartMonth(1);
      setAvailableYears([currentYear]);
      setSelectedYear(currentYear);
      setSelectedMonth(currentMonth);
    }

    if (visible) {
      void determineInception();
    }
  }, [visible, userId, currentMonth, currentYear]);

  const isMonthValid = (monthNum: number): boolean => {
    if (selectedYear === currentYear && monthNum > currentMonth) return false;
    if (selectedYear === startYear && monthNum < startMonth) return false;
    return true;
  };

  const selectYear = (y: number) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedYear(y);
    if (y === currentYear && selectedMonth > currentMonth) {
      setSelectedMonth(currentMonth);
    } else if (y === startYear && selectedMonth < startMonth) {
      setSelectedMonth(startMonth);
    }
  };

  const selectMonth = (m: number) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedMonth(m);
  };

  const handleFetchReport = async () => {
    if (!userId) return;
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      const session = await getSession();
      const token = session?.token;

      const jsonRes = await apiRequest<MonthlyReportData>(
        `/reports/monthly/user/${userId}?year=${selectedYear}&month=${selectedMonth}`
      );
      setReportData(jsonRes);

      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const htmlRes = await fetch(
        `${getEffectiveApiBaseUrl()}/reports/monthly/user/${userId}/html?year=${selectedYear}&month=${selectedMonth}`,
        { headers }
      );
      if (htmlRes.ok) {
        setPreviewHtml(await htmlRes.text());
      }

      setShowPreviewModal(true);
    } catch (err: unknown) {
      console.warn('[MonthlyReportModal] Failed to generate monthly report:', err);
      const msg = err instanceof ApiError ? err.message : 'Could not generate report for the selected month.';
      showAlert('Report Unavailable', msg, undefined, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSendEmail = async () => {
    if (!userId) return;
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      let isEmailConfigured = false;
      try {
        const configRes = await apiRequest<{ emailVerificationEnabled?: boolean }>('/auth/config');
        if (configRes && typeof configRes.emailVerificationEnabled === 'boolean') {
          isEmailConfigured = configRes.emailVerificationEnabled;
        }
      } catch {
        isEmailConfigured = false;
      }

      if (!isEmailConfigured) {
        showAlert(
          'Email Not Configured',
          'The backend mail server is not configured. Opening your Financial Statement in HTML view directly.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Open HTML Statement',
              style: 'default',
              onPress: () => handleFetchReport(),
            },
          ],
          'warning'
        );
        return;
      }

      await apiRequest(
        `/reports/monthly/user/${userId}/send-email?year=${selectedYear}&month=${selectedMonth}`,
        { method: 'POST' }
      );
      const monthObj = ALL_MONTHS.find((m) => m.num === selectedMonth);
      showAlert(
        'Statement Dispatched',
        `The ${monthObj?.full} ${selectedYear} financial statement was emailed successfully.`,
        undefined,
        'success'
      );
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof ApiError ? err.message : 'Could not dispatch monthly report email.';
      showAlert('Dispatch Failed', msg, undefined, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleExportBinary = async (kind: 'pdf' | 'excel') => {
    if (!userId) return;
    setLoading(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const isPdf = kind === 'pdf';
    const monthObj = ALL_MONTHS.find((m) => m.num === selectedMonth);
    const filename = isPdf
      ? `ExpenseTracker_Statement_${monthObj?.name || 'Report'}_${selectedYear}.pdf`
      : `ExpenseTracker_Workbook_${monthObj?.name || 'Report'}_${selectedYear}.xlsx`;

    try {
      const storageDir = FileSystem.cacheDirectory || FileSystem.documentDirectory;
      if (!storageDir) {
        throw new Error('Device storage directory is unavailable.');
      }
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
      const params = new URLSearchParams({
        from: `${selectedYear}-${padMonth}-01`,
        to: `${selectedYear}-${padMonth}-${String(lastDay).padStart(2, '0')}`,
        currency: currency || 'INR',
      });
      const uri = `${storageDir}${filename}`;
      const url = `${getEffectiveApiBaseUrl()}/reports/user/${userId}/export/range/${kind}?${params.toString()}`;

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
        isPdf
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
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
      if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
      progressTimerRef.current = setTimeout(() => setTransferProgress(null), 3000);
    } catch (err: unknown) {
      setTransferProgress(null);
      const fallback = isPdf ? 'Could not export PDF statement.' : 'Could not export Excel workbook.';
      const msg = err instanceof Error ? err.message : fallback;
      showAlert(isPdf ? 'PDF Export Failed' : 'Excel Export Failed', msg, undefined, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleShareHtml = async () => {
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

      setShowPreviewModal(false);
      onClose();

      setTimeout(async () => {
        try {
          await saveFileToDevice(fileUri, fileName, 'text/html', 'public.html');
        } catch (shareErr: unknown) {
          console.warn('[MonthlyReportModal] Delayed share invocation error:', shareErr);
        }
      }, 300);
    } catch (e: unknown) {
      console.warn('[MonthlyReportModal] File sharing failed:', e);
      const msg = e instanceof Error ? e.message : 'Could not export HTML statement file.';
      showAlert('Export Error', msg, undefined, 'error');
    }
  };

  const selectedMonthObj = ALL_MONTHS.find((m) => m.num === selectedMonth);

  return {
    c,
    currSym,
    startYear,
    startMonth,
    availableYears,
    selectedYear,
    selectedMonth,
    selectedMonthObj,
    loading,
    transferProgress,
    reportData,
    showPreviewModal,
    setShowPreviewModal,
    isMonthValid,
    selectYear,
    selectMonth,
    handleFetchReport,
    handleSendEmail,
    handleExportPdf: () => handleExportBinary('pdf'),
    handleExportExcel: () => handleExportBinary('excel'),
    handleShareHtml,
  };
}
