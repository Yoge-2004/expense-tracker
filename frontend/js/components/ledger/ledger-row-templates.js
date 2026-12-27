/**
 * @module components/ledger-row-templates
 * @description Pure HTML template builders for expense and income rows in LedgerView.
 */
import { formatMoney, formatDate, esc } from "../../core/formatters.js";
import { kindOfIncome } from "../../core/finance-math.js";
import { getCategoryMeta, UI_ICONS } from "../../core/icons.js";

function loadMoreHtml(attr, remaining, pageSize) {
  if (remaining <= 0) return "";
  return `<div style="display:flex;justify-content:center;padding:10px 0 4px;">
    <button type="button" class="btn btn-sm" ${attr}="1">Show ${Math.min(pageSize, remaining)} more (${remaining} remaining)</button>
  </div>`;
}

export function renderExpenseRowsHtml(visible, remaining, currency, pageSize) {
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
          <div class="tx-amt stealth-val" style="color:var(--c3)">-${esc(formatMoney(x.amount, currency))}</div>
          <div class="tx-actions">
            <button type="button" class="btn btn-xs" data-split-exp="${esc(x.id)}" title="Split to Loan" aria-label="Split ${esc(x.description || "expense")} to loan">${UI_ICONS.split} Split</button>
            <button type="button" class="btn btn-xs" data-edit-exp="${esc(x.id)}" title="Edit Expense" aria-label="Edit ${esc(x.description || "expense")}">${UI_ICONS.edit}</button>
            <button type="button" class="btn btn-xs btn-danger" data-del-exp="${esc(x.id)}" title="Delete Expense" aria-label="Delete ${esc(x.description || "expense")}">${UI_ICONS.trash}</button>
          </div>
        </div>
      </div>`;
  }).join("");

  return rowsHtml + loadMoreHtml("data-load-more-exp", remaining, pageSize);
}

export function renderIncomeRowsHtml(visible, remaining, currency, pageSize) {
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
          <div class="tx-amt stealth-val" style="color:${isCustody ? "var(--muted)" : "var(--c2)"}">${isCustody ? "" : "+"}${esc(formatMoney(x.amount, currency))}</div>
          <div class="tx-actions">
            <button type="button" class="btn btn-xs" data-edit-inc="${esc(x.id)}" title="Edit Income" aria-label="Edit ${esc(x.source || x.category || "income")}">${UI_ICONS.edit}</button>
            <button type="button" class="btn btn-xs btn-danger" data-del-inc="${esc(x.id)}" title="Delete Income" aria-label="Delete ${esc(x.source || x.category || "income")}">${UI_ICONS.trash}</button>
          </div>
        </div>
      </div>`;
  }).join("");

  return rowsHtml + loadMoreHtml("data-load-more-inc", remaining, pageSize);
}
