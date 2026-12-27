/**
 * @file ledgerVaultRestore.ts
 * @description Server ledger fetching, restore plan computation, and idempotent replay for ledgerVault.
 */
import { apiRequest, ApiError, invalidateApiCache } from './api';
import { getLoans } from './loans';
import {
  LedgerData, RestorePlan, bodies, buildRestorePlan, conflictTotal, ledgerRichness, norm,
  planTotal, withConflictsIncluded,
} from '../utils/ledger/ledgerReconcile';

export type DeviceLedgerReader = (
  userId: string | number
) => Promise<{ data: LedgerData; source: 'vault' | 'cache' } | null>;

export interface PlanResult {
  plan: RestorePlan;
  device: LedgerData;
  total: number;
  /** Device records left alone because the server holds an edited version of them. */
  conflicts: number;
  deviceRecords: number;
  source: 'vault' | 'cache';
}

export interface RestoreFailure {
  kind: string;
  label: string;
  error: string;
}

export interface RestoreResult {
  attempted: number;
  created: number;
  failures: RestoreFailure[];
  /** Records the device has that the server still lacks after a fresh re-read. 0 together with no failures = in sync. */
  remainingAfterVerify: number;
  /** Records left alone because the server's (edited) version was kept. */
  conflicts: number;
  verified: boolean;
}

let restoreInFlight: Promise<RestoreResult> | null = null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function postWithBackoff(endpoint: string, body: unknown): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await apiRequest(endpoint, { method: 'POST', body: JSON.stringify(body) });
      return;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if ((status === 429 || status === 503) && attempt < 4) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      throw e;
    }
  }
}

/** Reads the whole server ledger. Throws if ANY list fails, because "failed" must never look like "empty". */
export async function fetchServerLedger(userId: string | number): Promise<LedgerData> {
  invalidateApiCache();
  const [expenses, budgets, globalCats, userCats, subscriptions, incomes, savingsGoals, loans] = await Promise.all([
    apiRequest<LedgerData['expenses']>(`/expenses/user/${userId}`),
    apiRequest<LedgerData['budgets']>(`/expenses/budget/status/user/${userId}`),
    apiRequest<LedgerData['categories']>(`/categories/global`),
    apiRequest<LedgerData['categories']>(`/categories/user/${userId}`),
    apiRequest<LedgerData['subscriptions']>(`/expenses/recurring/user/${userId}`),
    apiRequest<LedgerData['incomes']>(`/incomes/user/${userId}`),
    apiRequest<LedgerData['savingsGoals']>(`/savings/goals/user/${userId}`),
    getLoans(userId),
  ]);
  const lists = { expenses, budgets, globalCats, userCats, subscriptions, incomes, savingsGoals, loans };
  for (const [name, value] of Object.entries(lists)) {
    if (!Array.isArray(value)) throw new Error(`The server did not return a valid ${name} list; nothing was changed.`);
  }
  return {
    expenses, budgets, subscriptions, incomes, savingsGoals, loans,
    categories: [...(globalCats ?? []), ...(userCats ?? [])],
  };
}

export async function computeRestorePlanWith(
  getDeviceLedger: DeviceLedgerReader,
  userId: string | number
): Promise<PlanResult | null> {
  const device = await getDeviceLedger(userId);
  if (!device) return null;
  const server = await fetchServerLedger(userId);
  const plan = buildRestorePlan(device.data, server);
  return {
    plan,
    device: device.data,
    total: planTotal(plan),
    conflicts: conflictTotal(plan),
    deviceRecords: ledgerRichness(device.data),
    source: device.source,
  };
}

export function applyRestoreWith(
  getDeviceLedger: DeviceLedgerReader,
  userId: string | number,
  onProgress?: (done: number, total: number, stage: string) => void,
  options: { includeConflicts?: boolean } = {}
): Promise<RestoreResult> {
  if (restoreInFlight) return restoreInFlight;
  restoreInFlight = (async () => {
    try {
      const first = await computeRestorePlanWith(getDeviceLedger, userId);
      if (first && options.includeConflicts) {
        first.plan = withConflictsIncluded(first.plan);
        first.total = planTotal(first.plan);
        first.conflicts = 0;
      }
      if (!first || first.total === 0) {
        return { attempted: 0, created: 0, failures: [], remainingAfterVerify: 0, conflicts: first?.conflicts ?? 0, verified: !!first };
      }
      const { plan: initial, total, device } = first;
      let plan = initial;
      const failures: RestoreFailure[] = [];
      let done = 0;
      let created = 0;
      const step = async (kind: string, label: string, run: () => Promise<void>) => {
        try {
          await run();
          created++;
        } catch (e: unknown) {
          const errMsg = e instanceof Error ? e.message : String(e);
          failures.push({ kind, label, error: errMsg.slice(0, 160) });
        }
        done++;
        onProgress?.(done, total, kind);
      };

      for (const name of plan.categories) {
        await step('category', name, () => postWithBackoff(`/categories/user/${userId}`, { name }));
      }
      const catIds = new Map<string, number>();
      if (initial.expenses.length || initial.budgets.length || initial.subscriptions.length) {
        invalidateApiCache();
        const [g, u] = await Promise.all([apiRequest(`/categories/global`), apiRequest(`/categories/user/${userId}`)]);
        for (const c of [...(Array.isArray(g) ? g : []), ...(Array.isArray(u) ? u : [])]) {
          if (c?.name && c?.id != null) catIds.set(norm(c.name), Number(c.id));
        }
      }
      const unmapped = (kind: string, label: string) => {
        failures.push({ kind, label, error: 'category not found on server' });
        done++;
        onProgress?.(done, total, kind);
      };

      for (const s of initial.subscriptions) {
        const body = bodies.subscription(s, catIds);
        if (!body) { unmapped('subscription', String(s?.description ?? '')); continue; }
        await step('subscription', String(s?.description ?? ''), () => postWithBackoff(`/expenses/recurring/user/${userId}`, body));
      }
      plan = buildRestorePlan(device, await fetchServerLedger(userId));
      if (options.includeConflicts) plan = withConflictsIncluded(plan);

      for (const e of plan.expenses) {
        const body = bodies.expense(e, catIds);
        if (!body) { unmapped('expense', String(e?.description ?? '')); continue; }
        await step('expense', String(e?.description ?? ''), () => postWithBackoff(`/expenses/user/${userId}`, body));
      }
      for (const i of plan.incomes) {
        await step('income', String(i?.source ?? ''), () => postWithBackoff(`/incomes/user/${userId}`, bodies.income(i)));
      }
      for (const g of plan.goals) {
        await step('goal', String(g?.name ?? ''), () => postWithBackoff(`/savings/goals/user/${userId}`, bodies.goal(g)));
      }
      for (const b of plan.budgets) {
        const body = bodies.budget(b, catIds);
        if (!body) { unmapped('budget', String(b?.categoryName ?? '')); continue; }
        await step('budget', String(b?.categoryName ?? ''), () => postWithBackoff(`/expenses/budget/user/${userId}`, body));
      }
      for (const l of plan.loans) {
        await step('loan', String(l?.counterparty ?? ''), () => postWithBackoff(`/loans/user/${userId}`, bodies.loan(l)));
      }

      let remaining = -1;
      let conflicts = first.conflicts;
      try {
        const after = await computeRestorePlanWith(getDeviceLedger, userId);
        remaining = after ? after.total : 0;
        conflicts = after ? after.conflicts : conflicts;
      } catch {
        remaining = -1;
      }
      return {
        attempted: total, created, failures, remainingAfterVerify: Math.max(remaining, 0), conflicts,
        verified: remaining === 0 && failures.length === 0,
      };
    } finally {
      restoreInFlight = null;
    }
  })();
  return restoreInFlight;
}
