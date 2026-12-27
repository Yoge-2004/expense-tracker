/**
 * @file spendTrendModel.ts
 * @description Pure bucket aggregation and cubic-spline path calculation for `SpendTrendChart`.
 */
import { toDateOnly, toLocalDateString } from '../../utils/date';
import { EMPTY_EXPENSES } from './chartFormatters';

export type TrendRange = 7 | 14 | 30;
export const TREND_RANGES: TrendRange[] = [7, 14, 30];

export interface SpendTrendExpense {
  amount: number;
  expenseDate: string;
}

export interface SpendTrendDayBucket {
  label: string;
  shortDate: string;
  amount: number;
  dateStr: string;
}

export interface SpendTrendPoint {
  x: number;
  y: number;
  amount: number;
  label: string;
  shortDate: string;
}

export interface SpendTrendSeries {
  points: SpendTrendPoint[];
  linePath: string;
  areaPath: string;
  maxVal: number;
  totalRange: number;
  avgDaily: number;
  dayBuckets: SpendTrendDayBucket[];
}

export function buildSpendTrendSeries(
  expenses: SpendTrendExpense[] | undefined,
  rangeDays: TrendRange,
  chartInnerWidth: number,
  chartHeight: number
): SpendTrendSeries {
  const safeExpenses = expenses || EMPTY_EXPENSES;
  const now = new Date();
  const buckets: SpendTrendDayBucket[] = [];
  const bucketMap = new Map<string, number>();

  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const dateStr = toLocalDateString(d);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' }).slice(0, 2);
    const shortDate = i === 0
      ? 'Today'
      : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    buckets.push({ label, shortDate, amount: 0, dateStr });
    bucketMap.set(dateStr, buckets.length - 1);
  }

  for (let i = 0; i < safeExpenses.length; i++) {
    const e = safeExpenses[i];
    if (!e.expenseDate) continue;
    const dateOnly = toDateOnly(e.expenseDate) || e.expenseDate;
    const idx = bucketMap.get(dateOnly);
    if (idx !== undefined) {
      buckets[idx].amount += Math.max(0, Number(e.amount || 0));
    }
  }

  const sum = buckets.reduce((acc, b) => acc + b.amount, 0);
  const calculatedMax = Math.max(...buckets.map((d) => d.amount), 1);
  const stepX = chartInnerWidth / Math.max(1, rangeDays - 1);

  const pts = buckets.map((d, i) => {
    const x = i * stepX;
    const y = chartHeight - (d.amount / calculatedMax) * (chartHeight - 26) - 12;
    return { x, y, amount: d.amount, label: d.label, shortDate: d.shortDate };
  });

  let linePath = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const cpX = prev.x + (curr.x - prev.x) / 2;
    linePath += ` C ${cpX} ${prev.y}, ${cpX} ${curr.y}, ${curr.x} ${curr.y}`;
  }

  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${chartHeight} L ${pts[0].x} ${chartHeight} Z`;

  return {
    points: pts,
    linePath,
    areaPath,
    maxVal: buckets.reduce((m, b) => Math.max(m, b.amount), 0),
    totalRange: sum,
    avgDaily: sum / rangeDays,
    dayBuckets: buckets,
  };
}
