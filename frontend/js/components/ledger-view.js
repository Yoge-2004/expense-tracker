/**
 * @module components/ledger-view
 * @description Dual Non-Clipping Ledger with Windowed Pagination (50 rows/page), Debounced Filtering, and Full Edit/Delete/Split & Payment Method Badges
 * @exports LedgerView
 */
import { formatMoney, formatDate, esc } from "../core/formatters.js";
import { kindOfIncome, parseIsoDay } from "../core/finance-math.js";
import { getCategoryMeta, UI_ICONS } from "../core/icons.js";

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
      document.querySelectorAll("#ledgerTabs [data-ltab]").forEach(b => b.classList.toggle("active", b === btn));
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
      (snapshot.expenses || []).forEach(x => cats.add((x.categoryName || x.category || "GENERAL").toUpperCase()));
      const curVal = this._category || catSel.value || "ALL";
      catSel.innerHTML = [...cats].map(c => `<option value="${esc(c)}">${c === "ALL" ? "All Categories" : esc(c)}</option>`).join("");
      const nextVal = cats.has(curVal) ? curVal : "ALL";
      catSel.value = nextVal;
      this._category = nextVal;
    }
    this._renderLists();
  }

  _renderLists() {
    const q = this._search;
    const cat = this._category;
    const exps = (this._snap.expenses || []).filter(x => {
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
    const incs = (this._snap.incomes || []).filter(x => !q || `${x.source || ""} ${x.category || ""}`.toLowerCase().includes(q)).sort(sortFn);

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
    const remaining = exps.length - visible.length;
    const rowsHtml = visible.map((x) => {
      const c = (x.categoryName || x.category || "GENERAL").toUpperCase();
      const meta = getCategoryMeta(c, x.description, false);
      const isRec = x.recurring || x.isRecurring;
      return `
        <div class="tx-row tx-row-exp">
          <div class="tx-left">
            <div class="tx-avatar" style="background:${meta.bg};color:${meta.color};border-color:${meta.color}44;">${meta.icon}</div>
            <div class="tx-info">
              <div class="tx-title">${esc(x.description || "Expense")}</div>
              <div class="tx-meta">
                <span class="tx-flow-pill tx-flow-out">↗ EXPENSE</span>
                <span>${esc(formatDate(x.expenseDate || x.date))}</span>
                <span class="badge" style="background:${meta.bg};color:${meta.color};border-color:${meta.color}44;">${esc(c)}</span>
                ${x.paymentMethod ? `<span class="badge">${esc(x.paymentMethod)}</span>` : ""}
                ${isRec ? `<span class="badge badge-warn">${UI_ICONS.repeat} RECURRING</span>` : ""}
              </div>
            </div>
          </div>
          <div class="tx-right">
            <div class="tx-amt stealth-val" style="color:var(--c3)">-${esc(formatMoney(x.amount, this._cur))}</div>
            <div class="tx-actions">
              <button type="button" class="btn btn-xs" data-split-exp="${esc(x.id)}" title="Split to Loan" aria-label="Split ${esc(x.description || "expense")} to loan">${UI_ICONS.split} Split</button>
              <button type="button" class="btn btn-xs" data-edit-exp="${esc(x.id)}" title="Edit Expense" aria-label="Edit ${esc(x.description || "expense")}">${UI_ICONS.edit}</button>
              <button type="button" class="btn btn-xs btn-danger" data-del-exp="${esc(x.id)}" title="Delete Expense" aria-label="Delete ${esc(x.description || "expense")}">${UI_ICONS.trash}</button>
            </div>
          </div>
        </div>`;
    }).join("");

    const moreHtml = remaining > 0
      ? `<div style="display:flex;justify-content:center;padding:10px 0 4px;">
           <button type="button" class="btn btn-sm" data-load-more-exp="1">Show ${Math.min(PAGE_SIZE, remaining)} more (${remaining} remaining)</button>
         </div>`
      : "";
    expEl.innerHTML = rowsHtml + moreHtml;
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
    const remaining = incs.length - visible.length;
    const rowsHtml = visible.map((x) => {
      const resolvedKind = kindOfIncome(x);
      const isCustody = resolvedKind === "CUSTODY";
      const isReimb = resolvedKind === "REIMBURSEMENT";
      const meta = getCategoryMeta(resolvedKind || x.category, x.source, true);
      const isRec = Boolean(x.recurring || x.isRecurring);
      const kindLabel = isCustody
        ? "SAFEKEEPING · EXCLUDED"
        : isReimb
          ? "REIMBURSEMENT"
          : String(x.kind || x.category || resolvedKind || "").toUpperCase();
      return `
        <div class="tx-row ${isCustody ? "tx-row-custody" : "tx-row-inc"}">
          <div class="tx-left">
            <div class="tx-avatar" style="background:${meta.bg};color:${meta.color};border-color:${meta.color}44;">${meta.icon}</div>
            <div class="tx-info">
              <div class="tx-title">${esc(x.source || x.category || "Income")}</div>
              <div class="tx-meta">
                <span class="tx-flow-pill ${isCustody ? "tx-flow-hold" : "tx-flow-in"}">${isCustody ? "◎ SAFEKEEPING · EXCLUDED" : "↙ INCOME"}</span>
                <span>${esc(formatDate(x.incomeDate || x.date))}</span>
                ${kindLabel && !isCustody ? `<span class="badge" style="background:${meta.bg};color:${meta.color};border-color:${meta.color}44;">${esc(kindLabel)}</span>` : ""}
                ${!isCustody && x.countsTowardMonth ? `<span class="badge">Counts ${esc(x.countsTowardMonth)}</span>` : ""}
                ${isRec && !isCustody && !isReimb ? `<span class="badge badge-warn">${UI_ICONS.repeat} ${esc(x.frequency || "RECURRING")}</span>` : ""}
              </div>
            </div>
          </div>
          <div class="tx-right">
            <div class="tx-amt stealth-val" style="color:${isCustody ? "var(--muted)" : "var(--c2)"}">${isCustody ? "" : "+"}${esc(formatMoney(x.amount, this._cur))}</div>
            <div class="tx-actions">
              <button type="button" class="btn btn-xs" data-edit-inc="${esc(x.id)}" title="Edit Income" aria-label="Edit ${esc(x.source || x.category || "income")}">${UI_ICONS.edit}</button>
              <button type="button" class="btn btn-xs btn-danger" data-del-inc="${esc(x.id)}" title="Delete Income" aria-label="Delete ${esc(x.source || x.category || "income")}">${UI_ICONS.trash}</button>
            </div>
          </div>
        </div>`;
    }).join("");

    const moreHtml = remaining > 0
      ? `<div style="display:flex;justify-content:center;padding:10px 0 4px;">
           <button type="button" class="btn btn-sm" data-load-more-inc="1">Show ${Math.min(PAGE_SIZE, remaining)} more (${remaining} remaining)</button>
         </div>`
      : "";
    incEl.innerHTML = rowsHtml + moreHtml;
  }
}
