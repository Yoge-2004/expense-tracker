/**
 * @module components/money-flow
 * @description Monthly Cash Balance Navigator (v70)
 * @exports MoneyFlow
 */
import { formatMoney, esc } from "../core/formatters.js";
import { earnedTotal, effectiveMonth, netSpent, parseIsoDay } from "../core/finance-math.js";

export class MoneyFlow {
  constructor() {
    const now = new Date();
    this._year = now.getFullYear();
    this._month = now.getMonth();
    this._snap = { expenses: [], incomes: [] };
    this._cur = "INR";

    document.getElementById("mfPrev")?.addEventListener("click", () => {
      if (--this._month < 0) { this._month = 11; this._year--; }
      this.render(this._snap, this._cur);
    });
    document.getElementById("mfNext")?.addEventListener("click", () => {
      if (++this._month > 11) { this._month = 0; this._year++; }
      this.render(this._snap, this._cur);
    });
  }

  render(snapshot, currency = "INR") {
    this._snap = snapshot;
    this._cur = currency;
    const ym = `${this._year}-${String(this._month + 1).padStart(2, "0")}`;
    const label = new Date(this._year, this._month, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const lblEl = document.getElementById("mfMonthLabel");
    if (lblEl) lblEl.textContent = label;

    const monthIncs = (snapshot.incomes || []).filter(x => effectiveMonth(x) === ym);
    const monthExps = (snapshot.expenses || []).filter(x => parseIsoDay(x.expenseDate || x.date).startsWith(ym));
    const inc = earnedTotal(monthIncs);
    const exp = netSpent(monthExps, monthIncs);
    const left = inc - exp;
    const pct = inc > 0 ? Math.min(100, (exp / inc) * 100) : (exp > 0 ? 100 : 0);
    const savedPct = inc > 0 ? Math.max(0, Math.round(((inc - exp) / inc) * 100)) : 0;

    const body = document.getElementById("mfBody");
    if (!body) return;
    if (monthIncs.length === 0 && monthExps.length === 0) {
      body.innerHTML = `<p style="margin:0;color:var(--text-muted);font-size:0.84rem;">No inflows or outflows recorded for ${esc(label)}.</p>`;
      return;
    }
    const valStyle = "white-space:nowrap;font-size:clamp(0.95rem,1.25vw,1.22rem);letter-spacing:-0.02em;";
    body.innerHTML = `
      <div class="mf-grid">
        <div class="mf-box" style="border-top:2px solid var(--c2);"><div class="eyebrow" style="color:var(--c2);">↙ Came In</div><div class="mf-val mono stealth-val" style="${valStyle}color:var(--inflow)">+${esc(formatMoney(inc, currency))}</div></div>
        <div class="mf-box" style="border-top:2px solid var(--c3);"><div class="eyebrow" style="color:var(--c3);">↗ Went Out</div><div class="mf-val mono stealth-val" style="${valStyle}color:var(--outflow)">-${esc(formatMoney(exp, currency))}</div></div>
        <div class="mf-box" style="border-top:2px solid var(--c4);"><div class="eyebrow" style="color:var(--c4);">⇄ Left Over</div><div class="mf-val mono stealth-val" style="${valStyle}color:${left >= 0 ? "var(--primary)" : "var(--outflow)"}">${left >= 0 ? "+" : ""}${esc(formatMoney(left, currency))}</div></div>
      </div>
      <div class="progress-track"><div class="progress-fill ${exp - inc > 0.01 ? "over" : ""}" style="width:${pct.toFixed(1)}%"></div></div>
      <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:var(--muted);margin-top:8px;">
        <span>Outflow utilization: <strong class="mono" style="color:var(--ink);">${pct.toFixed(1)}%</strong></span>
        <span>Monthly retention: <strong class="mono" style="color:var(--c2);">${savedPct}%</strong></span>
      </div>
    `;
  }
}
