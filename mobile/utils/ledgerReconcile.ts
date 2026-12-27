/**
 * Pure helpers for comparing a ledger kept on this device with the one the server returns,
 * and for working out which device records the server is missing.
 */
import {
  EntityRecord,
  LedgerData,
  ReconcileBudget,
  ReconcileCategory,
  ReconcileExpense,
  ReconcileGoal,
  ReconcileIncome,
  ReconcileLoan,
  ReconcileSubscription,
  RestorePlan,
  SUSPICIOUS_DROP_MIN_RECORDS,
  SUSPICIOUS_DROP_RATIO,
  asList as list,
  isSuspiciousDrop,
  isoDate,
  ledgerRichness,
  money,
  norm,
} from './ledgerReconcileTypes';

export type {
  LedgerData, ReconcileBudget, ReconcileCategory, ReconcileExpense,
  ReconcileGoal, ReconcileIncome, ReconcileLoan, ReconcileSubscription, RestorePlan,
};
export {
  SUSPICIOUS_DROP_MIN_RECORDS, SUSPICIOUS_DROP_RATIO,
  isSuspiciousDrop, isoDate, ledgerRichness, money, norm,
};
export { bodies, clean, recurringStartDate, shiftPeriod } from './ledgerReconcileBodies';

const categoryKey = (r: { categoryName?: string | null; categoryId?: number | string | null } | null | undefined): string =>
  norm(r?.categoryName) || (r?.categoryId != null ? `#${r.categoryId}` : '');

export const signatures = {
  expense: (e: ReconcileExpense) => [isoDate(e?.expenseDate), money(e?.amount), norm(e?.description), categoryKey(e)].join('|'),
  income: (i: ReconcileIncome) =>
    [
      isoDate(i?.incomeDate), money(i?.amount), norm(i?.source) || 'other', norm(i?.description),
      norm(i?.kind), i?.isRecurring ? '1' : '0', norm(i?.frequency),
    ].join('|'),
  goal: (g: ReconcileGoal) => norm(g?.name),
  loan: (l: ReconcileLoan) => [norm(l?.counterparty), norm(l?.type), money(l?.amount), isoDate(l?.adjustmentDate)].join('|'),
  budget: (b: ReconcileBudget) => [categoryKey(b), norm(b?.period)].join('|'),
  subscription: (s: ReconcileSubscription) =>
    [norm(s?.description), money(s?.amount), norm(s?.frequency), String(s?.intervalDays ?? ''), categoryKey(s)].join('|'),
};

/** Device records the server does not have, counting duplicates (3 on device vs 1 on server -> 2 missing). */
export function multisetMissing<T>(device: T[], server: T[], sig: (t: T) => string): T[] {
  const available = new Map<string, number>();
  for (const item of server) {
    const key = sig(item);
    available.set(key, (available.get(key) ?? 0) + 1);
  }
  const missing: T[] = [];
  for (const item of device) {
    const key = sig(item);
    const left = available.get(key) ?? 0;
    if (left > 0) available.set(key, left - 1);
    else missing.push(item);
  }
  return missing;
}

/** Looser keys, tried in order, that identify "the same record, edited" for each entity. */
export const looseSignatures = {
  expense: [
    (e: ReconcileExpense) => [isoDate(e?.expenseDate), norm(e?.description), categoryKey(e)].join('|'),
    (e: ReconcileExpense) => [isoDate(e?.expenseDate), money(e?.amount), categoryKey(e)].join('|'),
  ],
  income: [
    (i: ReconcileIncome) => [isoDate(i?.incomeDate), norm(i?.source) || 'other', norm(i?.description), norm(i?.kind)].join('|'),
    (i: ReconcileIncome) => [isoDate(i?.incomeDate), money(i?.amount), norm(i?.source) || 'other'].join('|'),
  ],
  loan: [(l: ReconcileLoan) => [norm(l?.counterparty), norm(l?.type), isoDate(l?.adjustmentDate)].join('|')],
  subscription: [(s: ReconcileSubscription) => [norm(s?.description), norm(s?.frequency), categoryKey(s)].join('|')],
};

/** Exact multiset diff that also returns the server records no device record matched. */
export function multisetDiff<T>(device: T[], server: T[], sig: (t: T) => string): { missing: T[]; unmatchedServer: T[] } {
  const buckets = new Map<string, T[]>();
  for (const item of server) {
    const key = sig(item);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(item);
    else buckets.set(key, [item]);
  }
  const missing: T[] = [];
  for (const item of device) {
    const bucket = buckets.get(sig(item));
    if (bucket && bucket.length > 0) bucket.pop();
    else missing.push(item);
  }
  return { missing, unmatchedServer: [...buckets.values()].flat() };
}

/** Splits `missing` into records that are really absent and records that look like edited server records. */
function separateConflicts<T>(
  missing: T[],
  unmatchedServer: T[],
  passes: Array<(t: T) => string>
): { missing: T[]; conflicts: T[] } {
  let remaining = missing;
  let leftover = unmatchedServer;
  const conflicts: T[] = [];
  for (const key of passes) {
    const pool = new Map<string, number>();
    for (const item of leftover) pool.set(key(item), (pool.get(key(item)) ?? 0) + 1);
    const stillMissing: T[] = [];
    const used = new Map<string, number>();
    for (const item of remaining) {
      const k = key(item);
      if ((pool.get(k) ?? 0) - (used.get(k) ?? 0) > 0) {
        used.set(k, (used.get(k) ?? 0) + 1);
        conflicts.push(item);
      } else {
        stillMissing.push(item);
      }
    }
    const consumed = new Map(used);
    leftover = leftover.filter((item) => {
      const k = key(item);
      const c = consumed.get(k) ?? 0;
      if (c > 0) { consumed.set(k, c - 1); return false; }
      return true;
    });
    remaining = stillMissing;
  }
  return { missing: remaining, conflicts };
}

function diffWithConflicts<T>(device: T[], server: T[], sig: (t: T) => string, passes: Array<(t: T) => string>) {
  const { missing, unmatchedServer } = multisetDiff(device, server, sig);
  return separateConflicts(missing, unmatchedServer, passes);
}

/** Computes a non-destructive restore plan from device vs server ledger copies. */
export function buildRestorePlan(device: LedgerData, server: LedgerData): RestorePlan {
  const serverCategoryNames = new Set(list<ReconcileCategory>(server.categories).map((c) => norm(c?.name)));
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const c of list<ReconcileCategory>(device.categories)) {
    const key = norm(c?.name);
    if (key && !serverCategoryNames.has(key) && !seen.has(key)) {
      seen.add(key);
      categories.push(String(c.name).trim());
    }
  }
  const expenses = diffWithConflicts(list<ReconcileExpense>(device.expenses), list<ReconcileExpense>(server.expenses), signatures.expense, looseSignatures.expense);
  const incomes = diffWithConflicts(list<ReconcileIncome>(device.incomes), list<ReconcileIncome>(server.incomes), signatures.income, looseSignatures.income);
  const loans = diffWithConflicts(list<ReconcileLoan>(device.loans), list<ReconcileLoan>(server.loans), signatures.loan, looseSignatures.loan);
  const subscriptions = diffWithConflicts(
    list<ReconcileSubscription>(device.subscriptions), list<ReconcileSubscription>(server.subscriptions), signatures.subscription, looseSignatures.subscription
  );
  return {
    categories,
    expenses: expenses.missing,
    incomes: incomes.missing,
    goals: multisetMissing(list<ReconcileGoal>(device.savingsGoals), list<ReconcileGoal>(server.savingsGoals), signatures.goal),
    loans: loans.missing,
    budgets: multisetMissing(list<ReconcileBudget>(device.budgets), list<ReconcileBudget>(server.budgets), signatures.budget),
    subscriptions: subscriptions.missing,
    conflicts: { expenses: expenses.conflicts, incomes: incomes.conflicts, loans: loans.conflicts, subscriptions: subscriptions.conflicts },
  };
}

/** Treats look-alike records as missing too: for when the owner chooses to upload them anyway. */
export function withConflictsIncluded(plan: RestorePlan): RestorePlan {
  const c = plan.conflicts;
  return {
    ...plan,
    expenses: [...plan.expenses, ...c.expenses],
    incomes: [...plan.incomes, ...c.incomes],
    loans: [...plan.loans, ...c.loans],
    subscriptions: [...plan.subscriptions, ...c.subscriptions],
    conflicts: { expenses: [], incomes: [], loans: [], subscriptions: [] },
  };
}

export function conflictTotal(plan: RestorePlan): number {
  const c = plan.conflicts;
  return c.expenses.length + c.incomes.length + c.loans.length + c.subscriptions.length;
}

/** Adds to `base` every record of `extra` it does not already contain (used when importing a device-copy file). */
export function mergeLedgers(base: LedgerData, extra: LedgerData): LedgerData {
  const merged: LedgerData = { ...base };
  const sigs: Record<string, (t: EntityRecord) => string> = {
    expenses: signatures.expense as (t: EntityRecord) => string,
    incomes: signatures.income as (t: EntityRecord) => string,
    savingsGoals: signatures.goal as (t: EntityRecord) => string,
    loans: signatures.loan as (t: EntityRecord) => string,
    budgets: signatures.budget as (t: EntityRecord) => string,
    subscriptions: signatures.subscription as (t: EntityRecord) => string,
    categories: (c: EntityRecord) => norm((c as ReconcileCategory)?.name),
  };
  for (const [key, sig] of Object.entries(sigs)) {
    const prop = key as keyof LedgerData;
    const have = list<EntityRecord>(base[prop]);
    (merged as Record<string, unknown>)[key] = [...have, ...multisetMissing(list<EntityRecord>(extra[prop]), have, sig)];
  }
  return merged;
}

const labelOf = (kind: string, r: Record<string, unknown>): string => {
  const text = r?.description || r?.source || r?.name || r?.counterparty || r?.categoryName || kind;
  const date = isoDate(r?.expenseDate) || isoDate(r?.incomeDate) || isoDate(r?.adjustmentDate) || isoDate(r?.nextDueDate);
  const amount = r?.amount ?? r?.targetAmount ?? r?.limit;
  return [date, String(text).slice(0, 28), amount != null ? money(amount) : ''].filter(Boolean).join(' · ');
};

/** A few example lines per kind so a person can see what is about to be uploaded. */
export function planSamples(plan: RestorePlan, perKind = 2): string[] {
  const lines: string[] = [];
  const add = (kind: string, items: Array<Record<string, unknown>>) =>
    items.slice(0, perKind).forEach((r) => lines.push(`${kind}: ${labelOf(kind, r)}`));
  add('Expense', plan.expenses as Array<Record<string, unknown>>);
  add('Income', plan.incomes as Array<Record<string, unknown>>);
  add('Goal', plan.goals as Array<Record<string, unknown>>);
  add('Loan', plan.loans as Array<Record<string, unknown>>);
  add('Budget', plan.budgets as Array<Record<string, unknown>>);
  add('Recurring', plan.subscriptions as Array<Record<string, unknown>>);
  return lines;
}

export function planTotal(plan: RestorePlan): number {
  return (
    plan.categories.length + plan.expenses.length + plan.incomes.length + plan.goals.length +
    plan.loans.length + plan.budgets.length + plan.subscriptions.length
  );
}
