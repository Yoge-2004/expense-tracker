/**
 * @file insightCalculators.ts
 * @description I1–I4 statistical insight detectors (month-over-month, category trends,
 * category anomalies, recurring charge detection) extracted from {@link ./insightEngine}.
 */
import {
  ExpenseLike,
  Insight,
  bucketByMonth,
  completedMonths,
  mean,
  monthKey,
  num,
  parseLocalDate,
  stdDev,
} from './insightEngineCore';

/* --- I1: month-over-month vs trailing baseline (needs 2 completed months) - */
export function monthOverMonth(expenses: ExpenseLike[], now = new Date()): Insight | null {
  const { totals } = bucketByMonth(expenses, (t) => t.expenseDate);
  const done = completedMonths(totals, now);
  if (done.length < 2) return null;

  const keys = done.slice(-3);
  const baseline = mean(keys.map((k) => totals.get(k) ?? 0));
  if (baseline <= 0) return null;

  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const elapsed = Math.min(now.getDate(), daysInMonth);
  const proRated = baseline * (elapsed / daysInMonth);
  const current = totals.get(monthKey(now)!) ?? 0;
  if (proRated <= 0) return null;

  const delta = Math.round(((current - proRated) / Math.abs(proRated)) * 100);

  return {
    id: 'month-over-month',
    kind: delta > 0 ? 'caution' : 'positive',
    confidence: keys.length >= 3 ? 'high' : 'moderate',
    magnitude: Math.abs(delta),
    summary:
      Math.abs(delta) < 5
        ? `Spending is tracking in line with your ${keys.length}-month average.`
        : `Spending is running ${Math.abs(delta)}% ${delta > 0 ? 'above' : 'below'} your ${keys.length}-month average for this point in the month.`,
  };
}

/* --- I2: per-category trend (needs 3 completed months in that category) --- */
export function categoryTrends(expenses: ExpenseLike[], now = new Date(), limit = 3): Insight[] {
  const byCat = new Map<string, ExpenseLike[]>();
  for (const tx of expenses) {
    const name = tx.categoryName || 'Uncategorized';
    if (!byCat.has(name)) byCat.set(name, []);
    byCat.get(name)!.push(tx);
  }

  const out: Insight[] = [];
  for (const [name, txs] of byCat) {
    const { totals } = bucketByMonth(txs, (t) => t.expenseDate);
    const done = completedMonths(totals, now);
    if (done.length < 3) continue;

    const series = done.slice(-6).map((k) => totals.get(k) ?? 0);
    const avg = mean(series);
    if (avg <= 0) continue;

    const n = series.length;
    const xMean = (n - 1) / 2;
    let numr = 0;
    let den = 0;
    series.forEach((y, x) => {
      numr += (x - xMean) * (y - avg);
      den += (x - xMean) ** 2;
    });
    if (den === 0) continue;

    const slopePct = Math.round((numr / den / avg) * 100);
    if (Math.abs(slopePct) < 8) continue;

    out.push({
      id: `category-trend:${name}`,
      kind: slopePct > 0 ? 'caution' : 'positive',
      confidence: n >= 5 ? 'high' : 'moderate',
      category: name,
      magnitude: Math.abs(slopePct),
      summary: `${name} is trending ${slopePct > 0 ? 'up' : 'down'} about ${Math.abs(slopePct)}% per month across your last ${n} months.`,
    });
  }

  return out.sort((a, b) => (b.magnitude ?? 0) - (a.magnitude ?? 0)).slice(0, limit);
}

/* --- I3: anomaly vs the user's own category baseline (needs 6 samples) ---- */
export function anomalies(expenses: ExpenseLike[], now = new Date(), limit = 3): Insight[] {
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
  const byCat = new Map<string, ExpenseLike[]>();
  for (const tx of expenses) {
    const name = tx.categoryName || 'Uncategorized';
    if (!byCat.has(name)) byCat.set(name, []);
    byCat.get(name)!.push(tx);
  }

  const out: Insight[] = [];
  for (const [name, txs] of byCat) {
    const amounts = txs.map((t) => num(t.amount)).filter((a) => a > 0);
    if (amounts.length < 6) continue;

    const m = mean(amounts);
    const sd = stdDev(amounts);
    if (sd <= 0 || sd / m < 0.15) continue;

    for (const tx of txs) {
      const d = parseLocalDate(tx.expenseDate);
      if (!d || d < cutoff || d > now) continue;
      const amt = num(tx.amount);
      const z = (amt - m) / sd;
      if (z < 2) continue;

      out.push({
        id: `anomaly:${name}:${tx.expenseDate}:${amt}`,
        kind: 'caution',
        confidence: amounts.length >= 12 ? 'high' : 'moderate',
        category: name,
        amount: amt,
        categoryMean: m,
        magnitude: z,
        summary: `A ${name} charge came in well above your usual for that category.`,
      });
    }
  }

  return out.sort((a, b) => (b.magnitude ?? 0) - (a.magnitude ?? 0)).slice(0, limit);
}

/* --- I4: recurring-charge detection (needs 3 occurrences) ----------------- */
const normalizeDescription = (text?: string | null): string =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[0-9]+/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function detectRecurring(expenses: ExpenseLike[], _now = new Date(), limit = 3): Insight[] {
  const groups = new Map<string, ExpenseLike[]>();
  for (const tx of expenses) {
    const key = normalizeDescription(tx.description);
    if (key.length < 3) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(tx);
  }

  const out: Insight[] = [];
  for (const [key, txs] of groups) {
    if (txs.length < 3) continue;
    if (txs.some((t) => t.isRecurring || t.recurring)) continue;

    const dated = txs
      .map((tx) => ({ tx, date: parseLocalDate(tx.expenseDate) }))
      .filter((x): x is { tx: ExpenseLike; date: Date } => x.date !== null)
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    if (dated.length < 3) continue;

    const gaps: number[] = [];
    for (let i = 1; i < dated.length; i++) {
      gaps.push((dated[i].date.getTime() - dated[i - 1].date.getTime()) / 86400000);
    }
    const gapMean = mean(gaps);
    if (gapMean < 6 || gapMean > 95) continue;
    if (stdDev(gaps) / gapMean > 0.25) continue;

    const amounts = dated.map((x) => num(x.tx.amount));
    const amtMean = mean(amounts);
    if (amtMean <= 0 || stdDev(amounts) / amtMean > 0.12) continue;

    const cadence =
      gapMean < 10 ? 'weekly' : gapMean < 18 ? 'fortnightly' : gapMean < 45 ? 'monthly' : 'quarterly';
    const label = dated[dated.length - 1].tx.description || key;

    out.push({
      id: `recurring:${key}`,
      kind: 'informational',
      confidence: dated.length >= 5 ? 'high' : 'moderate',
      label,
      cadence,
      occurrences: dated.length,
      averageAmount: amtMean,
      magnitude: amtMean,
      summary: `"${label}" looks like a ${cadence} charge you haven't marked as recurring — ${dated.length} occurrences so far.`,
    });
  }

  return out.sort((a, b) => (b.magnitude ?? 0) - (a.magnitude ?? 0)).slice(0, limit);
}
