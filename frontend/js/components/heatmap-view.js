/* ==========================================================================
   components/heatmap-view.js — 12-Week Daily Spend Intensity Heatmap Mosaic
   With Zero-Click Hover Readout & 3-Metric Cadence Footer (v70)
   ========================================================================== */
import { formatMoney, esc } from "../core/formatters.js";

export class HeatmapView {
  render(expenses = [], currency = "INR") {
    const grid = document.getElementById("spendHeatmapGrid");
    const metaEl = document.getElementById("heatmapSummary");
    if (!grid) return;

    const byDay = {};
    expenses.forEach(x => {
      const iso = String(x.expenseDate || x.date || "").slice(0, 10);
      if (iso) byDay[iso] = (byDay[iso] || 0) + Number(x.amount || 0);
    });

    const vals = Object.values(byDay);
    const maxVal = Math.max(1, ...vals);
    const today = new Date();
    const cells = [];
    let activeDays = 0;
    let total12w = 0;
    let peakIso = "—", peakAmt = 0;

    for (let i = 83; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const amt = byDay[iso] || 0;
      if (amt > 0) {
        activeDays++;
        total12w += amt;
        if (amt > peakAmt) { peakAmt = amt; peakIso = iso; }
      }
      const ratio = amt / maxVal;
      const lvl = amt === 0 ? 0 : (ratio < 0.25 ? 1 : (ratio < 0.55 ? 2 : (ratio < 0.8 ? 3 : 4)));
      const tip = `${iso} · ${amt > 0 ? formatMoney(amt, currency) : "No spend"}`;
      cells.push(`<span class="hm-cell hm-l${lvl}" data-tip="${esc(tip)}" title="${esc(tip)}" aria-label="${esc(tip)}"></span>`);
    }

    grid.innerHTML = cells.join("");
    const defaultSummary = `${activeDays} active spend days · Last 12 weeks`;
    if (metaEl) metaEl.textContent = defaultSummary;

    // Zero-click live hover readout
    if (!grid.dataset.hoverBound) {
      grid.dataset.hoverBound = "1";
      grid.addEventListener("pointerover", (e) => {
        const cell = e.target.closest(".hm-cell");
        if (cell && metaEl) metaEl.textContent = cell.dataset.tip || defaultSummary;
      });
      grid.addEventListener("pointerleave", () => {
        if (metaEl) metaEl.textContent = grid.dataset.defaultSummary || defaultSummary;
      });
    }
    grid.dataset.defaultSummary = defaultSummary;

    // Populate intensity legend + 3-stat cadence footer inside the same Mosaic pane
    const pane = grid.closest(".split-pane") || grid.closest(".card");
    if (pane) {
      let legend = pane.querySelector("#heatmapLegend");
      if (!legend) {
        legend = document.createElement("div");
        legend.id = "heatmapLegend";
        legend.className = "hm-legend";
        legend.innerHTML = `
          <span>Less</span>
          <span class="hm-cell hm-l0" aria-hidden="true"></span>
          <span class="hm-cell hm-l1" aria-hidden="true"></span>
          <span class="hm-cell hm-l2" aria-hidden="true"></span>
          <span class="hm-cell hm-l3" aria-hidden="true"></span>
          <span class="hm-cell hm-l4" aria-hidden="true"></span>
          <span>More</span>
        `;
        grid.after(legend);
      }

      let foot = pane.querySelector("#heatmapFootStats");
      if (!foot) {
        foot = document.createElement("div");
        foot.id = "heatmapFootStats";
        foot.className = "hm-foot-stats";
        pane.appendChild(foot);
      }
      const avgActive = activeDays > 0 ? total12w / activeDays : 0;
      foot.innerHTML = `
        <div><div class="eyebrow">12-Week Total</div><div class="mono stealth-val" style="font-size:0.96rem;font-weight:600;margin-top:3px;">${formatMoney(total12w, currency)}</div></div>
        <div><div class="eyebrow">Avg Active Day</div><div class="mono stealth-val" style="font-size:0.96rem;font-weight:600;margin-top:3px;">${formatMoney(avgActive, currency)}</div></div>
        <div><div class="eyebrow">Peak Day</div><div class="mono stealth-val" style="font-size:0.96rem;font-weight:600;margin-top:3px;color:var(--c4);">${peakAmt > 0 ? formatMoney(peakAmt, currency) : "—"}</div><div style="font-size:0.68rem;color:var(--muted);">${esc(peakIso)}</div></div>
      `;
    }
  }
}
