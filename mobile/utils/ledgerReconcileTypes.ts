/**
 * @file ledgerReconcileTypes.ts
 * @description Domain interfaces, richness/drop checks, and primitive field normalizers
 * shared by {@link ./ledgerReconcile} and {@link ./ledgerReconcileBodies} (SRP).
 */

export interface ReconcileExpense {
  id?: number | string;
  expenseDate?: string | number[] | null;
  amount?: number | string | null;
  description?: string | null;
  categoryId?: number | string | null;
  categoryName?: string | null;
}

export interface ReconcileIncome {
  id?: number | string;
  incomeDate?: string | number[] | null;
  amount?: number | string | null;
  source?: string | null;
  description?: string | null;
  kind?: string | null;
  isRecurring?: boolean | null;
  frequency?: string | null;
  intervalDays?: number | string | null;
  countsTowardMonth?: string | null;
  reimbursedCategoryId?: number | string | null;
}

export interface ReconcileGoal {
  id?: number | string;
  name?: string | null;
  targetAmount?: number | string | null;
  currentAmount?: number | string | null;
  targetDate?: string | number[] | null;
  status?: string | null;
  isRecurring?: boolean | null;
  recurringAmount?: number | string | null;
  frequency?: string | null;
  intervalDays?: number | string | null;
  nextDueDate?: string | number[] | null;
}

export interface ReconcileLoan {
  id?: number | string;
  counterparty?: string | null;
  type?: string | null;
  amount?: number | string | null;
  adjustmentDate?: string | number[] | null;
  dueDate?: string | number[] | null;
  notes?: string | null;
  isSettled?: boolean | null;
  reminderEnabled?: boolean | null;
  reminderDate?: string | number[] | null;
  reminderTime?: string | null;
}

export interface ReconcileBudget {
  id?: number | string;
  categoryId?: number | string | null;
  categoryName?: string | null;
  period?: string | null;
  limit?: number | string | null;
  limitAmount?: number | string | null;
  intervalDays?: number | string | null;
  startDate?: string | number[] | null;
}

export interface ReconcileSubscription {
  id?: number | string;
  description?: string | null;
  amount?: number | string | null;
  frequency?: string | null;
  intervalDays?: number | string | null;
  nextDueDate?: string | number[] | null;
  expenseDate?: string | number[] | null;
  categoryId?: number | string | null;
  categoryName?: string | null;
}

export interface ReconcileCategory {
  id?: number | string;
  name?: string | null;
}

export interface LedgerData {
  expenses?: ReconcileExpense[];
  incomes?: ReconcileIncome[];
  budgets?: ReconcileBudget[];
  categories?: ReconcileCategory[];
  subscriptions?: ReconcileSubscription[];
  savingsGoals?: ReconcileGoal[];
  loans?: ReconcileLoan[];
  [key: string]: unknown;
}

export interface RestorePlan {
  categories: string[];
  expenses: ReconcileExpense[];
  incomes: ReconcileIncome[];
  goals: ReconcileGoal[];
  loans: ReconcileLoan[];
  budgets: ReconcileBudget[];
  subscriptions: ReconcileSubscription[];
  conflicts: {
    expenses: ReconcileExpense[];
    incomes: ReconcileIncome[];
    loans: ReconcileLoan[];
    subscriptions: ReconcileSubscription[];
  };
}

export type CategoryIds = Map<string, number>;

export type EntityRecord =
  | ReconcileExpense
  | ReconcileIncome
  | ReconcileGoal
  | ReconcileLoan
  | ReconcileBudget
  | ReconcileSubscription
  | ReconcileCategory;

/** Lists that make up "the user's data" when deciding whether one copy is bigger than another. */
const COUNTED_LISTS = ['expenses', 'incomes', 'savingsGoals', 'loans', 'subscriptions', 'budgets'] as const;

/** A drop of more than this share between two copies is treated as a probable loss, not a normal edit. */
export const SUSPICIOUS_DROP_RATIO = 0.7;
/** Below this many records a drop is just normal editing. */
export const SUSPICIOUS_DROP_MIN_RECORDS = 5;

export const asList = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function norm(value: unknown): string {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Formats a numeric monetary value to 2 fixed decimal places for signature comparison. */
export function money(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(2) : '0.00';
}

/** Accepts "2026-05-12", "2026-05-12T10:00:00" or Jackson's [2026,5,12] array form. */
export function isoDate(value: unknown): string {
  if (Array.isArray(value) && value.length >= 3) {
    return `${value[0]}-${String(value[1]).padStart(2, '0')}-${String(value[2]).padStart(2, '0')}`;
  }
  return typeof value === 'string' ? value.slice(0, 10) : '';
}

/** Computes total counted record richness across all ledger collections. */
export function ledgerRichness(data: LedgerData | null | undefined): number {
  if (!data) return 0;
  return COUNTED_LISTS.reduce((sum, key) => sum + asList(data[key]).length, 0);
}

/** True when `incoming` is so much smaller than `previous` that the earlier copy should be kept aside. */
export function isSuspiciousDrop(previous: LedgerData | null | undefined, incoming: LedgerData | null | undefined): boolean {
  const before = ledgerRichness(previous);
  const after = ledgerRichness(incoming);
  return before >= SUSPICIOUS_DROP_MIN_RECORDS && after < before * SUSPICIOUS_DROP_RATIO;
}
