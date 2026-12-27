/**
 * @file insightEngineCore.ts
 * @description Shared types, local-date parsing, statistical primitives, and monthly bucketing
 * for {@link ./insightEngine} and {@link ./insightCalculators}.
 */

export interface ExpenseLike {
  amount: number | string;
  expenseDate: string;
  categoryName?: string | null;
  description?: string | null;
  isRecurring?: boolean;
  recurring?: boolean;
}

export interface IncomeLike {
  amount: number | string;
  incomeDate: string;
  kind?: string | null;
  source?: string | null;
  countsTowardMonth?: string | null;
}

export interface GoalLike {
  name: string;
  targetAmount: number | string;
  currentAmount?: number | string;
}

export type InsightKind = 'caution' | 'positive' | 'informational';
export type InsightConfidence = 'low' | 'moderate' | 'high';

export interface Insight {
  id: string;
  kind: InsightKind;
  confidence: InsightConfidence;
  summary: string;
  magnitude?: number;
  category?: string;
  amount?: number;
  categoryMean?: number;
  projected?: number;
  averageAmount?: number;
  label?: string;
  cadence?: string;
  occurrences?: number;
  goal?: string;
  monthsToGoal?: number | null;
}

export function parseLocalDate(value: string | Date | null | undefined): Date | null {
  if (value instanceof Date) return value;
  if (value == null) return null;
  const dateOnly = String(value).split('T')[0];
  const parts = dateOnly.split('-');
  if (parts.length === 3) {
    const [y, m, d] = parts.map(Number);
    if ([y, m, d].every(Number.isFinite)) return new Date(y, m - 1, d);
  }
  const fallback = new Date(String(value));
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function monthKey(date: Date | null): string | null {
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
export const mean = (xs: number[]): number => (xs.length ? sum(xs) / xs.length : 0);

export const stdDev = (xs: number[]): number => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((v) => (v - m) ** 2)) / (xs.length - 1));
};

export interface Buckets<T> {
  totals: Map<string, number>;
  items: Map<string, T[]>;
}

export function bucketByMonth<T extends { amount: number | string }>(
  txs: T[],
  getDate: (tx: T) => string
): Buckets<T> {
  const totals = new Map<string, number>();
  const items = new Map<string, T[]>();
  for (const tx of txs) {
    const key = monthKey(parseLocalDate(getDate(tx)));
    if (!key) continue;
    totals.set(key, (totals.get(key) ?? 0) + num(tx.amount));
    if (!items.has(key)) items.set(key, []);
    items.get(key)!.push(tx);
  }
  return { totals, items };
}

export const completedMonths = (totals: Map<string, number>, now: Date): string[] => {
  const current = monthKey(now)!;
  return [...totals.keys()].filter((k) => k < current).sort((a, b) => a.localeCompare(b));
};
