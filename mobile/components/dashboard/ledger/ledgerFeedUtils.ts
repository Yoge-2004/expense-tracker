/**
 * @file ledgerFeedUtils.ts
 * @description Pure date-grouping and pagination helpers that transform unified transactions
 * into FlatList-ready FeedEntry items for DashboardLedger.
 */

import { UnifiedTxItem } from '../dashboardTypes';

export type FeedEntry =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'row'; key: string; tx: UnifiedTxItem; isFirst: boolean; isLast: boolean };

const DATE_FMT = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const DATE_FMT_YEAR = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function toIsoDay(raw: string): string {
  return (raw || '').split('T')[0] || '';
}

export function formatDayHeading(iso: string, todayIso: string, yesterdayIso: string): string {
  if (!iso) return 'Undated';
  if (iso === todayIso) return 'Today';
  if (iso === yesterdayIso) return 'Yesterday';
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return iso;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const thisYear = new Date().getFullYear();
  return parts[0] === thisYear ? DATE_FMT.format(d) : DATE_FMT_YEAR.format(d);
}

/** Slices and optionally groups transactions by calendar day into FlatList entries. */
export function buildFeedEntries(
  transactions: UnifiedTxItem[],
  displayLimit: number,
  groupByDate: boolean
): FeedEntry[] {
  const sliced = transactions.slice(0, displayLimit);
  if (!groupByDate) {
    return sliced.map((tx, idx) => ({
      kind: 'row',
      key: tx.uniqueKey,
      tx,
      isFirst: idx === 0,
      isLast: idx === sliced.length - 1,
    }));
  }

  const now = new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayIso = fmt(now);
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yesterdayIso = fmt(yest);

  const groups: { day: string; items: UnifiedTxItem[] }[] = [];
  for (const tx of sliced) {
    const day = toIsoDay(tx.date);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(tx);
    else groups.push({ day, items: [tx] });
  }

  const out: FeedEntry[] = [];
  for (const g of groups) {
    out.push({
      kind: 'header',
      key: `hdr-${g.day || 'none'}`,
      label: formatDayHeading(g.day, todayIso, yesterdayIso),
    });
    g.items.forEach((tx, idx) => {
      out.push({
        kind: 'row',
        key: tx.uniqueKey,
        tx,
        isFirst: idx === 0,
        isLast: idx === g.items.length - 1,
      });
    });
  }
  return out;
}
