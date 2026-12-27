/**
 * INSIGHT ENGINE (mobile)
 * Typed port of `frontend/js/modules/insight-engine.js`.
 * Composes core helpers (`insightEngineCore`) and I1–I4 calculators (`insightCalculators`)
 * with I5–I7 forecasting, temporal patterns, and goal feasibility.
 */
import { isEarnedIncome } from './moneyFlow';
import {
  ExpenseLike,
  IncomeLike,
  GoalLike,
  InsightKind,
  InsightConfidence,
  Insight,
  parseLocalDate,
  monthKey,
  num,
  sum,
  mean,
  bucketByMonth,
  completedMonths,
} from './insightEngineCore';
import { monthOverMonth, categoryTrends, anomalies, detectRecurring } from './insightCalculators';

export type { ExpenseLike, IncomeLike, GoalLike, InsightKind, InsightConfidence, Insight };
export { parseLocalDate, monthKey, monthOverMonth, categoryTrends, anomalies, detectRecurring };

/* --- I5: weekday-weighted month-end projection --------------------------- */
export function projection(expenses: ExpenseLike[], now = new Date()): Insight {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const today = Math.min(now.getDate(), daysInMonth);
  const { totals, items } = bucketByMonth(expenses, (t) => t.expenseDate);
  const spentSoFar = totals.get(monthKey(now)!) ?? 0;
  const done = completedMonths(totals, now);
  const linear = today > 0 ? (spentSoFar / today) * daysInMonth : 0;

  const fallback: Insight = {
    id: 'projection',
    kind: 'informational',
    confidence: 'low',
    projected: linear,
    summary: 'Not enough history yet for a weighted forecast — this is a simple straight-line pace.',
  };
  if (done.length < 1) return fallback;

  const dowTotals = Array.from({ length: 7 }, () => 0);
  let historyTotal = 0;
  for (const key of done.slice(-6)) {
    for (const tx of items.get(key) ?? []) {
      const d = parseLocalDate(tx.expenseDate);
      if (!d) continue;
      dowTotals[d.getDay()] += num(tx.amount);
      historyTotal += num(tx.amount);
    }
  }
  if (historyTotal <= 0) return fallback;

  const dowWeight = dowTotals.map((t) => (t / historyTotal) * 7);
  let elapsedWeight = 0;
  let totalWeight = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const w = dowWeight[new Date(now.getFullYear(), now.getMonth(), day).getDay()] || 1;
    totalWeight += w;
    if (day <= today) elapsedWeight += w;
  }

  const projected = elapsedWeight > 0 ? spentSoFar * (totalWeight / elapsedWeight) : linear;

  return {
    id: 'projection',
    kind: 'informational',
    confidence: done.length >= 3 ? 'high' : 'moderate',
    projected,
    summary: 'On your current pace, this is roughly where the month lands — weighted by which days you actually tend to spend on.',
  };
}

/* --- I6: day-of-week concentration (needs 20 transactions) --------------- */
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function temporalPattern(expenses: ExpenseLike[]): Insight | null {
  const dated = expenses
    .map((t) => ({ amt: num(t.amount), date: parseLocalDate(t.expenseDate) }))
    .filter((x): x is { amt: number; date: Date } => x.date !== null && x.amt > 0);
  if (dated.length < 20) return null;

  const dow = Array.from({ length: 7 }, () => 0);
  for (const x of dated) dow[x.date.getDay()] += x.amt;
  const total = sum(dow);
  if (total <= 0) return null;

  const weekendShare = Math.round(((dow[0] + dow[6]) / total) * 100);
  let peak = 0;
  for (let i = 1; i < 7; i++) if (dow[i] > dow[peak]) peak = i;
  const peakShare = Math.round((dow[peak] / total) * 100);

  if (peakShare < 22 && weekendShare < 40) return null;

  return {
    id: 'temporal-pattern',
    kind: 'informational',
    confidence: dated.length >= 60 ? 'high' : 'moderate',
    magnitude: peakShare,
    summary:
      weekendShare >= 40
        ? `Weekends account for ${weekendShare}% of your spending.`
        : `${DAY_NAMES[peak]} is consistently your heaviest spending day, at ${peakShare}% of total.`,
  };
}

/* --- I7: goal feasibility from realized surplus (needs 2 months) --------- */
export function goalFeasibility(
  goals: GoalLike[],
  expenses: ExpenseLike[],
  incomes: IncomeLike[],
  now = new Date(),
  limit = 2
): Insight[] {
  if (!goals?.length) return [];

  const exp = bucketByMonth(expenses, (t) => t.expenseDate).totals;
  const inc = bucketByMonth(incomes.filter(isEarnedIncome), (t) => t.incomeDate).totals;
  const months = completedMonths(exp, now).filter((k) => inc.has(k));
  if (months.length < 2) return [];

  const recent = months.slice(-3);
  const surplus = mean(recent.map((k) => (inc.get(k) ?? 0) - (exp.get(k) ?? 0)));

  const out: Insight[] = [];
  for (const goal of goals) {
    const target = num(goal.targetAmount);
    const remaining = target - num(goal.currentAmount);
    if (target <= 0 || remaining <= 0) continue;

    if (surplus <= 0) {
      out.push({
        id: `goal:${goal.name}`,
        kind: 'caution',
        confidence: recent.length >= 3 ? 'high' : 'moderate',
        goal: goal.name,
        monthsToGoal: null,
        magnitude: remaining,
        summary: `"${goal.name}" isn't currently funded — recent months averaged no surplus to put toward it.`,
      });
      continue;
    }

    const monthsToGoal = Math.ceil(remaining / surplus);
    out.push({
      id: `goal:${goal.name}`,
      kind: monthsToGoal <= 12 ? 'positive' : 'informational',
      confidence: recent.length >= 3 ? 'high' : 'moderate',
      goal: goal.name,
      monthsToGoal,
      magnitude: -monthsToGoal,
      summary: `At your recent average surplus, "${goal.name}" is roughly ${monthsToGoal} ${monthsToGoal === 1 ? 'month' : 'months'} away.`,
    });
  }

  return out.sort((a, b) => (b.magnitude ?? 0) - (a.magnitude ?? 0)).slice(0, limit);
}

/** Computes or performs `generate insights`. */
export function generateInsights(
  data: { expenses?: ExpenseLike[]; incomes?: IncomeLike[]; goals?: GoalLike[] },
  now = new Date()
): Insight[] {
  const expenses = data.expenses ?? [];
  const incomes = data.incomes ?? [];
  const goals = data.goals ?? [];

  const out: Insight[] = [];
  const mom = monthOverMonth(expenses, now);
  if (mom) out.push(mom);
  out.push(projection(expenses, now));
  out.push(...categoryTrends(expenses, now));
  out.push(...anomalies(expenses, now));
  out.push(...detectRecurring(expenses, now));
  const temporal = temporalPattern(expenses);
  if (temporal) out.push(temporal);
  out.push(...goalFeasibility(goals, expenses, incomes, now));

  const rank: Record<InsightKind, number> = { caution: 0, positive: 1, informational: 2 };
  return out.sort((a, b) => {
    const r = rank[a.kind] - rank[b.kind];
    return r !== 0 ? r : (b.magnitude ?? 0) - (a.magnitude ?? 0);
  });
}
