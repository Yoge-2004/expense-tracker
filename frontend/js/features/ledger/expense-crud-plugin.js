/**
 * @module features/expense-crud-plugin
 * @description Expense CRUD modal orchestration, receipt OCR image scanning, bank SMS
 * parsing, ML category-feedback submission, and expense-split handoff to loans.
 */
import { resourcesAffectedBy } from "../../services/finance-service.js";

export function initExpenseCrud({
  finance,
  bus,
  modal,
  toast,
  soundFx,
  uiConfirm,
  getSnapshot,
  setFieldValue,
  getExpenseAiPlugin,
  todayISO,
  burstConfetti,
  refreshData,
}) {
  function openNewExpense() {
    document.getElementById("expenseForm")?.reset();
    setFieldValue("expId", "");
    setFieldValue("expDate", todayISO());
    setFieldValue("expRecurring", "false", true);
    setFieldValue("expFrequency", "MONTHLY", true);
    setFieldValue("expInterval", "");
    document.getElementById("expenseModalTitle").textContent = "Record Expense";
    bus.emit("expense:ai:reset");
    modal.open("expenseModal");
  }

  function applyOcrResult(r = {}) {
    const desc = String(r.description || r.merchant || r.vendor || "").trim();
    const descEl = document.getElementById("expDesc");
    if (desc && descEl) {
      descEl.value = desc;
      descEl.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (r.amount != null) document.getElementById("expAmount").value = String(r.amount);
    if (r.date) document.getElementById("expDate").value = String(r.date).slice(0, 10);
    if (r.category) {
      const expenseAiPlugin = getExpenseAiPlugin();
      const opt = expenseAiPlugin?.findOption([r.category]);
      if (opt) expenseAiPlugin.applyOption(opt);
    }
  }

  document.querySelectorAll("[data-new-expense]").forEach(b => b.addEventListener("click", openNewExpense));
  document.getElementById("ocrScanBtn")?.addEventListener("click", () => document.getElementById("ocrImageInput")?.click());
  document.getElementById("ocrImageInput")?.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      applyOcrResult(await finance.scanReceiptImage(f));
      toast.show("Receipt scanned!");
    } catch (err) {
      toast.error(err.message);
    }
    e.target.value = "";
  });
  document.getElementById("ocrSmsToggleBtn")?.addEventListener("click", () => {
    const b = document.getElementById("ocrSmsBox");
    if (b) b.hidden = !b.hidden;
  });
  document.getElementById("ocrParseSmsBtn")?.addEventListener("click", async () => {
    const txt = document.getElementById("ocrSmsText")?.value.trim();
    if (!txt) return toast.error("Paste SMS first");
    try {
      applyOcrResult(await finance.parseBankSms(txt));
      toast.show("Receipt details extracted!");
    } catch (err) {
      toast.error(err.message);
    }
  });

  document.getElementById("expenseForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("expId").value;
    const existing = id ? getSnapshot().expenses.find((item) => Number(item.id) === Number(id)) : null;
    const catSel = document.getElementById("expCategory");
    const isRec = document.getElementById("expRecurring").value === "true";
    const freq = document.getElementById("expFrequency")?.value || "MONTHLY";
    const payload = {
      description: document.getElementById("expDesc").value.trim(),
      amount: Number(document.getElementById("expAmount").value),
      expenseDate: document.getElementById("expDate").value || todayISO(),
      categoryId: Number(catSel.value) || 1,
      isRecurring: isRec,
      frequency: isRec ? freq : null,
      intervalDays: isRec && freq === "CUSTOM" ? Number(document.getElementById("expInterval")?.value || 30) : null,
    };
    try {
      const saved = id
        ? await finance.updateExpense(id, payload)
        : payload.isRecurring
          ? await finance.createRecurring(payload)
          : await finance.createExpense(payload);
      const expenseAiPlugin = getExpenseAiPlugin();
      const pred = expenseAiPlugin?.getLastPrediction();
      const chosenCat = (catSel.selectedOptions[0]?.dataset?.name || catSel.selectedOptions[0]?.textContent || "").toUpperCase();
      const savedId = saved?.id ?? (id ? Number(id) : null);
      if (pred && savedId && chosenCat && chosenCat !== pred.cat) {
        finance.mlSubmitFeedback(payload.description || pred.text, pred.cat, chosenCat, pred.conf, "v1", String(savedId)).catch(() => {});
      }
      expenseAiPlugin?.clearLastPrediction();
      e.target.reset();
      setFieldValue("expId", "");
      setFieldValue("expRecurring", "false", true);
      setFieldValue("expFrequency", "MONTHLY", true);
      bus.emit("expense:ai:reset");
      modal.close("expenseModal");
      burstConfetti();
      soundFx.chime();
      toast.show(id ? "Expense updated" : payload.isRecurring ? "Recurring commitment recorded" : "Expense recorded");
      void refreshData(resourcesAffectedBy(
        payload.isRecurring || existing?.recurring || existing?.isRecurring ? "recurring-expense" : "expense",
      ));
    } catch (err) {
      toast.error(err.message);
    }
  });

  bus.on("expense:edit", (id) => {
    const item = getSnapshot().expenses.find(x => Number(x.id) === id);
    if (!item) return;
    const expenseAiPlugin = getExpenseAiPlugin();
    setFieldValue("expId", String(item.id));
    setFieldValue("expDesc", item.description || "");
    setFieldValue("expAmount", String(item.amount || ""));
    setFieldValue("expDate", String(item.expenseDate || item.date || todayISO()).slice(0, 10));
    const sel = document.getElementById("expCategory");
    if (sel) {
      sel.dataset.aiResetting = "1";
      try {
        if (item.categoryId != null) sel.value = String(item.categoryId);
        if (!sel.value) {
          const want = String(item.categoryName || item.category || "FOOD").trim().toUpperCase();
          const opt = expenseAiPlugin?.findOption([want])
            || Array.from(sel.options).find(o => (o.dataset.name || o.textContent.trim().toUpperCase()) === want);
          if (opt) sel.value = opt.value;
        }
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      } finally {
        delete sel.dataset.aiResetting;
      }
    }
    const isRec = Boolean(item.recurring || item.isRecurring);
    setFieldValue("expRecurring", isRec ? "true" : "false", true);
    setFieldValue("expFrequency", item.frequency || "MONTHLY", true);
    setFieldValue("expInterval", item.intervalDays ? String(item.intervalDays) : "");
    if (item.paymentMethod) setFieldValue("expPayment", item.paymentMethod, true);
    document.getElementById("expenseModalTitle").textContent = "Edit Expense";
    bus.emit("expense:ai:reset");
    modal.open("expenseModal");
  });

  bus.on("expense:delete", async (id) => {
    const item = getSnapshot().expenses.find(x => Number(x.id) === Number(id));
    const label = item?.description ? `"${item.description}"` : "this expense";
    const ok = await uiConfirm({
      eyebrow: "Delete Expense",
      title: "Confirm Deletion",
      message: `Permanently delete ${label}? This action cannot be undone.`,
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await finance.deleteExpense(id);
      toast.show("Expense deleted");
      void refreshData(resourcesAffectedBy(
        item?.recurring || item?.isRecurring ? "recurring-expense" : "expense",
      ));
    } catch (err) {
      toast.error(err.message);
    }
  });

  bus.on("expense:split", (id) => {
    const item = getSnapshot().expenses.find(x => Number(x.id) === id);
    if (!item) return;
    document.getElementById("loanPerson").value = "";
    document.getElementById("loanAmount").value = String((Number(item.amount || 0) / 2).toFixed(2));
    document.getElementById("loanType").value = "LENT";
    document.getElementById("loanNote").value = `Split: ${item.description || "Expense"}`;
    if (document.getElementById("loanExpenseId")) document.getElementById("loanExpenseId").value = String(item.id);
    if (document.getElementById("loanAdjDate")) document.getElementById("loanAdjDate").value = todayISO();
    modal.open("loanModal");
  });

  return { openNewExpense };
}
