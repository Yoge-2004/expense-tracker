/**
 * @module components/calculator-widget
 * @description Quick Calculator + Instant Bill Splitter + FX Converter
 * @exports CalculatorWidget
 */
const FX_TO_INR = { INR: 1, USD: 84.5, EUR: 91.2, GBP: 107.4, AED: 23.0, SGD: 63.2, CAD: 60.8, AUD: 55.4, JPY: 0.56 };

export class CalculatorWidget {
  constructor(bus) {
    this._bus = bus;
    this._buf = "";
    this._split = 1;
    this._rawResult = 0;
    this._pop = document.getElementById("calcPopover");
    this._exprEl = document.getElementById("calcExpr");
    this._valEl = document.getElementById("calcVal");

    document.getElementById("calcFab")?.addEventListener("click", () => this._pop?.classList.toggle("open"));
    document.getElementById("calcClose")?.addEventListener("click", () => this._pop?.classList.remove("open"));
    document.getElementById("calcKeys")?.addEventListener("click", (e) => {
      const k = e.target.closest("[data-k]")?.dataset.k;
      if (k) this._handleKey(k);
    });
    document.getElementById("calcSplits")?.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-split]");
      if (!chip) return;
      this._split = Number(chip.dataset.split) || 1;
      document.querySelectorAll("#calcSplits [data-split]").forEach(b => b.classList.toggle("active", b === chip));
      if (this._buf) {
        try {
          const safe = this._buf.replace(/[^0-9+\-*/.() ]/g, "");
          const res = Function(`"use strict"; return (${safe || 0})`)();
          if (Number.isFinite(res)) this._rawResult = res;
        } catch {}
      }
      this._displayVal();
    });
    document.getElementById("calcFxBtn")?.addEventListener("click", () => {
      const from = document.getElementById("calcFxFrom")?.value || "USD";
      const to = document.getElementById("calcFxTo")?.value || "INR";
      const cur = parseFloat(this._valEl.textContent) || parseFloat(this._buf) || 0;
      if (!cur) return;
      const converted = (cur * (FX_TO_INR[from] || 1)) / (FX_TO_INR[to] || 1);
      this._rawResult = converted;
      this._buf = String(Number(converted.toFixed(2)));
      this._exprEl.textContent = `${cur} ${from} → ${to}`;
      this._displayVal();
    });
  }

  _displayVal() {
    const v = this._rawResult / this._split;
    this._valEl.textContent = Number.isFinite(v) ? Number(v.toFixed(2)) : "0";
  }

  _handleKey(k) {
    if (k === "C") { this._buf = ""; this._rawResult = 0; this._exprEl.textContent = "0"; this._valEl.textContent = "0"; return; }
    if (k === "BS") { this._buf = this._buf.slice(0, -1); this._exprEl.textContent = this._buf || "0"; return; }
    if (k === "USE") {
      const v = parseFloat(this._valEl.textContent);
      if (!Number.isNaN(v) && v > 0) {
        this._pop?.classList.remove("open");
        this._bus.emit("calculator:use", v);
      }
      return;
    }
    if (k === "=") {
      try {
        const safe = this._buf.replace(/[^0-9+\-*/.() ]/g, "");
        const res = Function(`"use strict"; return (${safe || 0})`)();
        this._rawResult = Number.isFinite(res) ? res : 0;
        this._displayVal();
      } catch { this._valEl.textContent = "Error"; }
      return;
    }
    this._buf += k;
    this._exprEl.textContent = this._buf;
  }
}
