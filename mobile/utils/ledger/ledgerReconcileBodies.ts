/**
 * @file ledgerReconcileBodies.ts
 * @description Upload DTO builders and recurrence date-shifting helpers
 * extracted from {@link ./ledgerReconcile} for SRP.
 */
import { toLocalDateString } from '../date';
import {
  CategoryIds,
  ReconcileBudget,
  ReconcileExpense,
  ReconcileGoal,
  ReconcileIncome,
  ReconcileLoan,
  ReconcileSubscription,
  isoDate,
  norm,
} from './ledgerReconcileTypes';

/** Drops null/undefined/NaN so optional DTO fields are simply omitted. */
export function clean<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) continue;
    out[k] = v;
  }
  return out as Partial<T>;
}

const toUtc = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

const fromUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Same clamping as Java's LocalDate.plusMonths: Jan 31 + 1 month = Feb 28/29. */
function shiftMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return fromUtc(Date.UTC(ny, nm, Math.min(d, lastDay)));
}

/** Moves a date by `direction` (+1/-1) recurrence periods, matching the server's own nextOccurrence rules. */
export function shiftPeriod(iso: string, frequency: unknown, intervalDays: unknown, direction: 1 | -1): string {
  const f = String(frequency ?? 'MONTHLY').trim().toUpperCase();
  const day = 24 * 3600 * 1000;
  if (f === 'DAILY') return fromUtc(toUtc(iso) + direction * day);
  if (f === 'WEEKLY') return fromUtc(toUtc(iso) + direction * 7 * day);
  if (f === 'YEARLY') return shiftMonths(iso, direction * 12);
  if (f === 'CUSTOM') return fromUtc(toUtc(iso) + direction * Math.max(1, Number(intervalDays) || 1) * day);
  return shiftMonths(iso, direction);
}

/**
 * The server stores a recurring item's next due date as (start date + one period), and the list endpoint only
 * returns that next due date. To get the same next due date back, the start date to send is one period earlier.
 */
export function recurringStartDate(nextDue: string, frequency: unknown, intervalDays: unknown): string {
  const base = shiftPeriod(nextDue, frequency, intervalDays, -1);
  for (const delta of [0, 1, -1, 2, -2, 3, -3]) {
    const candidate = fromUtc(toUtc(base) + delta * 24 * 3600 * 1000);
    if (shiftPeriod(candidate, frequency, intervalDays, 1) === nextDue) return candidate;
  }
  return base;
}

export const bodies = {
  expense: (e: ReconcileExpense, cats: CategoryIds) => {
    const categoryId = cats.get(norm(e?.categoryName));
    return categoryId == null
      ? null
      : { amount: Number(e.amount), description: e.description ?? '', expenseDate: isoDate(e.expenseDate), categoryId };
  },
  income: (i: ReconcileIncome) =>
    clean({
      amount: Number(i.amount),
      source: String(i.source ?? '').trim() || 'Other',
      description: i.description ?? '',
      incomeDate: isoDate(i.incomeDate),
      isRecurring: !!i.isRecurring,
      frequency: i.frequency,
      intervalDays: i.intervalDays,
      kind: i.kind,
      countsTowardMonth: i.countsTowardMonth,
    }),
  goal: (g: ReconcileGoal) =>
    clean({
      name: g.name,
      targetAmount: Number(g.targetAmount),
      currentAmount: Number(g.currentAmount ?? 0),
      targetDate: g.targetDate ? isoDate(g.targetDate) : undefined,
      status: g.status,
      isRecurring: g.isRecurring,
      recurringAmount: g.recurringAmount,
      frequency: g.frequency,
      intervalDays: g.intervalDays,
      nextDueDate: g.nextDueDate ? isoDate(g.nextDueDate) : undefined,
    }),
  // expenseId is deliberately left out: expense ids change when a database is restored.
  loan: (l: ReconcileLoan) =>
    clean({
      counterparty: l.counterparty,
      type: l.type,
      amount: Number(l.amount),
      adjustmentDate: isoDate(l.adjustmentDate),
      dueDate: l.dueDate ? isoDate(l.dueDate) : undefined,
      notes: l.notes,
      isSettled: !!l.isSettled,
      reminderEnabled: l.reminderEnabled,
      reminderDate: l.reminderDate ? isoDate(l.reminderDate) : undefined,
      reminderTime: l.reminderTime,
    }),
  budget: (b: ReconcileBudget, cats: CategoryIds) => {
    const categoryId = cats.get(norm(b?.categoryName));
    return categoryId == null
      ? null
      : clean({
          categoryId,
          limitAmount: Number(b.limit ?? b.limitAmount),
          period: b.period,
          intervalDays: b.intervalDays,
          startDate: b.startDate ? isoDate(b.startDate) : undefined,
        });
  },
  subscription: (s: ReconcileSubscription, cats: CategoryIds) => {
    const categoryId = cats.get(norm(s?.categoryName));
    return categoryId == null
      ? null
      : clean({
          amount: Number(s.amount),
          description: s.description ?? '',
          expenseDate: isoDate(s.nextDueDate)
            ? recurringStartDate(isoDate(s.nextDueDate), s.frequency, s.intervalDays)
            : isoDate(s.expenseDate) || toLocalDateString(),
          categoryId,
          frequency: String(s.frequency ?? 'MONTHLY').toUpperCase(),
          intervalDays: s.intervalDays,
        });
  },
};
