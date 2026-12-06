/* components/insights-view.js — Financial Health Gauge & Actionable Insights Engine */
import { formatMoney, esc } from "../core/formatters.js";

export class InsightsView {
  render({ expenses = [], incomes = [], budgets = [], recurring = [] }, currency = "INR") {
    const totalIn  = incomes.reduce((s, x) => s + Number(x.amount || 0), 0);
    const totalOut = expenses.reduce((s, x) => s + Number(x.amount || 0), 0);
    const savingsRate = totalIn > 0 ? Math.max(0, ((totalIn - totalOut) / totalIn) * 100) : 0;

    // 1. Compute Financial Health Score (0-100)
    const overBudgets = budgets.filter(b => Number(b.spentAmount || b.spent || 0) > Number(b.monthlyLimit || b.limitAmount || 0));
    const recList = recurring.length ? recurring : expenses.filter(x => x.recurring || x.isRecurring);
    const recTotal = recList.reduce((s, x) => s + Number(x.amount || 0), 0);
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
    let wknd = 0, wkdy = 0;
    expenses.forEach(x => {
      const dt = new Date(String(x.expenseDate || x.date || "").slice(0, 10) + "T00:00:00");
      if (Number.isNaN(dt.getTime())) return;
      if (dt.getDay() === 0 || dt.getDay() === 6) wknd += Number(x.amount || 0);
      else wkdy += Number(x.amount || 0);
    });
    const wkndAvg = wknd / 2, wkdyAvg = wkdy / 5;
    const ratio = wkdyAvg > 0 ? (wkndAvg / wkdyAvg).toFixed(1) : "1.0";

    // 3. Runway Days
    const dayOfMonth = Math.max(1, new Date().getDate());
    const dailyBurn = totalOut / dayOfMonth;
    const net = Math.max(0, totalIn - totalOut);
    const runway = dailyBurn > 0 ? Math.round(net / dailyBurn) : 90;

    const strip = document.getElementById("insightsStrip");
    if (!strip) return;

    const cards = [
      overBudgets.length
        ? { color: "var(--c3)", title: `${overBudgets[0].category || "Budget"} Over Limit`, body: `Exceeded cap by ${formatMoney(Number(overBudgets[0].spentAmount || overBudgets[0].spent) - Number(overBudgets[0].monthlyLimit || overBudgets[0].limitAmount), currency)} — trim discretionary spend.` }
        : { color: "var(--c2)", title: "All Budgets On Track", body: budgets.length ? `All ${budgets.length} monthly limits are within healthy thresholds.` : "Add a monthly category budget to enable auto-alerts." },
      { color: "var(--c4)", title: "Weekend Spend Rhythm", body: `Weekend daily average is ${ratio}× your weekday spend (${formatMoney(wknd, currency)} on Sat–Sun).` },
      { color: "var(--c1)", title: `Cash Runway · ${runway} Days`, body: `Recurring mandates use ${recRatio.toFixed(1)}% of inflows (${formatMoney(recTotal, currency)}/mo).` },
    ];

    strip.innerHTML = cards.map(c => `
      <div class="insight-card" style="border-left-color:${c.color}">
        <strong>${esc(c.title)}</strong>
        <span>${esc(c.body)}</span>
      </div>`).join("");
  }
}
