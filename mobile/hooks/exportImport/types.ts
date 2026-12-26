/**
 * @file types.ts
 * @description Shared types, constants, and dependency-injected action context for
 * mobile export/import and device vault transfers.
 */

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

export interface DateRangeSpec {
  from: string;
  to: string;
  label: string;
}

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

export interface AlertButtonOption {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface ExportImportActionContext {
  userId: number | string | null;
  token: string | null;
  currency?: string;
  range: DateRangeSpec;
  validateRange: () => boolean;
  setBusy: (key: string | null) => void;
  updateProgress: (info: TransferProgressInfo | null) => void;
  refreshServerJobs: () => Promise<void>;
  showAlert: (title: string, message?: string, buttons?: AlertButtonOption[]) => void;
  onDataImported: () => void;
  onClose: () => void;
}
