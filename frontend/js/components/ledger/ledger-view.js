/**
 * @module components/ledger-view
 * @description Dual Non-Clipping Ledger with Windowed Pagination (50 rows/page), Debounced Filtering, and Full Edit/Delete/Split & Payment Method Badges
 * @exports LedgerView
 */
import { esc } from "../../core/formatters.js";
import { parseIsoDay } from "../../core/finance-math.js";
import { renderExpenseRowsHtml, renderIncomeRowsHtml } from "./ledger-row-templates.js";

const PAGE_SIZE = 50;

/**
 * Paginated, filterable transaction ledger view rendering expense and income rows
 * with inline category badges, quick edit/delete actions, and empty states.
 */
export class LedgerView {
  constructor(bus) {
    this._bus = bus;
    this._tab = "all";
    this._search = "";
    this._category = "ALL";
    this._sort = "newest";
    this._minAmt = 0;
    this._maxAmt = Infinity;
    this._snap = { expenses: [], incomes: [] };
    this._cur = "INR";
    this._expLimit = PAGE_SIZE;
    this._incLimit = PAGE_SIZE;
    this._filterTimer = 0;

    const scheduleFilterRender = () => {
      this._expLimit = PAGE_SIZE;
      this._incLimit = PAGE_SIZE;
      clearTimeout(this._filterTimer);
      this._filterTimer = setTimeout(() => this._renderLists(), 140);
    };

    document.getElementById("ledgerTabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-ltab]");
      if (!btn) return;
      this._tab = btn.dataset.ltab;
      this._expLimit = PAGE_SIZE;
      this._incLimit = PAGE_SIZE;
      document.querySelectorAll("#ledgerTabs [data-ltab]").forEach((b) => b.classList.toggle("active", b === btn));
      this._renderLists();
    });

    document.getElementById("globalSearch")?.addEventListener("input", (e) => {
      this._search = e.target.value.trim().toLowerCase();
      scheduleFilterRender();
    });

    document.getElementById("ledgerSortSelect")?.addEventListener("change", (e) => {
      this._sort = e.target.value;
      this._expLimit = PAGE_SIZE;
      this._incLimit = PAGE_SIZE;
      this._renderLists();
    });
    document.getElementById("minAmtFilter")?.addEventListener("input", (e) => {
      this._minAmt = Number(e.target.value) || 0;
      scheduleFilterRender();
    });
    document.getElementById("maxAmtFilter")?.addEventListener("input", (e) => {
      this._maxAmt = e.target.value ? Number(e.target.value) : Infinity;
      scheduleFilterRender();
    });
    document.getElementById("categoryFilter")?.addEventListener("change", (e) => {
      this._category = e.target.value;
      this._expLimit = PAGE_SIZE;
      this._incLimit = PAGE_SIZE;
      this._renderLists();
    });

    document.getElementById("expenseList")?.addEventListener("click", (e) => {
      const more = e.target.closest("[data-load-more-exp]");
      if (more) {
        this._expLimit += PAGE_SIZE;
        this._renderExpenseSlice();
        return;
      }
      const split = e.target.closest("[data-split-exp]");
      if (split) return this._bus.emit("expense:split", Number(split.dataset.splitExp));
      const edit = e.target.closest("[data-edit-exp]");
      if (edit) return this._bus.emit("expense:edit", Number(edit.dataset.editExp));
      const del = e.target.closest("[data-del-exp]");
      if (del) return this._bus.emit("expense:delete", Number(del.dataset.delExp));
    });

    document.getElementById("incomeList")?.addEventListener("click", (e) => {
      const more = e.target.closest("[data-load-more-inc]");
      if (more) {
        this._incLimit += PAGE_SIZE;
        this._renderIncomeSlice();
        return;
      }
      const edit = e.target.closest("[data-edit-inc]");
      if (edit) return this._bus.emit("income:edit", Number(edit.dataset.editInc));
      const del = e.target.closest("[data-del-inc]");
      if (del) return this._bus.emit("income:delete", Number(del.dataset.delInc));
    });
  }

  render(snapshot, currency = "INR") {
    this._snap = snapshot;
    this._cur = currency;
    this._expLimit = PAGE_SIZE;
    this._incLimit = PAGE_SIZE;

    const catSel = document.getElementById("categoryFilter");
    if (catSel) {
      const cats = new Set(["ALL"]);
      (snapshot.expenses || []).forEach((x) => cats.add((x.categoryName || x.category || "GENERAL").toUpperCase()));
      const curVal = this._category || catSel.value || "ALL";
      catSel.innerHTML = [...cats].map((c) => `<option value="${esc(c)}">${c === "ALL" ? "All Categories" : esc(c)}</option>`).join("");
      const nextVal = cats.has(curVal) ? curVal : "ALL";
      catSel.value = nextVal;
      this._category = nextVal;
    }
    this._renderLists();
  }

  _renderLists() {
    const q = this._search;
    const cat = this._category;
    const exps = (this._snap.expenses || []).filter((x) => {
      const c = (x.categoryName || x.category || "GENERAL").toUpperCase();
      const matchCat = cat === "ALL" || c === cat;
      const matchQ = !q || `${x.description || ""} ${c} ${x.paymentMethod || ""}`.toLowerCase().includes(q);
      const a = Number(x.amount || 0);
      return matchCat && matchQ && a >= this._minAmt && a <= this._maxAmt;
    });
    const sortFn = (a, b) => {
      if (this._sort === "highest") return Number(b.amount || 0) - Number(a.amount || 0);
      if (this._sort === "lowest") return Number(a.amount || 0) - Number(b.amount || 0);
      const da = parseIsoDay(a.expenseDate || a.incomeDate || a.date) || "";
      const db = parseIsoDay(b.expenseDate || b.incomeDate || b.date) || "";
      return this._sort === "oldest" ? da.localeCompare(db) : db.localeCompare(da);
    };
    exps.sort(sortFn);
    const incs = (this._snap.incomes || [])
      .filter((x) => !q || `${x.source || ""} ${x.category || ""}`.toLowerCase().includes(q))
      .sort(sortFn);

    this._filteredExps = exps;
    this._filteredIncs = incs;

    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set("cntAll", String(exps.length + incs.length));
    set("cntExp", String(exps.length));
    set("cntInc", String(incs.length));
    set("colExpCount", `${exps.length} items`);
    set("colIncCount", `${incs.length} items`);

    const dual = document.getElementById("ledgerDual");
    const colE = document.getElementById("colExpenses");
    const colI = document.getElementById("colIncomes");
    if (colE) colE.style.display = this._tab === "incomes" ? "none" : "flex";
    if (colI) colI.style.display = this._tab === "expenses" ? "none" : "flex";
    dual?.classList.toggle("single-col", this._tab !== "all");

    if (this._tab !== "incomes") this._renderExpenseSlice();
    if (this._tab !== "expenses") this._renderIncomeSlice();
  }

  _renderExpenseSlice() {
    const expEl = document.getElementById("expenseList");
    if (!expEl) return;
    const exps = this._filteredExps || [];
    if (!exps.length) {
      expEl.innerHTML = `<p class="plan-sub" style="padding:12px;">No matching expenses.</p>`;
      return;
    }
    const visible = exps.slice(0, this._expLimit);
    expEl.innerHTML = renderExpenseRowsHtml(visible, exps.length - visible.length, this._cur, PAGE_SIZE);
  }

  _renderIncomeSlice() {
    const incEl = document.getElementById("incomeList");
    if (!incEl) return;
    const incs = this._filteredIncs || [];
    if (!incs.length) {
      incEl.innerHTML = `<p class="plan-sub" style="padding:12px;">No matching inflows.</p>`;
      return;
    }
    const visible = incs.slice(0, this._incLimit);
    incEl.innerHTML = renderIncomeRowsHtml(visible, incs.length - visible.length, this._cur, PAGE_SIZE);
  }
}
