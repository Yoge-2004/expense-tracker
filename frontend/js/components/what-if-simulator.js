/* ==========================================================================
   components/what-if-simulator.js — Interactive Cashflow What-If Simulator
   With Live 12-Month Projected Wealth Trajectory SVG Curve (v70)
   ========================================================================== */
import { formatMoney } from "../core/formatters.js";
import { earnedTotal, netSpent } from "../core/finance-math.js";

export class WhatIfSimulator {
  constructor() {
    this._snap = { expenses: [], incomes: [] };
    this._cur = "INR";
    this._cutEl = document.getElementById("whatIfCutSlider");
    this._boostEl = document.getElementById("whatIfBoostSlider");

    this._cutEl?.addEventListener("input", () => this._recalc());
    this._boostEl?.addEventListener("input", () => this._recalc());
  }

  render(snapshot, currency = "INR") {
    this._snap = snapshot;
    this._cur = currency;
    this._recalc();
  }

  _recalc() {
    const cutPct = Number(this._cutEl?.value || 0);
    const boostPct = Number(this._boostEl?.value || 0);
    const cutLbl = document.getElementById("whatIfCutVal");
    const boostLbl = document.getElementById("whatIfBoostVal");
    if (cutLbl) cutLbl.textContent = `${cutPct}%`;
    if (boostLbl) boostLbl.textContent = `+${boostPct}%`;

    const inc = earnedTotal(this._snap.incomes || []);
    const exp = netSpent(this._snap.expenses || [], this._snap.incomes || []);
    const baseNet = Math.max(0, inc - exp);
    const simInc = inc * (1 + boostPct / 100);
    const simExp = exp * (1 - cutPct / 100);
    const simNet = Math.max(0, simInc - simExp);
    const extraMo = simNet - baseNet;
    const extraYr = extraMo * 12;

    const moEl = document.getElementById("whatIfMonthlyGain");
    const yrEl = document.getElementById("whatIfAnnualGain");
    if (moEl) moEl.textContent = `+${formatMoney(Math.max(0, extraMo), this._cur)} / mo`;
    if (yrEl) yrEl.textContent = `+${formatMoney(Math.max(0, extraYr), this._cur)} / yr`;

    this._renderTrajectory(baseNet, simNet, extraYr);
  }

  _renderTrajectory(baseMo, simMo, extraYr) {
    const hostCard = this._cutEl?.closest(".card");
    if (!hostCard) return;
    let box = hostCard.querySelector("#whatIfTrajectory");
    if (!box) {
      box = document.createElement("div");
      box.id = "whatIfTrajectory";
      box.style.cssText = "margin-top:14px;padding:12px 14px;border-radius:14px;border:1px solid var(--border);background:color-mix(in srgb,var(--surface-2) 65%,transparent);";
      hostCard.appendChild(box);
    }

    const W = 380, H = 74, padX = 6, padY = 8;
    const max12 = Math.max(1, simMo * 12, baseMo * 12);
    const pt = (m, val) => {
      const x = padX + (m / 12) * (W - padX * 2);
      const y = H - padY - (val / max12) * (H - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    };

    const basePts = Array.from({ length: 13 }, (_, m) => pt(m, baseMo * m)).join(" ");
    const simPts = Array.from({ length: 13 }, (_, m) => pt(m, simMo * m)).join(" ");
    const areaPts = `${padX},${H - padY} ${simPts} ${W - padX},${H - padY}`;

    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:0.72rem;color:var(--muted);">
        <span style="text-transform:uppercase;letter-spacing:0.12em;font-weight:600;">12-Month Cumulative Reserve</span>
        <span class="mono" style="color:var(--c4);font-weight:600;">${formatMoney(simMo * 12, this._cur)}</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:74px;display:block;overflow:visible;" aria-hidden="true">
        <defs>
          <linearGradient id="wiGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--c1)" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="var(--c1)" stop-opacity="0.02"/>
          </linearGradient>
        </defs>
        <polygon points="${areaPts}" fill="url(#wiGrad)" />
        <polyline points="${basePts}" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5" stroke-dasharray="4 4" />
        <polyline points="${simPts}" fill="none" stroke="var(--c4)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <div style="display:flex;justify-content:space-between;font-size:0.68rem;color:var(--muted);margin-top:4px;">
        <span>Month 1</span>
        <span>Dashed: Baseline · Solid: Projected (+${formatMoney(Math.max(0, extraYr), this._cur)})</span>
        <span>Month 12</span>
      </div>
    `;
  }
}
