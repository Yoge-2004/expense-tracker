/**
 * @module features/planning-crud-plugin
 * @description Owns create/edit/delete/settle/deposit handlers for incomes, budgets, savings goals, and peer loans.
 * @exports initPlanningCrud
 */

/**
 * Wires planning & inflow modal forms and event-bus actions.
 *
 * @param {object} deps
 * @param {object} deps.finance FinanceService instance
 * @param {object} deps.bus EventBus instance
 * @param {object} deps.modal ModalManager instance
 * @param {object} deps.toast ToastService instance
 * @param {object} deps.soundFx SoundFx instance
 * @param {Function} deps.getSnapshot Snapshot getter
 * @param {Function} deps.setFieldValue Form field setter helper
 * @param {Function} deps.resetIncomeModal Income modal reset helper
 * @param {Function} deps.kindOfIncome Income kind classifier
 * @param {Function} deps.todayISO Local ISO date helper
 * @param {Function} deps.burstConfetti Celebration burst helper
 * @param {Function} deps.refreshData Data reloader
 */
export function initPlanningCrud({
  finance,
  bus,
  modal,
  toast,
  soundFx,
  getSnapshot,
  setFieldValue,
  resetIncomeModal,
  kindOfIncome,
  todayISO,
  burstConfetti,
  refreshData,
}) {
  const val = (id) => document.getElementById(id)?.value;

  document.getElementById("incomeForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const incId = val("incId");
      const kind = val("incKind") || "SALARY";
      const isReimb = kind === "REIMBURSEMENT";
      const isCustody = kind === "CUSTODY";
      const isRec = !isReimb && !isCustody && val("incRecurring") === "true";
      const freq = isRec ? (val("incFrequency") || "MONTHLY") : null;
      const rawInt = Number(val("incInterval") || 0);
      const incPayload = {
        source: String(val("incSource") || "").trim(),
        description: String(val("incDesc") || "").trim(),
        amount: Number(val("incAmount")),
        incomeDate: val("incDate") || todayISO(),
        isRecurring: isRec,
        frequency: freq,
        intervalDays: isRec && freq === "CUSTOM" && rawInt > 0 ? rawInt : null,
        kind,
        countsTowardMonth: isCustody ? null : (val("incCountsMonth") || null),
        reimbursedCategoryId: isReimb && val("incReimbCat") ? Number(val("incReimbCat")) : null,
      };
      if (incId) await finance.updateIncome(incId, incPayload);
      else await finance.createIncome(incPayload);
      modal.close("incomeModal");
      resetIncomeModal();
      burstConfetti();
      soundFx.chime();
      toast.show(incId ? "Inflow updated" : "Inflow recorded");
      refreshData(["incomes"]);
    } catch (err) {
      toast.error(err.message);
    }
  });
  bus.on("income:delete", async (id) => {
    try { await finance.deleteIncome(id); toast.show("Inflow deleted"); refreshData(["incomes"]); }
    catch (err) { toast.error(err.message); }
  });
  bus.on("income:edit", (id) => {
    const item = getSnapshot().incomes.find((x) => Number(x.id) === id);
    if (!item) return;
    setFieldValue("incId", String(item.id));
    setFieldValue("incSource", item.source || "");
    setFieldValue("incDesc", item.description || "");
    setFieldValue("incAmount", String(item.amount || ""));
    setFieldValue("incDate", String(item.incomeDate || item.date || todayISO()).slice(0, 10));
    const guessedKind = kindOfIncome(item);
    setFieldValue("incKind", guessedKind, true);
    const isRec = Boolean(item.recurring || item.isRecurring) && guessedKind !== "REIMBURSEMENT" && guessedKind !== "CUSTODY";
    setFieldValue("incRecurring", isRec ? "true" : "false", true);
    setFieldValue("incFrequency", isRec ? (item.frequency || "MONTHLY") : "", true);
    setFieldValue("incInterval", item.intervalDays ? String(item.intervalDays) : "");
    setFieldValue("incCountsMonth", item.countsTowardMonth || "");
    setFieldValue("incReimbCat", item.reimbursedCategoryId ? String(item.reimbursedCategoryId) : "", true);
    const t = document.getElementById("incomeModalTitle");
    if (t) t.textContent = "Edit Income";
    modal.open("incomeModal");
  });

  document.getElementById("budgetForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await finance.saveBudget({
        categoryId: Number(val("budCategory")) || 1,
        limitAmount: Number(val("budLimit")),
        period: val("budPeriod") || "MONTHLY",
        intervalDays: val("budInterval") ? Number(val("budInterval")) : null,
        startDate: val("budStart") || null,
        endDate: val("budEnd") || null,
      });
      modal.close("budgetModal");
      e.target.reset();
      toast.show("Budget saved");
      refreshData(["budgets"]);
    } catch (err) {
      toast.error(err.message);
    }
  });
  bus.on("budget:delete", async (id) => {
    try { await finance.deleteBudget(id); toast.show("Budget removed"); refreshData(["budgets"]); }
    catch (err) { toast.error(err.message); }
  });

  document.getElementById("goalForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const gId = val("goalId");
      const gPayload = {
        name: String(val("goalName") || "").trim(),
        targetAmount: Number(val("goalTarget")),
        currentAmount: Number(val("goalCurrent") || 0),
        targetDate: val("goalTargetDate") || null,
        isRecurring: val("goalRecurring") === "true",
        recurringAmount: val("goalRecAmt") ? Number(val("goalRecAmt")) : null,
        frequency: val("goalFreq") || null,
        endDate: val("goalEndDate") || null,
      };
      if (gId) await finance.updateGoal(gId, gPayload);
      else await finance.createGoal(gPayload);
      setFieldValue("goalId", "");
      modal.close("goalModal");
      e.target.reset();
      toast.show(gId ? "Goal updated" : "Goal created");
      refreshData(["goals"]);
    } catch (err) {
      toast.error(err.message);
    }
  });
  bus.on("goal:edit", (id) => {
    const item = getSnapshot().goals.find((x) => Number(x.id) === id);
    if (!item) return;
    setFieldValue("goalId", String(item.id));
    setFieldValue("goalName", item.name || "");
    setFieldValue("goalTarget", String(item.targetAmount || ""));
    setFieldValue("goalCurrent", String(item.currentAmount || 0));
    setFieldValue("goalTargetDate", String(item.targetDate || "").slice(0, 10));
    const isRec = Boolean(item.recurring || item.isRecurring);
    setFieldValue("goalRecurring", isRec ? "true" : "false", true);
    setFieldValue("goalRecAmt", item.recurringAmount != null ? String(item.recurringAmount) : "");
    setFieldValue("goalFreq", item.frequency || "MONTHLY", true);
    setFieldValue("goalEndDate", item.endDate ? String(item.endDate).slice(0, 10) : "");
    const t = document.getElementById("goalModalTitle");
    if (t) t.textContent = "Edit Savings Goal";
    modal.open("goalModal");
  });
  bus.on("goal:deposit-open", (id) => {
    setFieldValue("depGoalId", String(id));
    setFieldValue("depAmount", "");
    modal.open("depositModal");
  });
  document.getElementById("depositForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await finance.depositGoal(val("depGoalId"), Number(val("depAmount")));
      modal.close("depositModal");
      burstConfetti();
      soundFx.chime();
      toast.show("Deposit added!");
      refreshData(["goals"]);
    } catch (err) {
      toast.error(err.message);
    }
  });
  bus.on("goal:delete", async (id) => {
    try { await finance.deleteGoal(id); toast.show("Goal deleted"); refreshData(["goals"]); }
    catch (err) { toast.error(err.message); }
  });

  document.getElementById("loanForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const lId = val("loanId");
      const remFreq = val("loanRemFreq") || "NONE";
      const lPayload = {
        counterparty: String(val("loanPerson") || "").trim(),
        type: val("loanType"),
        amount: Number(val("loanAmount")),
        adjustmentDate: val("loanAdjDate") || todayISO(),
        dueDate: val("loanDueDate") || null,
        notes: String(val("loanNote") || "").trim(),
        expenseId: val("loanExpenseId") ? Number(val("loanExpenseId")) : null,
        reminderEnabled: remFreq !== "NONE",
        reminderDate: val("loanRemDate") || null,
        reminderTime: val("loanRemTime") || null,
        reminderFrequency: remFreq,
      };
      if (lId) await finance.updateLoan(lId, lPayload);
      else await finance.createLoan(lPayload);
      setFieldValue("loanId", "");
      setFieldValue("loanExpenseId", "");
      modal.close("loanModal");
      e.target.reset();
      toast.show("Loan saved");
      refreshData(["loans", "loanMetrics"]);
    } catch (err) {
      toast.error(err.message);
    }
  });
  bus.on("loan:edit", (id) => {
    const item = getSnapshot().loans.find((x) => Number(x.id) === id);
    if (!item) return;
    setFieldValue("loanId", String(item.id));
    setFieldValue("loanPerson", item.counterparty || item.personName || "");
    setFieldValue("loanAmount", String(item.amount || ""));
    setFieldValue("loanType", item.type || "LENT");
    setFieldValue("loanNote", item.notes || item.description || item.note || "");
    setFieldValue("loanAdjDate", item.adjustmentDate ? String(item.adjustmentDate).slice(0, 10) : todayISO());
    setFieldValue("loanDueDate", item.dueDate ? String(item.dueDate).slice(0, 10) : "");
    const remFreq = item.reminderEnabled ? (item.reminderFrequency || "ONCE") : "NONE";
    setFieldValue("loanRemFreq", remFreq, true);
    setFieldValue("loanRemDate", item.reminderDate ? String(item.reminderDate).slice(0, 10) : "");
    setFieldValue("loanRemTime", item.reminderTime || "");
    const t = document.getElementById("loanModalTitle");
    if (t) t.textContent = "Edit Peer Loan";
    modal.open("loanModal");
  });
  bus.on("loan:settle", async (id) => {
    try { await finance.settleLoan(id); burstConfetti(); soundFx.chime(); toast.show("Loan settled"); refreshData(["loans", "loanMetrics"]); }
    catch (err) { toast.error(err.message); }
  });
  bus.on("loan:delete", async (id) => {
    try { await finance.deleteLoan(id); toast.show("Loan deleted"); refreshData(["loans", "loanMetrics"]); }
    catch (err) { toast.error(err.message); }
  });
}
