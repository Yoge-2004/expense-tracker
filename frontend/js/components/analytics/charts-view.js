/**
 * @module components/charts-view
 * @description Full 5-Chart Multi-Color Luxury Suite
 * @exports ChartsView
 */
import { parseIsoDay } from "../../core/finance-math.js";

export class ChartsView {
  constructor(bus) {
    this._charts = {};
    this._lastSnapshot = { expenses: [], budgets: [] };
    this._themeDirty = false;
    let _ct = 0;
    bus?.on("theme:changed", () => {
      clearTimeout(_ct);
      const canvas = document.getElementById("categoryChart");
      const visible = !!(canvas && canvas.offsetParent !== null);
      if (!visible) { this._themeDirty = true; return; }
      _ct = setTimeout(() => this.render(this._lastSnapshot, { animate: false }), 16);
    });
  }

  refreshIfDirty() {
    if (!this._themeDirty) return;
    this._themeDirty = false;
    this.render(this._lastSnapshot, { animate: false });
  }

  _draw(key, canvasId, config, animate = true) {
    const ctx = document.getElementById(canvasId);
    if (!ctx || typeof Chart === "undefined") return;
    this._charts[key]?.destroy();
    if (!animate) {
      config.options = { ...(config.options || {}), animation: false };
    }
    this._charts[key] = new Chart(ctx, config);
  }

  render(snapshot, { animate = true } = {}) {
    const safeSnapshot = snapshot || { expenses: [], budgets: [] };
    this._lastSnapshot = safeSnapshot;
    this._themeDirty = false;
    if (typeof Chart === "undefined") return;

    const expenses = safeSnapshot.expenses || [];
    const budgets = safeSnapshot.budgets || [];
    const cs = getComputedStyle(document.documentElement);
    const textColor = cs.getPropertyValue("--muted").trim() || "#84969b";
    const gridColor = cs.getPropertyValue("--line-soft").trim() || "rgba(243,238,228,0.08)";
    const c1 = cs.getPropertyValue("--c1").trim() || "#4b9aab";
    const c2 = cs.getPropertyValue("--c2").trim() || "#7fa86d";
    const c3 = cs.getPropertyValue("--c3").trim() || "#d67b63";
    const c4 = cs.getPropertyValue("--c4").trim() || "#d4ae6d";
    const c5 = cs.getPropertyValue("--c5").trim() || "#a88389";
    const p6 = cs.getPropertyValue("--palette-6").trim() || "#5c80bc";
    const p7 = cs.getPropertyValue("--palette-7").trim() || "#b86b86";
    const p8 = cs.getPropertyValue("--palette-8").trim() || "#4da38b";
    const p2 = cs.getPropertyValue("--palette-2").trim() || c2;
    const p3 = cs.getPropertyValue("--palette-3").trim() || c3;
    const richPalette = [c1, c4, c5, p2, p3, p6, p7, p8];
    const baseScales = {
      x: { ticks: { color: textColor }, grid: { color: gridColor } },
      y: { ticks: { color: textColor }, grid: { color: gridColor } },
    };

    // 1. Outflow Distribution (Doughnut — distinct mineral color per category)
    const byCat = {};
    expenses.forEach(x => { const c = (x.categoryName || x.category || "GENERAL").toUpperCase(); byCat[c] = (byCat[c] || 0) + Number(x.amount || 0); });
    this._draw("cat", "categoryChart", {
      type: "doughnut",
      data: {
        labels: Object.keys(byCat).length ? Object.keys(byCat) : ["No data"],
        datasets: [{ data: Object.keys(byCat).length ? Object.values(byCat) : [1], backgroundColor: richPalette, borderWidth: 0 }],
      },
      options: { responsive: true, maintainAspectRatio: false, cutout: "76%", plugins: { legend: { position: "right", labels: { color: textColor, boxWidth: 11 } } } },
    }, animate);

    // 2. Spending Trend (Champagne Brass & Petrol Area Line)
    const byDay = {};
    expenses.forEach(x => { const d = parseIsoDay(x.expenseDate || x.date); if (d) byDay[d] = (byDay[d] || 0) + Number(x.amount || 0); });
    const days = Object.keys(byDay).sort((a, b) => a.localeCompare(b)).slice(-14);
    this._draw("trend", "trendChart", {
      type: "line",
      data: {
        labels: days.length ? days : ["Today"],
        datasets: [{ label: "Daily Spend", data: days.length ? days.map(d => byDay[d]) : [0], borderColor: c4, backgroundColor: `${c4}2e`, pointBackgroundColor: c1, fill: true, tension: 0.36 }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseScales },
    }, animate);

    // 3. Recurring vs One-Time (Petrol vs Terracotta)
    let recSum = 0, oneSum = 0;
    expenses.forEach(x => { if (x.recurring || x.isRecurring) recSum += Number(x.amount || 0); else oneSum += Number(x.amount || 0); });
    this._draw("rec", "recurringChart", {
      type: "bar",
      data: {
        labels: ["One-Time", "Recurring"],
        datasets: [{ data: [oneSum, recSum], backgroundColor: [c1, c4], borderRadius: 10, maxBarThickness: 44, borderSkipped: false }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseScales },
    }, animate);

    // 4. Day of Week Rhythm (Multi-hue bars highlighting weekend vs weekday!)
    const dowLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const dowTotals = [0, 0, 0, 0, 0, 0, 0];
    expenses.forEach(x => {
      const iso = parseIsoDay(x.expenseDate || x.date);
      if (!iso) return;
      const dt = new Date(`${iso}T00:00:00`);
      if (!Number.isNaN(dt.getTime())) dowTotals[dt.getDay()] += Number(x.amount || 0);
    });
    this._draw("dow", "dayOfWeekChart", {
      type: "bar",
      data: {
        labels: dowLabels,
        datasets: [{ data: dowTotals, backgroundColor: [c5, c1, c1, c4, c1, c4, c5], borderRadius: 10, maxBarThickness: 44, borderSkipped: false }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: baseScales },
    }, animate);

    // 5. Budget vs Actual (Olive Limit vs Petrol/Terracotta Actual)
    const bLabels = budgets.length ? budgets.map(b => b.categoryName || b.category || "Category") : ["No budgets"];
    const bLimits = budgets.length ? budgets.map(b => Number(b.limit ?? b.monthlyLimit ?? b.limitAmount ?? 0)) : [0];
    const bSpent  = budgets.length ? budgets.map(b => Number(b.spentAmount ?? b.spent ?? 0)) : [0];
    this._draw("bva", "budgetVsActualChart", {
      type: "bar",
      data: {
        labels: bLabels,
        datasets: [
          { label: "Limit", data: bLimits, backgroundColor: c2, borderRadius: 10, maxBarThickness: 44, borderSkipped: false },
          { label: "Actual", data: bSpent, backgroundColor: bSpent.map((v, i) => (bLimits[i] > 0 && v - bLimits[i] > 0.01) ? c3 : c4), borderRadius: 10, maxBarThickness: 44, borderSkipped: false },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: textColor } } }, scales: baseScales },
    }, animate);
  }
}
