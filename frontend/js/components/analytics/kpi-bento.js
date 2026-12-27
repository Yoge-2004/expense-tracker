/**
 * @module components/kpi-bento
 * @description Spatial Net Liquidity Vault & Animated 2x2 KPI Bento
 * @exports KpiBento
 */
import { formatMoney } from "../../core/formatters.js";
import { earnedTotal, netSpent, resolveRecurringList, recurringMonthlyTotal, computeDailyBurnRate } from "../../core/finance-math.js";

const _prevVals = new Map();
const _rafIds = new Map();

function animateValue(id, target, formatter, duration = 620) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const startVal = _prevVals.has(id) ? _prevVals.get(id) : 0;
  _prevVals.set(id, target);

  if (_rafIds.has(id)) {
    cancelAnimationFrame(_rafIds.get(id));
    _rafIds.delete(id);
  }
  if (reduced || Math.abs(target - startVal) < 0.01) {
    el.textContent = formatter(target);
    return;
  }

  const t0 = performance.now();
  const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

  const step = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const val = startVal + (target - startVal) * easeOutExpo(p);
    el.textContent = formatter(p >= 1 ? target : val);
    if (p < 1) {
      _rafIds.set(id, requestAnimationFrame(step));
    } else {
      _rafIds.delete(id);
    }
  };
  _rafIds.set(id, requestAnimationFrame(step));
}

/**
 * Executive KPI bento grid displaying live cashflow totals, net balance, burn rate,
 * savings rate, and animated metric counters synced to active dashboard slicers.
 */
export class KpiBento {
  render({ expenses = [], incomes = [], goals = [], recurring = [] }, currency = "INR") {
    const totalIn = earnedTotal(incomes);
    const totalOut = netSpent(expenses, incomes);
    const net = totalIn - totalOut;
    const rate = totalIn > 0 ? Math.max(0, ((totalIn - totalOut) / totalIn) * 100) : 0;

    const today = new Date();
    const dayOfMonth = Math.max(1, today.getDate());
    const daysLeft = Math.max(1, new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() - dayOfMonth + 1);
    const dailyBurn = computeDailyBurnRate(expenses, totalOut, today);
    const safeDaily = Math.max(0, net) / daysLeft;

    const byCat = {};
    expenses.forEach(x => { const c = x.categoryName || x.category || "General"; byCat[c] = (byCat[c] || 0) + Number(x.amount || 0); });
    const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];

    const recList = resolveRecurringList(recurring, expenses);
    const recMonthly = recurringMonthlyTotal(recurring, expenses);
    const savedTotal = goals.reduce((s, g) => s + Number(g.currentAmount || 0), 0);

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

    animateValue("netLiquidityVal", net, (v) => `${v >= 0 ? "+" : ""}${formatMoney(v, currency)}`, 680);
    set("netStatusBadge", net >= 0 ? "Surplus" : "Deficit");
    document.getElementById("netStatusBadge")?.classList.toggle("badge-outflow", net < 0);

    animateValue("dailyBurnVal", dailyBurn, (v) => `${formatMoney(v, currency)}/day`, 560);
    animateValue("safeDailyVal", safeDaily, (v) => `${formatMoney(v, currency)}/day`, 560);

    animateValue("totalInflowVal", totalIn, (v) => formatMoney(v, currency), 620);
    set("inflowCountBadge", `${incomes.length} streams`);
    set("inflowSub", incomes.length ? `Latest: ${incomes[0].source || incomes[0].category || "Income"}` : "No inflows yet");

    animateValue("totalOutflowVal", totalOut, (v) => formatMoney(v, currency), 620);
    set("outflowCountBadge", `${expenses.length} items`);
    set("outflowSub", topCat ? `Top: ${topCat[0]} (${formatMoney(topCat[1], currency)})` : "No outflows yet");

    animateValue("savingsRateVal", rate, (v) => `${v.toFixed(1)}%`, 640);
    set("goalsCountBadge", `${goals.length} goals`);
    set("savingsSub", `Saved: ${formatMoney(savedTotal, currency)}`);

    animateValue("subsTotalVal", recMonthly, (v) => `${formatMoney(v, currency)} / mo`, 600);
    set("subsCountBadge", `${recList.length} active`);
  }
}
