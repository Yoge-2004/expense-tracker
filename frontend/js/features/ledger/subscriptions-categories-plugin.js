/**
 * @module features/subscriptions-categories-plugin
 * @description Owns the Recurring Subscriptions and Categories management modals plus category select synchronization.
 * @exports initSubscriptionsAndCategories
 */

import { dedupeCategories } from "../../core/category-utils.js";
import { canonicalCategoryKey } from "../../services/finance-service.js";

/**
 * Registers subscription and category modal renderers and mutation handlers.
 *
 * @param {object} deps
 * @param {object} deps.finance FinanceService instance
 * @param {object} deps.bus EventBus instance
 * @param {object} deps.modal ModalManager instance
 * @param {object} deps.session SessionStore instance
 * @param {object} deps.toast ToastService instance
 * @param {Function} deps.getSnapshot Snapshot getter
 * @param {Function} deps.setFieldValue Form field setter helper
 * @param {Function} deps.formatMoney Currency formatter
 * @param {Function} deps.todayISO Local ISO date helper
 * @param {Function} deps.esc HTML escaper
 * @param {Function} deps.refreshData Data reloader
 */
export function initSubscriptionsAndCategories({
  finance,
  bus,
  modal,
  session,
  toast,
  getSnapshot,
  setFieldValue,
  formatMoney,
  todayISO,
  esc,
  refreshData,
}) {
  function syncCategorySelects() {
    const cats = dedupeCategories(getSnapshot().categories || []);
    const opts = cats.length
      ? cats.map((c) => `<option value="${c.id}" data-name="${esc(String(c.name || "").trim().toUpperCase())}">${esc(String(c.name).trim())}</option>`).join("")
      : `<option value="1" data-name="FOOD">FOOD</option>`;
    ["expCategory", "budCategory"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        const prev = el.value;
        el.innerHTML = opts;
        if (prev) el.value = prev;
      }
    });
    const reimb = document.getElementById("incReimbCat");
    if (reimb) reimb.innerHTML = `<option value="">None</option>` + opts;
  }

  function renderSubscriptionsModal() {
    const el = document.getElementById("subsList");
    if (!el) return;
    const snap = getSnapshot();
    const hasRealSubs = (snap.recurring || []).length > 0;
    const list = hasRealSubs ? snap.recurring : snap.expenses.filter((x) => x.recurring || x.isRecurring);
    el.innerHTML = list.length ? list.map((r) => `
      <div class="tx-row" style="min-height:58px;">
        <div>
          <strong>${esc(r.description || "Subscription")}</strong>
          <div class="plan-sub">${esc(r.frequency || "MONTHLY")}${r.nextDueDate ? ` · Next ${esc(String(r.nextDueDate).slice(0, 10))}` : ""}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <span class="mono">${esc(formatMoney(r.amount, session.currency))}</span>
          ${hasRealSubs
            ? `<button type="button" class="btn btn-xs" data-edit-sub="${esc(r.id)}" title="Edit Subscription" aria-label="Edit ${esc(r.description || "subscription")}">&#9998;</button>
               <button type="button" class="btn btn-xs btn-danger" data-del-sub="${esc(r.id)}" title="Cancel Subscription" aria-label="Cancel ${esc(r.description || "subscription")}">&times;</button>`
            : `<button type="button" class="btn btn-xs" data-edit-rec-exp="${esc(r.id)}" title="Edit Expense" aria-label="Edit ${esc(r.description || "recurring expense")}">&#9998;</button>`}
        </div>
      </div>`).join("") : `<p class="plan-sub">No active recurring subscriptions.</p>`;
  }

  function renderCategoriesModal() {
    const el = document.getElementById("categoriesList");
    if (!el) return;
    const cats = dedupeCategories(getSnapshot().categories || []);
    el.innerHTML = cats.map((c) => `<span class="badge" style="gap:8px;padding:6px 11px;">${esc(c.name)}<button type="button" style="background:none;border:0;color:inherit;cursor:pointer;padding:0;" data-del-cat="${esc(c.id)}" aria-label="Delete category ${esc(c.name)}">&times;</button></span>`).join("") || `<p class="plan-sub">Default categories active.</p>`;
  }

  document.getElementById("subsList")?.addEventListener("click", async (e) => {
    const editSub = e.target.closest("[data-edit-sub]");
    if (editSub) {
      const item = (getSnapshot().recurring || []).find((r) => String(r.id) === editSub.dataset.editSub);
      if (!item) return;
      setFieldValue("subEditId", String(item.id));
      setFieldValue("subDesc", item.description || "");
      setFieldValue("subAmt", String(item.amount || ""));
      setFieldValue("subFreq", (item.frequency || "MONTHLY").toUpperCase(), true);
      const btn = document.getElementById("subSubmitBtn");
      if (btn) btn.textContent = "Update";
      return;
    }
    const editExp = e.target.closest("[data-edit-rec-exp]");
    if (editExp) {
      modal.close("subsModal");
      bus.emit("expense:edit", Number(editExp.dataset.editRecExp));
      return;
    }
    const d = e.target.closest("[data-del-sub]");
    if (d) {
      try {
        await finance.deleteRecurring(d.dataset.delSub);
        toast.show("Subscription cancelled");
        refreshData(["recurring"]);
      } catch (err) {
        toast.error(err.message);
      }
    }
  });

  document.getElementById("newSubForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const editId = document.getElementById("subEditId")?.value;
      const desc = document.getElementById("subDesc").value.trim();
      const amt = Number(document.getElementById("subAmt").value);
      const freq = document.getElementById("subFreq")?.value || "MONTHLY";
      if (editId) {
        await finance.updateRecurring(editId, { description: desc, amount: amt, frequency: freq });
        toast.show("Subscription updated");
      } else {
        const firstCatId = getSnapshot().categories?.[0]?.id || 1;
        await finance.createRecurring({
          description: desc,
          amount: amt,
          expenseDate: todayISO(),
          categoryId: firstCatId,
          frequency: freq,
          isRecurring: true,
        });
        toast.show("Recurring subscription added");
      }
      e.target.reset();
      setFieldValue("subEditId", "");
      setFieldValue("subFreq", "MONTHLY", true);
      const btn = document.getElementById("subSubmitBtn");
      if (btn) btn.textContent = "Add";
      refreshData(["recurring"]);
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("newCategoryForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nm = document.getElementById("newCatName").value.trim();
    if (!nm) return;
    const alreadyExists = dedupeCategories(getSnapshot().categories || []).some(
      (c) => canonicalCategoryKey(c.name) === canonicalCategoryKey(nm),
    );
    if (alreadyExists) {
      toast.error(`Category "${nm}" already exists`);
      return;
    }
    try {
      await finance.createCategory(nm.toUpperCase());
      document.getElementById("newCatName").value = "";
      toast.show("Category added");
      refreshData(["categories"]);
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("categoriesList")?.addEventListener("click", async (e) => {
    const d = e.target.closest("[data-del-cat]");
    if (!d) return;
    try {
      await finance.deleteCategory(d.dataset.delCat);
      toast.show("Deleted");
      refreshData(["categories"]);
    } catch (err) {
      toast.error(err.message);
    }
  });

  return { syncCategorySelects, renderSubscriptionsModal, renderCategoriesModal };
}
