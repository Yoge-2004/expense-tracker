/**
 * @module components/slicers-bar
 * @description Executive Multi-Condition Cross-Filtering Slicers for Expenses & Incomes Supports Horizon, Commitment, Flow, Date Range, Amount Range, Category, Payment Method, Sort Order, Weekend Only, Large Spends & With Notes.
 * @exports SlicersBar
 */
import { esc } from "../../core/formatters.js";
import { effectiveMonth, parseIsoDay } from "../../core/finance-math.js";

export class SlicersBar {
  constructor(bus) {
    this._bus = bus;
    this.state = this._defaultState();
    this._catListKey = "";
    const bar = document.getElementById("slicersBar");
    if (!bar) return;

    bar.querySelectorAll(".slicer-pill[data-dim], .slicer-pill[data-flag]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.classList.contains("active")));
    });
    this._mountAdvancedControls(bar);

    bar.addEventListener("click", (e) => {
      const reset = e.target.closest("[data-reset-slicers]");
      if (reset) {
        this.state = this._defaultState();
        bar.querySelectorAll(".slicer-pill[data-dim]").forEach(b => {
          b.classList.toggle("active", b.dataset.val === "all");
          b.setAttribute("aria-pressed", String(b.dataset.val === "all"));
        });
        bar.querySelectorAll(".slicer-pill[data-flag]").forEach(b => {
          b.classList.remove("active");
          b.setAttribute("aria-pressed", "false");
        });
        ["fltFromDate", "fltToDate", "fltMinAmt", "fltMaxAmt"].forEach(id => {
          const el = document.getElementById(id); if (el) el.value = "";
        });
        ["fltCategory", "fltPayMethod"].forEach(id => {
          const el = document.getElementById(id); if (el) el.value = "ALL";
        });
        const sortEl = document.getElementById("fltSort");
        if (sortEl) sortEl.value = "date_desc";
        this._bus.emit("slicers:changed", { ...this.state, changed: "reset" });
        return;
      }

      const pill = e.target.closest(".slicer-pill[data-dim]");
      if (pill) {
        const dim = pill.dataset.dim;
        this.state[dim] = pill.dataset.val;
        bar.querySelectorAll(`.slicer-pill[data-dim="${dim}"]`).forEach(b => {
          b.classList.toggle("active", b === pill);
          b.setAttribute("aria-pressed", String(b === pill));
        });
        this._bus.emit("slicers:changed", { ...this.state, changed: dim });
        return;
      }

      const flag = e.target.closest(".slicer-pill[data-flag]");
      if (flag) {
        const key = flag.dataset.flag;
        this.state[key] = !this.state[key];
        flag.classList.toggle("active", this.state[key]);
        flag.setAttribute("aria-pressed", String(this.state[key]));
        this._bus.emit("slicers:changed", { ...this.state, changed: key });
      }
    });
  }

  _defaultState() {
    return {
      horizon: "all",
      commitment: "all",
      flow: "all",
      fromDate: "",
      toDate: "",
      minAmt: "",
      maxAmt: "",
      category: "ALL",
      payMethod: "ALL",
      sort: "date_desc",
      largeOnly: false,
      weekendOnly: false,
      withNotes: false
    };
  }

  _mountAdvancedControls(bar) {
    if (bar.querySelector("#advFilterRow")) return;
    const wrap = document.createElement("div");
    wrap.id = "advFilterRow";
    wrap.style.cssText = "margin-top:14px;padding-top:14px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:10px;";
    wrap.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px;align-items:end;">
        <div><label class="eyebrow" for="fltFromDate" style="display:block;margin-bottom:4px;">From Date</label><input id="fltFromDate" class="input" type="date" style="width:100%;min-width:0;padding:6px 10px;font-size:0.78rem;" /></div>
        <div><label class="eyebrow" for="fltToDate" style="display:block;margin-bottom:4px;">To Date</label><input id="fltToDate" class="input" type="date" style="width:100%;min-width:0;padding:6px 10px;font-size:0.78rem;" /></div>
        <div><label class="eyebrow" for="fltMinAmt" style="display:block;margin-bottom:4px;">Min Amount</label><input id="fltMinAmt" class="input mono" type="number" min="0" step="any" placeholder="0" style="padding:6px 10px;font-size:0.78rem;" /></div>
        <div><label class="eyebrow" for="fltMaxAmt" style="display:block;margin-bottom:4px;">Max Amount</label><input id="fltMaxAmt" class="input mono" type="number" min="0" step="any" placeholder="Any" style="padding:6px 10px;font-size:0.78rem;" /></div>
        <div><label class="eyebrow" for="fltCategory" style="display:block;margin-bottom:4px;">Category</label><select id="fltCategory" class="select" style="padding:6px 10px;font-size:0.78rem;"><option value="ALL">All Categories</option></select></div>
        <div><label class="eyebrow" for="fltPayMethod" style="display:block;margin-bottom:4px;">Payment</label>
          <select id="fltPayMethod" class="select" style="padding:6px 10px;font-size:0.78rem;">
            <option value="ALL">All Methods</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="CASH">Cash</option>
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="NET_BANKING">Net Banking</option>
          </select>
        </div>
        <div><label class="eyebrow" for="fltSort" style="display:block;margin-bottom:4px;">Sort By</label>
          <select id="fltSort" class="select" style="padding:6px 10px;font-size:0.78rem;">
            <option value="date_desc">Newest First</option>
            <option value="date_asc">Oldest First</option>
            <option value="amt_desc">Highest Amount</option>
            <option value="amt_asc">Lowest Amount</option>
            <option value="cat_asc">Category A–Z</option>
          </select>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="slicer-pills">
          <button type="button" class="slicer-pill" data-flag="largeOnly">Large (&ge; 5,000)</button>
          <button type="button" class="slicer-pill" data-flag="weekendOnly">Weekend Only</button>
          <button type="button" class="slicer-pill" data-flag="withNotes">With Notes</button>
        </div>
        <span id="slicerMatchSummary" class="badge badge-sec mono" style="font-size:0.72rem;">All records active</span>
      </div>
    `;
    bar.appendChild(wrap);

    const bind = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const ev = el.tagName === "SELECT" || el.type === "date" ? "change" : "input";
      el.addEventListener(ev, () => {
        this.state[key] = el.value;
        this._bus.emit("slicers:changed", { ...this.state, changed: key });
      });
    };
    bind("fltFromDate", "fromDate");
    bind("fltToDate", "toDate");
    bind("fltMinAmt", "minAmt");
    bind("fltMaxAmt", "maxAmt");
    bind("fltCategory", "category");
    bind("fltPayMethod", "payMethod");
    bind("fltSort", "sort");
  }

  _syncCategoryOptions(snapshot) {
    const sel = document.getElementById("fltCategory");
    if (!sel) return;
    const cats = new Set();
    (snapshot.expenses || []).forEach(x => { const c = (x.categoryName || x.category || "").trim(); if (c) cats.add(c.toUpperCase()); });
    (snapshot.incomes || []).forEach(x => { const c = (x.category || x.kind || "").trim(); if (c) cats.add(c.toUpperCase()); });
    const sorted = Array.from(cats).sort((a, b) => a.localeCompare(b));
    const key = sorted.join("|");
    if (key === this._catListKey) return;
    this._catListKey = key;
    const cur = this.state.category || "ALL";
    const nextVal = sorted.includes(cur) ? cur : "ALL";
    sel.innerHTML = `<option value="ALL">All Categories</option>` + sorted.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join("");
    sel.value = nextVal;
    this.state.category = nextVal;
  }

  apply(snapshot) {
    this._syncCategoryOptions(snapshot);
    const now = new Date();
    const st = this.state;
    const minA = st.minAmt !== "" ? Number(st.minAmt) : null;
    const maxA = st.maxAmt !== "" ? Number(st.maxAmt) : null;

    const matchCommon = (iso, amt, cat, pay, desc, isRec, skipHorizon = false) => {
      const ds = parseIsoDay(iso);
      if (!skipHorizon && st.horizon !== "all" && ds) {
        const d = new Date(ds + "T00:00:00");
        if (!Number.isNaN(d.getTime())) {
          const diffDays = (now - d) / 86400000;
          if (st.horizon === "month" && !(d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth())) return false;
          if (st.horizon === "30d" && diffDays > 30) return false;
          if (st.horizon === "7d" && diffDays > 7) return false;
          if (st.horizon === "ytd" && d.getFullYear() !== now.getFullYear()) return false;
        }
      }
      if (st.fromDate && (!ds || ds < st.fromDate)) return false;
      if (st.toDate && (!ds || ds > st.toDate)) return false;
      if (minA !== null && !Number.isNaN(minA) && amt < minA) return false;
      if (maxA !== null && !Number.isNaN(maxA) && amt > maxA) return false;
      if (st.largeOnly && amt < 5000) return false;
      if (st.weekendOnly && !ds) return false;
      if (st.weekendOnly && ds) {
        const dow = new Date(ds + "T00:00:00").getDay();
        if (dow !== 0 && dow !== 6) return false;
      }
      if (st.withNotes && !String(desc || "").trim()) return false;
      if (st.category !== "ALL" && String(cat || "").trim().toUpperCase() !== st.category) return false;
      if (st.payMethod !== "ALL" && String(pay || "").toUpperCase().replace(/\s+/g, "_") !== st.payMethod) return false;
      if (st.commitment === "onetime" && isRec) return false;
      if (st.commitment === "recurring" && !isRec) return false;
      return true;
    };

    const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    let expenses = (snapshot.expenses || []).filter(x =>
      matchCommon(x.expenseDate || x.date, Number(x.amount || 0), x.categoryName || x.category, x.paymentMethod || "", x.description || x.notes, Boolean(x.recurring || x.isRecurring))
    );
    let incomes = (snapshot.incomes || []).filter(x => {
      const effYm = effectiveMonth(x);
      if (st.horizon === "month" && x.countsTowardMonth) {
        if (effYm !== currentYm) return false;
        return matchCommon(x.incomeDate || x.date, Number(x.amount || 0), x.category || x.kind || "", "", x.description || x.source, Boolean(x.recurring || x.isRecurring), true);
      }
      return matchCommon(x.incomeDate || x.date, Number(x.amount || 0), x.category || x.kind || "", "", x.description || x.source, Boolean(x.recurring || x.isRecurring));
    });
    let recurring = (snapshot.recurring || []).filter(x => {
      if (st.commitment === "onetime" || st.flow === "inflows") return false;
      const amt = Number(x.amount || 0);
      if (minA !== null && !Number.isNaN(minA) && amt < minA) return false;
      if (maxA !== null && !Number.isNaN(maxA) && amt > maxA) return false;
      if (st.largeOnly && amt < 5000) return false;
      if (st.withNotes && !String(x.description || "").trim()) return false;
      const cat = String(x.categoryName || x.category || "").trim().toUpperCase();
      if (st.category !== "ALL" && cat !== st.category) return false;
      return true;
    });

    if (st.flow === "outflows") incomes = [];
    if (st.flow === "inflows") expenses = [];

    const sortList = (arr, dateKey, catKey) => {
      const copy = [...arr];
      copy.sort((a, b) => {
        const da = parseIsoDay(a[dateKey] || a.date) || "";
        const db = parseIsoDay(b[dateKey] || b.date) || "";
        const aa = Number(a.amount || 0);
        const ab = Number(b.amount || 0);
        if (st.sort === "date_asc") return da.localeCompare(db);
        if (st.sort === "amt_desc") return ab - aa;
        if (st.sort === "amt_asc") return aa - ab;
        if (st.sort === "cat_asc") return String(a[catKey] || a.category || "").localeCompare(String(b[catKey] || b.category || ""));
        return db.localeCompare(da);
      });
      return copy;
    };

    expenses = sortList(expenses, "expenseDate", "categoryName");
    incomes = sortList(incomes, "incomeDate", "category");

    const sumEl = document.getElementById("slicerMatchSummary");
    if (sumEl) sumEl.textContent = `Showing ${expenses.length} exp · ${incomes.length} inc`;

    return { ...snapshot, expenses, incomes, recurring };
  }
}
