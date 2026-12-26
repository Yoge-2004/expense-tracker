/**
 * @module components/calculator-widget
 * @description Quick Calculator + Instant Bill Splitter + FX Converter
 * @exports CalculatorWidget
 */
const FX_TO_INR = { INR: 1, USD: 84.5, EUR: 91.2, GBP: 107.4, AED: 23.0, SGD: 63.2, CAD: 60.8, AUD: 55.4, JPY: 0.56 };

function evalArithmetic(expr) {
  const src = String(expr || "").replace(/\s+/g, "");
  if (!src) return 0;
  let i = 0;
  const parseExpr = () => {
    let val = parseTerm();
    while (src[i] === "+" || src[i] === "-") {
      const op = src[i++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  };
  const parseTerm = () => {
    let val = parseFactor();
    while (src[i] === "*" || src[i] === "/") {
      const op = src[i++];
      const rhs = parseFactor();
      val = op === "*" ? val * rhs : val / rhs;
    }
    return val;
  };
  const parseFactor = () => {
    if (src[i] === "+") { i++; return parseFactor(); }
    if (src[i] === "-") { i++; return -parseFactor(); }
    if (src[i] === "(") {
      i++;
      const val = parseExpr();
      if (src[i] !== ")") throw new Error("Unbalanced parenthesis");
      i++;
      return val;
    }
    const start = i;
    let hasDot = false;
    while (i < src.length && (/[0-9]/.test(src[i]) || (src[i] === "." && !hasDot))) {
      if (src[i] === ".") hasDot = true;
      i++;
    }
    if (i === start) throw new Error("Invalid expression");
    return Number.parseFloat(src.slice(start, i));
  };
  const result = parseExpr();
  if (i !== src.length || !Number.isFinite(result)) throw new Error("Invalid expression");
  return result;
}

/**
 * Floating, draggable financial calculator widget supporting keyboard input,
 * expression evaluation, and direct insertion of computed totals into expense/income forms.
 */
export class CalculatorWidget {
  constructor(bus) {
    this._bus = bus;
    this._buf = "";
    this._split = 1;
    this._rawResult = 0;
    this._pop = document.getElementById("calcPopover");
    this._exprEl = document.getElementById("calcExpr");
    this._valEl = document.getElementById("calcVal");

    const fab = document.getElementById("calcFab");
    const setOpen = (open) => {
      this._pop?.classList.toggle("open", open);
      fab?.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) this._pop?.querySelector("#calcClose")?.focus();
    };
    fab?.addEventListener("click", () => setOpen(!this._pop?.classList.contains("open")));
    document.getElementById("calcClose")?.addEventListener("click", () => { setOpen(false); fab?.focus(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && this._pop?.classList.contains("open") && !document.querySelector("dialog[open]")) { setOpen(false); fab?.focus(); }
    });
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
          const res = evalArithmetic(this._buf);
          if (Number.isFinite(res)) this._rawResult = res;
        } catch {}
      }
      this._displayVal();
    });
    document.getElementById("calcFxBtn")?.addEventListener("click", () => {
      const from = document.getElementById("calcFxFrom")?.value || "USD";
      const to = document.getElementById("calcFxTo")?.value || "INR";
      const cur = Number.parseFloat(this._valEl.textContent) || Number.parseFloat(this._buf) || 0;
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
      const v = Number.parseFloat(this._valEl.textContent);
      if (!Number.isNaN(v) && v > 0) {
        this._pop?.classList.remove("open");
        this._bus.emit("calculator:use", v);
      }
      return;
    }
    if (k === "=") {
      try {
        this._rawResult = evalArithmetic(this._buf);
        this._displayVal();
      } catch { if (this._valEl) this._valEl.textContent = "Error"; }
      return;
    }
    this._buf += k;
    this._exprEl.textContent = this._buf;
  }
}
