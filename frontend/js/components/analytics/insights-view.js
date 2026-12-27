/**
 * @module components/insights-view
 * @description Financial Health Gauge & Actionable Insights Engine
 * @exports InsightsView
 */
import { formatMoney, esc } from "../../core/formatters.js";
import { earnedTotal, netSpent, recurringMonthlyTotal, parseIsoDay, computeDailyBurnRate } from "../../core/finance-math.js";

function computeWeekendStats(expenses = [], today = new Date()) {
  let wknd = 0;
  let wkdy = 0;
  let minMs = Infinity;
  let maxMs = -Infinity;
  for (const x of expenses) {
    const iso = parseIsoDay(x.expenseDate || x.date);
    if (!iso) continue;
    const dt = new Date(`${iso}T00:00:00`);
    const ms = dt.getTime();
    if (Number.isNaN(ms)) continue;
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
    const amt = Math.max(0, Number(x.amount || 0));
    if (dt.getDay() === 0 || dt.getDay() === 6) wknd += amt;
    else wkdy += amt;
  }
  if (!Number.isFinite(minMs)) {
    return { hasData: false, wknd: 0, wkdy: 0, wkndDaily: 0, wkdyDaily: 0 };
  }
  const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const endMs = Math.max(maxMs, todayMid);
  const spanDays = Math.max(1, Math.round((endMs - minMs) / 86400000) + 1);
  let wkndCalendarDays = 0;
  let wkdyCalendarDays = 0;
  if (spanDays >= 7) {
    const clampedSpan = Math.min(spanDays, 730);
    const startDt = new Date(endMs - (clampedSpan - 1) * 86400000);
    for (let i = 0; i < clampedSpan; i++) {
      const dow = (startDt.getDay() + i) % 7;
      if (dow === 0 || dow === 6) wkndCalendarDays++;
      else wkdyCalendarDays++;
    }
  } else {
    wkndCalendarDays = 2;
    wkdyCalendarDays = 5;
  }
  return {
    hasData: wknd > 0 || wkdy > 0,
    wknd,
    wkdy,
    wkndDaily: wkndCalendarDays > 0 ? wknd / wkndCalendarDays : wknd,
    wkdyDaily: wkdyCalendarDays > 0 ? wkdy / wkdyCalendarDays : wkdy,
  };
}

/**
 * Dashboard insights panel rendering AI spending anomalies, savings momentum,
 * category concentration callouts, and actionable financial recommendations.
 */
export class InsightsView {
  render({ expenses = [], incomes = [], budgets = [], recurring = [] }, currency = "INR") {
    const totalIn = earnedTotal(incomes);
    const totalOut = netSpent(expenses, incomes);
    const savingsRate = totalIn > 0 ? Math.max(0, ((totalIn - totalOut) / totalIn) * 100) : 0;

    // 1. Compute Financial Health Score (0-100)
    const budgetLimit = (b) => Number(b.limit ?? b.monthlyLimit ?? b.limitAmount ?? 0);
    const budgetSpent = (b) => Number(b.spent ?? b.spentAmount ?? 0);
    const overBudgets = budgets.filter(b => {
      const spent = budgetSpent(b);
      const limit = budgetLimit(b);
      return limit > 0 && spent - limit > 0.01;
    });
    const recTotal = recurringMonthlyTotal(recurring, expenses);
    const recRatio = totalIn > 0 ? (recTotal / totalIn) * 100 : 0;

    let score = 50 + Math.min(35, savingsRate * 0.65) - overBudgets.length * 9 - Math.max(0, recRatio - 25) * 0.5;
    score = Math.max(18, Math.min(98, Math.round(score)));

    const scoreEl = document.getElementById("healthScoreVal");
    const statusEl = document.getElementById("healthStatusLabel");
    const arcEl = document.getElementById("healthRingFg");
    if (scoreEl) scoreEl.textContent = `${score}/100`;
    if (statusEl) statusEl.textContent = score >= 80 ? "Strong Discipline" : (score >= 60 ? "Balanced" : "Watch Burn");
    if (arcEl) arcEl.style.strokeDashoffset = String(126 - (126 * score) / 100);

    // 2. Weekend vs Weekday Spend Insight
    const wk = computeWeekendStats(expenses);
    let weekendBody;
    if (!wk.hasData) {
      weekendBody = "Log dated expenses to compare Sat–Sun vs Mon–Fri spending pace.";
    } else if (wk.wkdy <= 0) {
      weekendBody = `100% of tracked spend (${formatMoney(wk.wknd, currency)}) fell on weekends (Sat–Sun) with ${formatMoney(0, currency)} on Mon–Fri.`;
    } else if (wk.wknd <= 0) {
      weekendBody = `Zero weekend spend — all ${formatMoney(wk.wkdy, currency)} was spent on weekdays (Mon–Fri).`;
    } else {
      const ratio = wk.wkndDaily / wk.wkdyDaily;
      const pace = ratio >= 1.15
        ? `${ratio.toFixed(1)}× higher than weekday daily pace`
        : ratio <= 0.85
          ? `${ratio.toFixed(1)}× of weekday daily pace`
          : "balanced across weekdays & weekends";
      weekendBody = `Sat–Sun ${formatMoney(wk.wknd, currency)} (${formatMoney(wk.wkndDaily, currency)}/day) vs Mon–Fri ${formatMoney(wk.wkdy, currency)} (${formatMoney(wk.wkdyDaily, currency)}/day) — ${pace}.`;
    }

    // 3. Cash Runway & Daily Burn Insight
    const dailyBurn = computeDailyBurnRate(expenses, totalOut);
    const net = totalIn - totalOut;
    let runwayTitle;
    let runwayBody;
    const recNote = recTotal > 0 ? ` · Recurring ${recRatio.toFixed(1)}% (${formatMoney(recTotal, currency)}/mo).` : ".";
    if (totalIn <= 0 && totalOut <= 0) {
      runwayTitle = "Cash Runway · Ready";
      runwayBody = "Add income and expenses to project your liquidity buffer and daily burn.";
    } else if (totalIn <= 0) {
      runwayTitle = "Cash Runway · 0 Days";
      runwayBody = `No inflows logged yet against ${formatMoney(totalOut, currency)} spend (${formatMoney(dailyBurn, currency)}/day burn)${recNote}`;
    } else if (net <= 0) {
      runwayTitle = "Cash Runway · Deficit";
      runwayBody = `Outflows exceed inflows by ${formatMoney(Math.abs(net), currency)} at ${formatMoney(dailyBurn, currency)}/day burn${recNote}`;
    } else if (dailyBurn <= 0) {
      runwayTitle = "Cash Runway · 90+ Days";
      runwayBody = `Buffer of ${formatMoney(net, currency)} with negligible daily burn${recNote}`;
    } else {
      const runwayDays = Math.round(net / dailyBurn);
      runwayTitle = `Cash Runway · ${runwayDays} Day${runwayDays === 1 ? "" : "s"}`;
      runwayBody = `Buffer of ${formatMoney(net, currency)} sustains ~${runwayDays} day${runwayDays === 1 ? "" : "s"} at ${formatMoney(dailyBurn, currency)}/day burn${recNote}`;
    }

    const strip = document.getElementById("insightsStrip");
    if (!strip) return;

    const topOver = overBudgets[0];
    const overCat = topOver ? (topOver.categoryName || topOver.category || "Budget") : "";
    const overAmt = topOver
      ? budgetSpent(topOver) - budgetLimit(topOver)
      : 0;

    const nearLimit = !topOver
      ? budgets
          .map(b => {
            const limit = budgetLimit(b);
            const spent = budgetSpent(b);
            const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
            return { b, limit, spent, pct };
          })
          .filter(x => x.limit > 0 && x.pct >= 85)
          .sort((a, b) => b.pct - a.pct)[0]
      : null;

    const cards = [
      topOver
        ? { color: "var(--c3)", title: `${overCat} Over Limit`, body: `Exceeded cap by ${formatMoney(overAmt, currency)} — trim discretionary spend.` }
        : nearLimit
          ? { color: "var(--c4)", title: `${nearLimit.b.categoryName || nearLimit.b.category || "Budget"} Near Limit · ${nearLimit.pct}%`, body: `Spent ${formatMoney(nearLimit.spent, currency)} of ${formatMoney(nearLimit.limit, currency)} cap.` }
          : { color: "var(--c2)", title: "All Budgets On Track", body: budgets.length ? `All ${budgets.length} monthly limits are within healthy thresholds.` : "Add a monthly category budget to enable auto-alerts." },
      { color: "var(--c4)", title: "Weekend Spend Rhythm", body: weekendBody },
      { color: "var(--c1)", title: runwayTitle, body: runwayBody },
    ];

    strip.innerHTML = cards.map(c => `
      <div class="insight-card" style="border-left-color:${c.color}">
        <strong>${esc(c.title)}</strong>
        <span>${esc(c.body)}</span>
      </div>`).join("");
  }
}
