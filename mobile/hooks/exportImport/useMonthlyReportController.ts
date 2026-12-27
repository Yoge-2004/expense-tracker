/**
 * @file useMonthlyReportController.ts
 * @description Stateful controller hook for MonthlyReportModal: computes account inception
 * bounds, validates selectable periods, fetches structured JSON/HTML statements, and dispatches
 * emailed statements. Binary/HTML exports live in `./monthlyReportExport`.
 */

import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../context/auth/AuthContext';
import { useAlert } from '../../context/alert/AlertContext';
import { Colors } from '../../constants/theme';
import { apiRequest, ApiError, getEffectiveApiBaseUrl, getSession } from '../../services/api';
import { getCurrencySymbol } from '../../services/currency';
import { parseLocalDate } from '../../utils/date';
import {
  ALL_MONTHS,
  MonthlyReportData,
  MonthlyTransferProgress,
  exportMonthlyBinaryReport,
  shareMonthlyHtmlReport,
} from './monthlyReportExport';

export { ALL_MONTHS } from './monthlyReportExport';
export type {
  MonthlyTransferProgress,
  CategoryBreakdownItem,
  TopExpenseItem,
  MonthlyReportData,
} from './monthlyReportExport';

export function useMonthlyReportController(visible: boolean, onClose: () => void) {
  const { userId, userName, theme, currency, themeColors } = useAuth();
  const { showAlert } = useAlert();
  const c = themeColors || Colors[theme || 'dark'];
  const currSym = getCurrencySymbol(currency);

  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1;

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
              for (let y = eYear; y <= currentYear; y++) yearsList.push(y);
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

    if (visible) void determineInception();
  }, [visible, userId, currentMonth, currentYear]);

  const isMonthValid = (monthNum: number): boolean => {
    if (selectedYear === currentYear && monthNum > currentMonth) return false;
    if (selectedYear === startYear && monthNum < startMonth) return false;
    return true;
  };

  const selectYear = (y: number) => {
    Haptics.selectionAsync().catch(() => {});
    setSelectedYear(y);
    if (y === currentYear && selectedMonth > currentMonth) setSelectedMonth(currentMonth);
    else if (y === startYear && selectedMonth < startMonth) setSelectedMonth(startMonth);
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
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const htmlRes = await fetch(
        `${getEffectiveApiBaseUrl()}/reports/monthly/user/${userId}/html?year=${selectedYear}&month=${selectedMonth}`,
        { headers }
      );
      if (htmlRes.ok) setPreviewHtml(await htmlRes.text());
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
        isEmailConfigured = Boolean(configRes?.emailVerificationEnabled);
      } catch {
        isEmailConfigured = false;
      }

      if (!isEmailConfigured) {
        showAlert(
          'Email Not Configured',
          'The backend mail server is not configured. Opening your Financial Statement in HTML view directly.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open HTML Statement', style: 'default', onPress: () => handleFetchReport() },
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

  const scheduleClearProgress = (delayMs: number) => {
    if (progressTimerRef.current) clearTimeout(progressTimerRef.current);
    progressTimerRef.current = setTimeout(() => setTransferProgress(null), delayMs);
  };

  const handleExportBinary = (kind: 'pdf' | 'excel') => {
    if (!userId) return Promise.resolve();
    return exportMonthlyBinaryReport({
      kind, userId, currency: currency || 'INR', selectedYear, selectedMonth,
      setLoading, setTransferProgress, scheduleClearProgress, showAlert,
    });
  };

  const handleShareHtml = () =>
    shareMonthlyHtmlReport({
      previewHtml,
      userName,
      selectedYear,
      selectedMonth,
      closeModals: () => {
        setShowPreviewModal(false);
        onClose();
      },
      showAlert,
    });

  const selectedMonthObj = ALL_MONTHS.find((m) => m.num === selectedMonth);

  return {
    c, currSym, startYear, startMonth, availableYears,
    selectedYear, selectedMonth, selectedMonthObj,
    loading, transferProgress, reportData, showPreviewModal, setShowPreviewModal,
    isMonthValid, selectYear, selectMonth, handleFetchReport, handleSendEmail,
    handleExportPdf: () => handleExportBinary('pdf'),
    handleExportExcel: () => handleExportBinary('excel'),
    handleShareHtml,
  };
}
