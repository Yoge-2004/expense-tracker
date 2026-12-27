/**
 * @module components/planning-view
 * @description Full CRUD Budgets, Savings Goals & Peer Loans (+ Metrics)
 * @exports PlanningView
 */
import { formatMoney, formatDate, esc } from "../../core/formatters.js";
import { getCategoryMeta, UI_ICONS } from "../../core/icons.js";

export class PlanningView {
  constructor(bus) {
    this._bus = bus;
    this._loanFilter = "ALL";
    this._snap = { budgets: [], goals: [], loans: [], loanMetrics: null };
    this._cur = "INR";

    document.getElementById("budgetsGrid")?.addEventListener("click", (e) => {
      const del = e.target.closest("[data-del-budget]");
      if (del) this._bus.emit("budget:delete", Number(del.dataset.delBudget));
    });

    document.getElementById("goalsGrid")?.addEventListener("click", (e) => {
      const dep = e.target.closest("[data-deposit-goal]");
      if (dep) return this._bus.emit("goal:deposit-open", Number(dep.dataset.depositGoal));
      const edit = e.target.closest("[data-edit-goal]");
      if (edit) return this._bus.emit("goal:edit", Number(edit.dataset.editGoal));
      const del = e.target.closest("[data-del-goal]");
      if (del) return this._bus.emit("goal:delete", Number(del.dataset.delGoal));
    });

    document.getElementById("loanFilterTabs")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-loan-filter]");
      if (!btn) return;
      this._loanFilter = btn.dataset.loanFilter;
      document.querySelectorAll("#loanFilterTabs [data-loan-filter]").forEach(b => b.classList.toggle("active", b === btn));
      this._renderLoans();
    });

    document.getElementById("loansGrid")?.addEventListener("click", (e) => {
      const set = e.target.closest("[data-settle-loan]");
      if (set) return this._bus.emit("loan:settle", Number(set.dataset.settleLoan));
      const edit = e.target.closest("[data-edit-loan]");
      if (edit) return this._bus.emit("loan:edit", Number(edit.dataset.editLoan));
      const del = e.target.closest("[data-del-loan]");
      if (del) return this._bus.emit("loan:delete", Number(del.dataset.delLoan));
    });
  }

  render(snapshot, currency = "INR") {
    this._snap = snapshot;
    this._cur = currency;

    const bg = document.getElementById("budgetsGrid");
    if (bg) {
      const list = snapshot.budgets || [];
      bg.innerHTML = list.length ? list.map(b => {
        const cat = (b.categoryName || b.category || "GENERAL").toUpperCase();
        const meta = getCategoryMeta(cat);
        const limit = Number(b.limit ?? b.monthlyLimit ?? b.limitAmount ?? 0);
        const spent = Number(b.spentAmount || b.spent || 0);
        const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
        const over = limit > 0 && spent - limit > 0.01;
        return `
          <div class="plan-card" style="border-top:2px solid ${over ? "var(--c3)" : meta.color};">
            <div class="plan-top">
              <div style="display:flex;align-items:center;gap:9px;">
                <span class="tx-avatar" style="width:32px;height:32px;background:${meta.bg};color:${meta.color};border-color:${meta.color}44;">${meta.icon}</span>
                <span class="plan-title">${esc(cat)}</span>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <span class="badge ${over ? "badge-outflow" : ""}">${pct}%</span>
                <button type="button" class="btn btn-xs btn-danger" data-del-budget="${esc(b.budgetId ?? b.id)}" title="Delete Budget" aria-label="Delete ${esc(cat)} budget">${UI_ICONS.trash}</button>
              </div>
            </div>
            <div class="progress-track"><div class="progress-fill ${over ? "over" : ""}" style="width:${pct}%;${over ? "" : `background:${meta.color};`}"></div></div>
            <div class="plan-sub mono stealth-val">${esc(formatMoney(spent, currency))} of ${esc(formatMoney(limit, currency))}</div>
          </div>`;
      }).join("") : `<p class="plan-sub">No monthly category limits configured yet.</p>`;
    }

    const gg = document.getElementById("goalsGrid");
    if (gg) {
      const list = snapshot.goals || [];
      gg.innerHTML = list.length ? list.map((g, i) => {
        const cur = Number(g.currentAmount || 0);
        const tgt = Number(g.targetAmount || 0);
        const pct = tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 0;
        const col = ["var(--c1)", "var(--c2)", "var(--c4)", "var(--c5)"][i % 4];
        return `
          <div class="plan-card" style="border-top:2px solid ${col};">
            <div class="plan-top">
              <div style="display:flex;align-items:center;gap:9px;">
                <span class="tx-avatar" style="width:32px;height:32px;color:${col};">${UI_ICONS.target}</span>
                <div>
                  <span class="plan-title">${esc(g.name || "Goal")}</span>
                  ${g.targetDate ? `<div class="plan-sub">Target: ${esc(formatDate(g.targetDate))}</div>` : ""}
                </div>
              </div>
              <span class="badge">${pct}%</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${col};"></div></div>
            <div class="plan-top">
              <span class="plan-sub mono stealth-val">${esc(formatMoney(cur, currency))} / ${esc(formatMoney(tgt, currency))}</span>
              <div style="display:flex;gap:5px;">
                <button type="button" class="btn btn-xs" data-deposit-goal="${esc(g.id)}" aria-label="Deposit to ${esc(g.name || "goal")}">${UI_ICONS.deposit} Deposit</button>
                <button type="button" class="btn btn-xs" data-edit-goal="${esc(g.id)}" title="Edit Goal" aria-label="Edit ${esc(g.name || "goal")}">${UI_ICONS.edit}</button>
                <button type="button" class="btn btn-xs btn-danger" data-del-goal="${esc(g.id)}" title="Delete Goal" aria-label="Delete ${esc(g.name || "goal")}">${UI_ICONS.trash}</button>
              </div>
            </div>
          </div>`;
      }).join("") : `<p class="plan-sub">Create a savings goal to track milestones.</p>`;
    }

    // Loan Metrics Bar
    const lm = document.getElementById("loanMetricsBar");
    if (lm) {
      const loans = snapshot.loans || [];
      const isSettled = l => l.isSettled === true || String(l.status || "").toUpperCase() === "SETTLED";
      const pendingLent = loans.filter(l => String(l.type || "").toUpperCase() === "LENT" && !isSettled(l)).reduce((s, l) => s + Number(l.amount || 0), 0);
      const pendingBor  = loans.filter(l => String(l.type || "").toUpperCase() === "BORROWED" && !isSettled(l)).reduce((s, l) => s + Number(l.amount || 0), 0);
      const net = pendingLent - pendingBor;
      lm.innerHTML = `
        <span class="badge badge-inflow">Owed to You: <span class="mono stealth-val">${esc(formatMoney(pendingLent, currency))}</span></span>
        <span class="badge badge-outflow">You Owe: <span class="mono stealth-val">${esc(formatMoney(pendingBor, currency))}</span></span>
        <span class="badge badge-warn">Net Position: <span class="mono stealth-val">${net >= 0 ? "+" : ""}${esc(formatMoney(net, currency))}</span></span>
      `;
    }

    this._renderLoans();
  }

  _renderLoans() {
    const lg = document.getElementById("loansGrid");
    if (!lg) return;
    const list = (this._snap.loans || []).filter(l => {
      if (this._loanFilter === "ALL") return true;
      if (this._loanFilter === "PENDING") return !(l.isSettled === true || String(l.status || "").toUpperCase() === "SETTLED");
      return String(l.type || "").toUpperCase() === this._loanFilter;
    });
    lg.innerHTML = list.length ? list.map(l => {
      const settled = (l.isSettled === true || String(l.status || "").toUpperCase() === "SETTLED");
      const lent = String(l.type || "LENT").toUpperCase() === "LENT";
      return `
        <div class="plan-card" style="border-top:2px solid ${lent ? "var(--c2)" : "var(--c3)"};">
          <div class="plan-top">
            <div style="display:flex;align-items:center;gap:9px;">
              <span class="tx-avatar" style="width:32px;height:32px;color:${lent ? "var(--c2)" : "var(--c3)"};">${UI_ICONS.handshake}</span>
              <span class="plan-title">${esc(l.counterparty || l.personName || "Peer")}</span>
            </div>
            <span class="badge ${lent ? "badge-inflow" : "badge-outflow"}">${esc(l.type || "LENT")}</span>
          </div>
          <div class="mono stealth-val" style="font-size:1.05rem;font-weight:700;">${esc(formatMoney(l.amount, this._cur))}</div>
          <div class="plan-top">
            <span class="plan-sub">${esc(l.notes || l.description || l.note || (settled ? "Settled" : "Pending"))}</span>
            <div style="display:flex;gap:5px;">
              ${settled ? `<span class="badge badge-sec">${UI_ICONS.check} Settled</span>` : `<button type="button" class="btn btn-xs" data-settle-loan="${esc(l.id)}" aria-label="Settle loan with ${esc(l.counterparty || l.personName || "peer")}">${UI_ICONS.check} Settle</button>`}
              <button type="button" class="btn btn-xs" data-edit-loan="${esc(l.id)}" title="Edit Loan" aria-label="Edit loan with ${esc(l.counterparty || l.personName || "peer")}">${UI_ICONS.edit}</button>
              <button type="button" class="btn btn-xs btn-danger" data-del-loan="${esc(l.id)}" title="Delete Loan" aria-label="Delete loan with ${esc(l.counterparty || l.personName || "peer")}">${UI_ICONS.trash}</button>
            </div>
          </div>
        </div>`;
    }).join("") : `<p class="plan-sub">No peer loans in this filter.</p>`;
  }
}
