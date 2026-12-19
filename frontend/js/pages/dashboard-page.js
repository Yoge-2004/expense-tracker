/**
 * @module pages/dashboard-page
 * @description Main dashboard page controller coordinating KPI cards, ledgers, charts, modals, notifications, live ML assistance, and appearance sync.
 */
import { populateCurrencySelect } from "../core/currencies.js";
import { dedupeCategories } from "../core/category-utils.js";
import { initAiInsightsEnricher } from "../features/ai-insights-plugin.js";
import { initLiveNotifications } from "../features/notifications-plugin.js";
import { initExpenseAutoCategory } from "../features/expense-ai-plugin.js";
import { mountImportTemplateButton } from "../features/import-template-plugin.js";
import { initSmartModals } from "../ui/smart-modals.js";
import { DashboardSpatialScene } from "../spatial/dashboard-scene.js";
import { initAmbientBackdrop } from "../spatial/ambient-backdrop.js";
import { initCustomNumberSteppers } from "../ui/custom-number.js";
import { initCustomSelects } from "../ui/custom-select.js";
import { HeatmapView } from "../components/heatmap-view.js";
import { CalendarPickerModal } from "../ui/calendar-modal.js";
import { WhatIfSimulator } from "../components/what-if-simulator.js";
import { initLuxuryCursor } from "../ui/cursor.js";
import { SoundFx } from "../ui/sound-fx.js";
/* pages/dashboard-page.js — Flagship Spatial Dashboard Orchestrator (100% SOLID) */
import { EventBus } from "../core/event-bus.js";
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { formatMoney, todayISO, esc } from "../core/formatters.js";
import { earnedTotal, kindOfIncome, netSpent } from "../core/finance-math.js";
import { AuthService } from "../services/auth-service.js";
import { FinanceService, canonicalCategoryKey } from "../services/finance-service.js";
import { ThemeEngine } from "../services/theme-engine.js";
import { ToastService } from "../ui/toast.js";
import { uiPrompt, uiConfirm } from "../ui/dialog.js";
import { initTooltips } from "../ui/tooltip.js";
import { ModalManager } from "../ui/modal.js";
import { AllocationRing3D } from "../spatial/ring-3d.js";
import { CashflowBars3D } from "../spatial/cashflow-bars-3d.js";
import { initWorkspaceCustomizer } from "../ui/workspace-customizer.js";
import { openReportPreview } from "../ui/report-viewer.js";
import { initSpatialMotion } from "../spatial/tilt-3d.js";
import { KpiBento } from "../components/kpi-bento.js";
import { InsightsView } from "../components/insights-view.js";
import { MoneyFlow } from "../components/money-flow.js";
import { SlicersBar } from "../components/slicers-bar.js";
import { SmartPulseBar } from "../components/smart-pulse.js";
import { MlSuite } from "../components/ml-suite.js";
import { ChartsView } from "../components/charts-view.js";
import { LedgerView } from "../components/ledger-view.js";
import { PlanningView } from "../components/planning-view.js";
import { CalculatorWidget } from "../components/calculator-widget.js";
import { CommandPalette } from "../components/command-palette.js";
import { ThemeStudio } from "../components/theme-studio.js";

const bus = new EventBus();
const session = new SessionStore();
if (!session.isAuthed) window.location.replace("index.html");

const http = new HttpClient(session);
const auth = new AuthService(http, session);
const finance = new FinanceService(http, session);
const theme = new ThemeEngine(bus);
const toast = new ToastService();
const modal = new ModalManager();
new CalendarPickerModal();
const whatIf = new WhatIfSimulator();

const spatialVault = new DashboardSpatialScene(bus);
const ring3D = new AllocationRing3D(bus);
const cashflow3D = new CashflowBars3D(bus);
initAmbientBackdrop();
initSpatialMotion();
initTooltips();
initWorkspaceCustomizer(toast);

const kpi = new KpiBento();
const insights = new InsightsView();
const heatmap = new HeatmapView();
const moneyFlow = new MoneyFlow();
const slicers = new SlicersBar(bus);
const smartPulse = new SmartPulseBar(bus, {
  onQuickSave: async (parsed) => {
    await finance.createExpense({
      description: parsed.description,
      amount: parsed.amount,
      expenseDate: parsed.expenseDate,
      categoryId: parsed.categoryId,
      paymentMethod: parsed.paymentMethod,
      recurring: parsed.recurring
    });
    toast.show(`Logged ${parsed.description} (${parsed.categoryName || "Expense"})`);
    await refreshData();
  },
  onFilterSpikes: () => {
    document.querySelector('[data-flag="largeOnly"]')?.click();
  },
  onClearSpatial: () => {
    document.querySelector('[data-reset-slicers]')?.click();
  }
});
bus.on("spatial:filter-category", ({ category }) => {
  const catSel = document.getElementById("slicerCategory");
  if (catSel && category) {
    const opt = Array.from(catSel.options).find(o => o.value.toUpperCase() === category.toUpperCase() || o.textContent.toUpperCase().includes(category.toUpperCase()));
    if (opt) {
      catSel.value = opt.value;
      catSel.dispatchEvent(new Event("change", { bubbles: true }));
      smartPulse.setSpatialFilter(category);
      toast.show(`3D Drill-Down: ${category}`);
    }
  }
});
bus.on("spatial:filter-month", ({ month, label }) => {
  const searchInp = document.getElementById("slicerSearch");
  if (searchInp && month) {
    smartPulse.setSpatialFilter(label || month);
    toast.show(`3D Drill-Down: ${label || month}`);
  }
});
const mlSuite = new MlSuite(finance, toast, () => rawSnapshot.expenses || []);
mlSuite.checkHealth();
const charts = new ChartsView(bus);
const ledger = new LedgerView(bus);
const planning = new PlanningView(bus);
new CalculatorWidget(bus);
new ThemeStudio(theme, toast);

let rawSnapshot = { expenses: [], incomes: [], budgets: [], goals: [], loans: [], recurring: [], categories: [], notifications: [] };

// Mineral Confetti Burst micro-animation on saves & deposits
function burstConfetti(x = window.innerWidth / 2, y = window.innerHeight / 2) {
  const cs = getComputedStyle(document.documentElement);
  const cols = [1, 2, 3, 4].map(i => cs.getPropertyValue(`--c${i}`).trim() || "#4b9aab");
  for (let i = 0; i < 22; i++) {
    const dot = document.createElement("span");
    dot.className = "confetti-dot";
    const ang = (Math.PI * 2 * i) / 22 + Math.random() * 0.3;
    const dist = 48 + Math.random() * 92;
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.background = cols[i % cols.length];
    dot.style.setProperty("--dx", `${Math.cos(ang) * dist}px`);
    dot.style.setProperty("--dy", `${Math.sin(ang) * dist}px`);
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 760);
  }
}

function renderAll() {
  const filtered = slicers.apply(rawSnapshot);
  smartPulse.update({ expenses: filtered.expenses || [], categories: rawSnapshot.categories || [], currency: session.currency || "INR" });
  const cur = session.currency;
  kpi.render(filtered, cur);
  insights.render(filtered, cur);
  heatmap.render(rawSnapshot.expenses, cur);
  const holder = document.getElementById("metalCardHolder");
  if (holder) holder.textContent = session.userName.toUpperCase();
  const totIn = earnedTotal(filtered.incomes);
  const totOut = netSpent(filtered.expenses, filtered.incomes);
  const recOut = filtered.expenses.filter(x => x.recurring || x.isRecurring).reduce((s, x) => s + Number(x.amount || 0), 0);
  const discOut = Math.max(0, totOut - recOut);
  const savedAmt = Math.max(0, totIn - totOut);
  const denom = Math.max(1, savedAmt + discOut + recOut);
  const setW = (id, pct) => { const e = document.getElementById(id); if (e) e.style.width = `${Math.max(4, Math.round(pct))}%`; };
  setW("ribSaved", (savedAmt / denom) * 100);
  setW("ribDisc", (discOut / denom) * 100);
  setW("ribRec", (recOut / denom) * 100);
  whatIf.render(filtered, cur);
  moneyFlow.render(rawSnapshot, cur);
  ring3D.render(filtered.expenses, cur);
  cashflow3D.render(rawSnapshot, cur);
  charts.render(filtered);
  ledger.render(filtered, cur);
  planning.render(rawSnapshot, cur);
  bus.emit("finance:updated", rawSnapshot);

  const railCnt = document.getElementById("railExpCnt");
  if (railCnt) railCnt.textContent = String(filtered.expenses.length);
  const inc = earnedTotal(filtered.incomes);
  const exp = netSpent(filtered.expenses, filtered.incomes);
  const mfQuick = document.getElementById("mfQuickNet");
  if (mfQuick) mfQuick.textContent = `${inc - exp >= 0 ? "+" : ""}${formatMoney(inc - exp, cur)}`;
}

async function refreshData() {
  rawSnapshot = await finance.loadAll();
  renderAll();
  renderSubscriptionsModal();
  syncCategorySelects();
  renderCategoriesModal();
  renderNotificationsModal();
}

// Identity & Quick Palette Sync
const welcome = document.getElementById("welcomeLine");
if (welcome) welcome.textContent = session.userName;
const profBtn = document.getElementById("profileBtn");
if (profBtn) profBtn.textContent = (session.userName[0] || "U").toUpperCase();
if (session.isAdmin) {
  document.getElementById("profileAdminLink")?.removeAttribute("hidden");
  document.getElementById("mobileAdminLink")?.removeAttribute("hidden");
}
if (document.getElementById("profName")) document.getElementById("profName").value = session.userName;
if (document.getElementById("profEmail")) document.getElementById("profEmail").value = session.email;
populateCurrencySelect(document.getElementById("profCurrency"), session.currency, false);
populateCurrencySelect(document.getElementById("calcFxFrom"), "USD", true);
populateCurrencySelect(document.getElementById("calcFxTo"), session.currency || "INR", true);

const quickPal = document.getElementById("quickPaletteSelect");
if (quickPal) {
  quickPal.value = theme.currentPreset;
  quickPal.addEventListener("change", () => {
    theme.applyPreset(quickPal.value);
    toast.show(`Switched palette to ${quickPal.options[quickPal.selectedIndex].text}`);
  });
}
bus.on("theme:changed", ({ preset } = {}) => { if (preset && quickPal) quickPal.value = preset; });

// Left Rail Gliding Spring Indicator + Workspace Segmented Switcher
const glider = document.getElementById("navGlider");
function applyNavGroup(g = "overview") {
  const activeRailBtn = document.querySelector(`#railNav [data-nav-group="${g}"]`);
  const idx = Number(activeRailBtn?.dataset.idx || 0);
  if (glider) glider.style.transform = `translateY(${idx * 44}px)`;
  document.querySelectorAll("#railNav [data-nav-group]").forEach(b => b.classList.toggle("active", b.dataset.navGroup === g));
  document.querySelectorAll("#workspaceTabs [data-nav-group]").forEach(b => {
    const on = b.dataset.navGroup === g;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  let visIdx = 0;
  document.querySelectorAll("[data-group]").forEach(sec => {
    const show = (g === "all" || sec.dataset.group === g);
    sec.style.display = show ? "" : "none";
    if (show) {
      sec.classList.remove("section-glide-in");
      void sec.offsetWidth;
      sec.style.animationDelay = `${Math.min(visIdx * 55, 240)}ms`;
      sec.classList.add("section-glide-in");
      sec.classList.add("is-revealed");
      sec.querySelectorAll(".reveal-ready").forEach(c => c.classList.add("is-revealed"));
      visIdx++;
    }
  });
  if (g === "all" || g === "overview") setTimeout(() => ring3D.resize(), 60);
  if (g === "all" || g === "analytics") {
    charts.refreshIfDirty?.();
    setTimeout(() => window.dispatchEvent(new Event("resize")), 60);
  }
}
document.getElementById("railNav")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-nav-group]");
  if (btn) applyNavGroup(btn.dataset.navGroup);
});
document.getElementById("workspaceTabs")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-nav-group]");
  if (btn) applyNavGroup(btn.dataset.navGroup);
});
applyNavGroup("overview");

// 3D Ring Click -> Cross-Filters Ledger Category Dropdown
bus.on("ring:filter", (cat) => {
  const sel = document.getElementById("categoryFilter");
  if (sel) {
    sel.value = cat;
    sel.dispatchEvent(new Event("change"));
  }
});

// Stealth & Light/Dark Toggle
function toggleStealth() {
  const on = document.body.classList.toggle("stealth-mode");
  toast.show(on ? "Stealth Mode enabled (hover amounts to peek)" : "Stealth Mode disabled");
}
document.querySelectorAll("[data-toggle-stealth]").forEach(b => b.addEventListener("click", toggleStealth));
document.querySelectorAll("[data-toggle-theme]").forEach(b => b.addEventListener("click", () => theme.toggleMode()));

// Mobile Drawer & Menus
const drawer = document.getElementById("mobileDrawer"), scrim = document.getElementById("drawerScrim");
const setDrawer = (open) => { drawer?.classList.toggle("open", open); scrim?.classList.toggle("open", open); };
document.getElementById("openDrawerBtn")?.addEventListener("click", () => setDrawer(true));
document.getElementById("closeDrawerBtn")?.addEventListener("click", () => setDrawer(false));
scrim?.addEventListener("click", () => setDrawer(false));

document.addEventListener("click", (e) => {
  const toggle = e.target.closest("[data-toggle-menu]");
  if (toggle) {
    const id = toggle.dataset.toggleMenu;
    document.querySelectorAll(".menu-panel").forEach(p => {
      const shouldOpen = p.id === id && !p.classList.contains("open");
      p.classList.toggle("open", shouldOpen);
      if (shouldOpen) {
        p.style.left = "";
        p.style.right = "0";
        const r = p.getBoundingClientRect();
        if (r.left < 10) {
          p.style.right = "auto";
          p.style.left = `${Math.max(-toggle.getBoundingClientRect().left + 10, 0)}px`;
        } else if (r.right > window.innerWidth - 10) {
          p.style.left = "auto";
          p.style.right = "0";
        }
      }
    });
    return;
  }
  if (!e.target.closest(".menu-wrap")) document.querySelectorAll(".menu-panel.open").forEach(p => p.classList.remove("open"));
});

bus.on("slicers:changed", () => renderAll());
bus.on("calculator:use", (val) => {
  document.getElementById("expId").value = "";
  document.getElementById("expAmount").value = String(val);
  document.getElementById("expDate").value = todayISO();
  modal.open("expenseModal");
});

function setFieldValue(id, value, fireChange = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.value = value ?? "";
  if (fireChange) el.dispatchEvent(new Event("change", { bubbles: true }));
}

function resetIncomeModal() {
  document.getElementById("incomeForm")?.reset();
  setFieldValue("incId", "");
  setFieldValue("incDate", todayISO());
  setFieldValue("incKind", "SALARY", true);
  setFieldValue("incRecurring", "false", true);
  setFieldValue("incFrequency", "", true);
  setFieldValue("incInterval", "");
  setFieldValue("incCountsMonth", "");
  setFieldValue("incReimbCat", "", true);
  const t = document.getElementById("incomeModalTitle");
  if (t) t.textContent = "Record Income";
}

// Expense CRUD + OCR + Bank SMS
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
document.querySelectorAll("[data-new-expense]").forEach(b => b.addEventListener("click", openNewExpense));
document.querySelectorAll('[data-open-modal="incomeModal"]').forEach(b => b.addEventListener("click", resetIncomeModal));
document.getElementById("ocrScanBtn")?.addEventListener("click", () => document.getElementById("ocrImageInput")?.click());
document.getElementById("ocrImageInput")?.addEventListener("change", async (e) => {
  const f = e.target.files?.[0]; if (!f) return;
  try { applyOcrResult(await finance.scanReceiptImage(f)); toast.show("Receipt scanned!"); }
  catch (err) { toast.error(err.message); }
  e.target.value = "";
});
document.getElementById("ocrSmsToggleBtn")?.addEventListener("click", () => {
  const b = document.getElementById("ocrSmsBox"); if (b) b.hidden = !b.hidden;
});
document.getElementById("ocrParseSmsBtn")?.addEventListener("click", async () => {
  const txt = document.getElementById("ocrSmsText")?.value.trim(); if (!txt) return toast.error("Paste SMS first");
  try { applyOcrResult(await finance.parseBankSms(txt)); toast.show("Receipt details extracted!"); }
  catch (err) { toast.error(err.message); }
});

function syncCategorySelects() {
  const cats = dedupeCategories(rawSnapshot.categories || []);
  const opts = cats.length
    ? cats.map(c => `<option value="${c.id}" data-name="${esc(String(c.name || '').trim().toUpperCase())}">${esc(String(c.name).trim())}</option>`).join("")
    : `<option value="1" data-name="FOOD">FOOD</option>`;
  ["expCategory", "budCategory"].forEach(id => {
    const el = document.getElementById(id);
    if (el) { const prev = el.value; el.innerHTML = opts; if (prev) el.value = prev; }
  });
  const reimb = document.getElementById("incReimbCat");
  if (reimb) reimb.innerHTML = `<option value="">None</option>` + opts;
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
    const opt = findExpenseCategoryOption([r.category]);
    if (opt) applyAiCategoryOption(opt);
  }
}
document.getElementById("expenseForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = document.getElementById("expId").value;
  const catSel = document.getElementById("expCategory");
  const payload = {
    description: document.getElementById("expDesc").value.trim(),
    amount: Number(document.getElementById("expAmount").value),
    expenseDate: document.getElementById("expDate").value || todayISO(),
    categoryId: Number(catSel.value) || 1,
    isRecurring: document.getElementById("expRecurring").value === "true",
    frequency: document.getElementById("expRecurring").value === "true" ? (document.getElementById("expFrequency")?.value || "MONTHLY") : null,
    intervalDays: document.getElementById("expRecurring").value === "true" && document.getElementById("expFrequency")?.value === "CUSTOM" ? Number(document.getElementById("expInterval")?.value || 30) : null,
  };
  try {
    const saved = id
      ? await finance.updateExpense(id, payload)
      : payload.isRecurring
        ? await finance.createRecurring(payload)
        : await finance.createExpense(payload);
    const pred = expenseAiPlugin.getLastPrediction();
    const chosenCat = (catSel.selectedOptions[0]?.dataset?.name || catSel.selectedOptions[0]?.textContent || "").toUpperCase();
    const savedId = saved?.id ?? (id ? Number(id) : null);
    if (pred && savedId && chosenCat && chosenCat !== pred.cat) {
      finance.mlSubmitFeedback(payload.description || pred.text, pred.cat, chosenCat, pred.conf, "v1", String(savedId)).catch(() => {});
    }
    expenseAiPlugin.clearLastPrediction();
    e.target.reset();
    setFieldValue("expId", "");
    setFieldValue("expRecurring", "false", true);
    setFieldValue("expFrequency", "MONTHLY", true);
    bus.emit("expense:ai:reset");
    modal.close("expenseModal"); burstConfetti(); soundFx.chime(); toast.show(id ? "Expense updated" : payload.isRecurring ? "Recurring commitment recorded" : "Expense recorded"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData();
  } catch (err) { toast.error(err.message); }
});
bus.on("expense:edit", (id) => {
  const item = rawSnapshot.expenses.find(x => Number(x.id) === id); if (!item) return;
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
        const opt = findExpenseCategoryOption([want])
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
bus.on("expense:delete", async (id) => { try { await finance.deleteExpense(id); toast.show("Expense deleted"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });
bus.on("expense:split", (id) => {
  const item = rawSnapshot.expenses.find(x => Number(x.id) === id); if (!item) return;
  document.getElementById("loanPerson").value = "";
  document.getElementById("loanAmount").value = String((Number(item.amount || 0) / 2).toFixed(2));
  document.getElementById("loanType").value = "LENT";
  document.getElementById("loanNote").value = `Split: ${item.description || "Expense"}`;
  if (document.getElementById("loanExpenseId")) document.getElementById("loanExpenseId").value = String(item.id);
  if (document.getElementById("loanAdjDate")) document.getElementById("loanAdjDate").value = todayISO();
  modal.open("loanModal");
});

// Income, Budgets, Goals, Loans
document.getElementById("incomeForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const incId = document.getElementById("incId")?.value;
    const kind = document.getElementById("incKind")?.value || "SALARY";
    const isReimb = kind === "REIMBURSEMENT";
    const isCustody = kind === "CUSTODY";
    const isRec = !isReimb && !isCustody && document.getElementById("incRecurring")?.value === "true";
    const freq = isRec ? (document.getElementById("incFrequency")?.value || "MONTHLY") : null;
    const rawInt = Number(document.getElementById("incInterval")?.value || 0);
    const incPayload = {
      source: document.getElementById("incSource").value.trim(),
      description: document.getElementById("incDesc")?.value.trim() || "",
      amount: Number(document.getElementById("incAmount").value),
      incomeDate: document.getElementById("incDate").value || todayISO(),
      isRecurring: isRec,
      frequency: freq,
      intervalDays: isRec && freq === "CUSTOM" && rawInt > 0 ? rawInt : null,
      kind,
      countsTowardMonth: isCustody ? null : (document.getElementById("incCountsMonth")?.value || null),
      reimbursedCategoryId: isReimb && document.getElementById("incReimbCat")?.value ? Number(document.getElementById("incReimbCat").value) : null
    };
    if (incId) await finance.updateIncome(incId, incPayload);
    else await finance.createIncome(incPayload);
    modal.close("incomeModal");
    resetIncomeModal();
    burstConfetti(); soundFx.chime(); toast.show(incId ? "Inflow updated" : "Inflow recorded"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
    refreshData();
  } catch (err) { toast.error(err.message); }
});
bus.on("income:delete", async (id) => { try { await finance.deleteIncome(id); toast.show("Inflow deleted"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });
document.getElementById("budgetForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await finance.saveBudget({ categoryId: Number(document.getElementById("budCategory").value) || 1, limitAmount: Number(document.getElementById("budLimit").value), period: document.getElementById("budPeriod")?.value || "MONTHLY", intervalDays: document.getElementById("budInterval")?.value ? Number(document.getElementById("budInterval").value) : null, startDate: document.getElementById("budStart")?.value || null, endDate: document.getElementById("budEnd")?.value || null }); modal.close("budgetModal"); e.target.reset(); toast.show("Budget saved"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); }
});
bus.on("budget:delete", async (id) => { try { await finance.deleteBudget(id); toast.show("Budget removed"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });
document.getElementById("goalForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { const gId = document.getElementById("goalId")?.value; const gPayload = { name: document.getElementById("goalName").value.trim(), targetAmount: Number(document.getElementById("goalTarget").value), currentAmount: Number(document.getElementById("goalCurrent").value || 0), targetDate: document.getElementById("goalTargetDate")?.value || null, isRecurring: document.getElementById("goalRecurring")?.value === "true", recurringAmount: document.getElementById("goalRecAmt")?.value ? Number(document.getElementById("goalRecAmt").value) : null, frequency: document.getElementById("goalFreq")?.value || null, endDate: document.getElementById("goalEndDate")?.value || null }; if (gId) await finance.updateGoal(gId, gPayload); else await finance.createGoal(gPayload); if (document.getElementById("goalId")) document.getElementById("goalId").value = ""; modal.close("goalModal"); e.target.reset(); toast.show("Goal created"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); }
});
bus.on("goal:deposit-open", (id) => { document.getElementById("depGoalId").value = String(id); document.getElementById("depAmount").value = ""; modal.open("depositModal"); });
document.getElementById("depositForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await finance.depositGoal(document.getElementById("depGoalId").value, Number(document.getElementById("depAmount").value)); modal.close("depositModal"); burstConfetti(); soundFx.chime(); toast.show("Deposit added!"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); }
});
bus.on("goal:delete", async (id) => { try { await finance.deleteGoal(id); toast.show("Goal deleted"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });
document.getElementById("loanForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { const lId = document.getElementById("loanId")?.value; const remFreq = document.getElementById("loanRemFreq")?.value || "NONE"; const lPayload = { counterparty: document.getElementById("loanPerson").value.trim(), type: document.getElementById("loanType").value, amount: Number(document.getElementById("loanAmount").value), adjustmentDate: document.getElementById("loanAdjDate")?.value || todayISO(), dueDate: document.getElementById("loanDueDate")?.value || null, notes: document.getElementById("loanNote").value.trim(), expenseId: document.getElementById("loanExpenseId")?.value ? Number(document.getElementById("loanExpenseId").value) : null, reminderEnabled: remFreq !== "NONE", reminderDate: document.getElementById("loanRemDate")?.value || null, reminderTime: document.getElementById("loanRemTime")?.value || null, reminderFrequency: remFreq }; if (lId) await finance.updateLoan(lId, lPayload); else await finance.createLoan(lPayload); if (document.getElementById("loanId")) document.getElementById("loanId").value = ""; if (document.getElementById("loanExpenseId")) document.getElementById("loanExpenseId").value = ""; modal.close("loanModal"); e.target.reset(); toast.show("Loan saved"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); }
});
bus.on("loan:settle", async (id) => { try { await finance.settleLoan(id); burstConfetti(); soundFx.chime(); toast.show("Loan settled"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });
bus.on("loan:delete", async (id) => { try { await finance.deleteLoan(id); toast.show("Loan deleted"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });

// Subscriptions, Categories, Notifications, Reports, Import/Export, Profile
function renderSubscriptionsModal() {
  const el = document.getElementById("subsList"); if (!el) return;
  const hasRealSubs = (rawSnapshot.recurring || []).length > 0;
  const list = hasRealSubs ? rawSnapshot.recurring : rawSnapshot.expenses.filter(x => x.recurring || x.isRecurring);
  el.innerHTML = list.length ? list.map(r => `
    <div class="tx-row" style="min-height:58px;">
      <div>
        <strong>${esc(r.description || "Subscription")}</strong>
        <div class="plan-sub">${esc(r.frequency || "MONTHLY")}${r.nextDueDate ? ` · Next ${esc(String(r.nextDueDate).slice(0, 10))}` : ""}</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;">
        <span class="mono">${esc(formatMoney(r.amount, session.currency))}</span>
        ${hasRealSubs
          ? `<button type="button" class="btn btn-xs" data-edit-sub="${r.id}" title="Edit Subscription">&#9998;</button>
             <button type="button" class="btn btn-xs btn-danger" data-del-sub="${r.id}" title="Cancel Subscription">&times;</button>`
          : `<button type="button" class="btn btn-xs" data-edit-rec-exp="${r.id}" title="Edit Expense">&#9998;</button>`}
      </div>
    </div>`).join("") : `<p class="plan-sub">No active recurring subscriptions.</p>`;
}
document.getElementById("subsList")?.addEventListener("click", async (e) => {
  const editSub = e.target.closest("[data-edit-sub]");
  if (editSub) {
    const item = (rawSnapshot.recurring || []).find(r => String(r.id) === editSub.dataset.editSub);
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
      await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
      refreshData();
    } catch (err) { toast.error(err.message); }
  }
});

function renderCategoriesModal() {
  const el = document.getElementById("categoriesList"); if (!el) return;
  const cats = dedupeCategories(rawSnapshot.categories || []);
  el.innerHTML = cats.map(c => `<span class="badge" style="gap:8px;padding:6px 11px;">${esc(c.name)}<button type="button" style="background:none;border:0;color:inherit;cursor:pointer;padding:0;" data-del-cat="${c.id}">&times;</button></span>`).join("") || `<p class="plan-sub">Default categories active.</p>`;
}
document.getElementById("newCategoryForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const nm = document.getElementById("newCatName").value.trim();
  if (!nm) return;
  const alreadyExists = dedupeCategories(rawSnapshot.categories || []).some(
    c => canonicalCategoryKey(c.name) === canonicalCategoryKey(nm)
  );
  if (alreadyExists) {
    toast.error(`Category "${nm}" already exists`);
    return;
  }
  try {
    await finance.createCategory(nm.toUpperCase());
    document.getElementById("newCatName").value = "";
    toast.show("Category added");
    await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
    refreshData();
  } catch (err) { toast.error(err.message); }
});
document.getElementById("categoriesList")?.addEventListener("click", async (e) => { const d = e.target.closest("[data-del-cat]"); if (d) { try { await finance.deleteCategory(d.dataset.delCat); toast.show("Deleted"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } } });

function renderNotificationsListDom() {
  const el = document.getElementById("notifList"); if (!el) return;
  const list = rawSnapshot.notifications || [];
  el.innerHTML = list.length ? list.map(n => `<div class="tx-row" style="min-height:54px;"><div><strong>${esc(n.title || "Alert")}</strong><div class="plan-sub">${esc(n.message || n.body || "")}</div></div><div style="display:flex;gap:6px;align-items:center;"><span class="badge ${n.read ? "" : "badge-warn"}">${n.read ? "Read" : "New"}</span><button type="button" class="btn btn-xs btn-danger" data-del-notif="${n.id}" title="Delete notification" aria-label="Delete notification">&times;</button></div></div>`).join("") : `<p class="plan-sub">All caught up — no notifications.</p>`;
}
function renderNotificationsModal() {
  renderNotificationsListDom();
  notificationsPlugin?.handleIncoming(rawSnapshot.notifications || []);
}
document.getElementById("markNotifReadBtn")?.addEventListener("click", async () => { try { await finance.markNotificationsRead(); toast.show("Marked read"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });
document.getElementById("clearNotifBtn")?.addEventListener("click", async () => { try { await finance.clearNotifications(); toast.show("Cleared"); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } });
document.getElementById("sendTestNotifModalBtn")?.addEventListener("click", async () => {
  try {
    await finance.testNotification();
    soundFx.notify();
    toast.show("Test alert sent");
    void notificationsPlugin.showBrowserNotification("ExpenseTracker PRO", "Test alert from Notifications Inbox.");
    await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
    refreshData();
  } catch (err) { toast.error(err.message); }
});

document.getElementById("actImportExp")?.addEventListener("click", () => document.getElementById("importExpensesFile")?.click());
document.getElementById("actImportInc")?.addEventListener("click", () => document.getElementById("importIncomesFile")?.click());
document.getElementById("actReconcile")?.addEventListener("click", () => document.getElementById("reconcileStmtFile")?.click());
[["importExpensesFile", "expenses"], ["importIncomesFile", "incomes"], ["reconcileStmtFile", "statement"]].forEach(([id, kind]) => {
  document.getElementById(id)?.addEventListener("change", async (e) => { const f = e.target.files?.[0]; if (!f) return; try { await finance.importFile(kind, f); toast.show(`Imported ${f.name}`); await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData(); } catch (err) { toast.error(err.message); } e.target.value = ""; });
});
// v100: Preview-First Dialog before downloading ANY export format (HTML, PDF, Excel, CSV, JSON)
document.querySelectorAll("[data-export]").forEach(btn => btn.addEventListener("click", async () => {
  const [scope, fmt] = btn.dataset.export.split(":");
  const kind = fmt === "excel" ? "xlsx" : fmt;
  try {
    const blob = (scope === "report" && fmt === "html")
      ? await finance.getMonthlyReportHtml(document.getElementById("reportMonthInput")?.value || new Date().toISOString().slice(0, 7))
      : await finance.exportBlob(scope, fmt);
    const content = kind === "html" && blob instanceof Blob ? await blob.text() : blob;
    await openReportPreview({
      title: `${scope.charAt(0).toUpperCase() + scope.slice(1)} Export (${kind.toUpperCase()})`,
      kind,
      content,
      filename: `expense-tracker-${scope}.${kind}`
    });
  } catch (err) { toast.error(err.message || "Export preview failed"); }
}));
[["exportRangeExcelBtn", "excel"], ["exportRangePdfBtn", "pdf"]].forEach(([id, fmt]) => {
  document.getElementById(id)?.addEventListener("click", async () => {
    const from = document.getElementById("rangeFrom")?.value, to = document.getElementById("rangeTo")?.value;
    if (!from || !to) return toast.error("Select From and To dates");
    const kind = fmt === "excel" ? "xlsx" : fmt;
    try {
      const blob = await finance.exportRangeBlob(from, to, fmt);
      await openReportPreview({
        title: `Range Report (${from} to ${to})`,
        kind,
        content: blob,
        filename: `report-${from}-to-${to}.${kind}`
      });
    } catch (err) { toast.error(err.message || "Range preview failed"); }
  });
});

document.getElementById("loadReportBtn")?.addEventListener("click", async () => {
  const m = document.getElementById("reportMonthInput")?.value || todayISO().slice(0, 7);
  try {
    const r = await finance.getMonthlyReport(m);
    const body = document.getElementById("reportBody");
    if (body) body.innerHTML = `<div class="mf-grid" style="margin-top:12px;"><div class="mf-box"><div class="eyebrow">Income</div><div class="mf-val mono">${esc(formatMoney(r.totalIncome, session.currency))}</div></div><div class="mf-box"><div class="eyebrow">Expense</div><div class="mf-val mono">${esc(formatMoney(r.totalOutflow ?? r.totalExpense, session.currency))}</div></div><div class="mf-box"><div class="eyebrow">Net Savings</div><div class="mf-val mono">${esc(formatMoney(r.netCashFlow ?? r.netSavings, session.currency))}</div></div></div>`;
  } catch (err) { toast.error(err.message); }
});
document.getElementById("emailReportBtn")?.addEventListener("click", async () => { try { await finance.emailMonthlyReport(document.getElementById("reportMonthInput")?.value || todayISO().slice(0, 7)); toast.show("Monthly report emailed"); } catch (err) { toast.error(err.message); } });

document.getElementById("saveProfBtn")?.addEventListener("click", async () => {
  const name = document.getElementById("profName").value.trim(), currency = document.getElementById("profCurrency").value;
  try { await finance.updateProfile({ name, username: name }); await finance.updateCurrency(currency); session.save({ name, currency }); if (welcome) welcome.textContent = name; renderAll(); toast.show("Profile saved"); } catch (err) { toast.error(err.message); }
});
document.getElementById("savePinBtn")?.addEventListener("click", async () => { const pin = document.getElementById("secPinInput").value.trim(); if (pin.length < 4) return toast.error("Enter 4–8 digits"); try { await finance.updateSecurityPin(pin); document.getElementById("secPinInput").value = ""; toast.show("Security PIN updated"); } catch (err) { toast.error(err.message); } });
document.getElementById("avatarFile")?.addEventListener("change", async (e) => { const f = e.target.files?.[0]; if (!f) return; try { await finance.uploadAvatar(f); toast.show("Avatar updated"); } catch (err) { toast.error(err.message); } });
document.getElementById("removeAvatarBtn")?.addEventListener("click", async () => { try { await finance.deleteAvatar(); toast.show("Avatar removed"); } catch (err) { toast.error(err.message); } });
document.getElementById("testNotifBtn")?.addEventListener("click", async () => {
  try {
    await finance.testNotification();
    soundFx.notify();
    toast.show("Test alert sent");
    void showBrowserNotification("ExpenseTracker PRO", "Test alert from Profile & Security.");
    refreshData();
  } catch (err) { toast.error(err.message); }
});
document.getElementById("deleteAccBtn")?.addEventListener("click", async () => { const ok = await uiConfirm({ eyebrow: "Danger Zone", title: "Delete Your Account?", message: "This permanently erases all expenses, incomes, budgets, and goals. This cannot be undone.", confirmText: "Continue", danger: true }); if (!ok) return; try { const conf = await uiPrompt({ eyebrow: "Final Verification", title: "Confirm Deletion", message: "Enter your account password or 6-digit Security PIN to permanently delete your account.", placeholder: "Password or 6-digit PIN", inputType: "password", confirmText: "Delete Permanently", danger: true }); if (!conf) return; const body = /^\d{6}$/.test(conf.trim()) ? { securityPin: conf.trim() } : { password: conf }; await finance.deleteAccount(body); session.clear(); window.location.replace("index.html"); } catch (err) { toast.error(err.message); } });
document.querySelectorAll("[data-logout]").forEach(b => b.addEventListener("click", async () => { await auth.logout(); window.location.replace("index.html"); }));

new CommandPalette(modal, [
  { id: "new-exp", label: "Record New Expense (+ OCR / Bank SMS)", kbd: "Enter", run: openNewExpense },
  { id: "new-inc", label: "Record New Income",                     kbd: "",      run: () => modal.open("incomeModal") },
  { id: "studio",  label: "Open Theme System & Wallpaper",         kbd: "Alt+T", run: () => modal.open("studioModal") },
  { id: "stealth", label: "Toggle Stealth Privacy Mode",           kbd: "Alt+S", run: toggleStealth },
  { id: "theme",   label: "Switch Light / Dark Mode",              kbd: "",      run: () => theme.toggleMode() },
  { id: "report",  label: "Monthly & Range Financial Reports",     kbd: "",      run: () => modal.open("reportModal") },
  { id: "notifs",  label: "Open Notifications Inbox",              kbd: "",      run: () => modal.open("notifModal") },
  { id: "cats",    label: "Manage Categories",                     kbd: "",      run: () => modal.open("categoriesModal") },
  { id: "subs",    label: "Manage Recurring Subscriptions",        kbd: "",      run: () => modal.open("subsModal") },
  { id: "help",    label: "Open ExpenseTracker User Guide",       kbd: "",      run: () => modal.open("helpGuideModal") },
  { id: "about",   label: "About ExpenseTracker PRO",             kbd: "",      run: () => modal.open("aboutSystemModal") },
]);

finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
refreshData();
mlSuite.checkHealth();
const origMlRun = mlSuite.run.bind(mlSuite);
mlSuite.run = () => origMlRun(rawSnapshot.expenses);

// Payment Method on Expense + Edit Income / Goal / Loan + Add Subscription + Verify PIN + Passkeys + Notif Prefs + Cloud Appearance Sync
let _saveAppTimer = 0;
let _saveAppInFlight = false;
let _saveAppQueued = false;
async function flushAppearanceSave() {
  if (_saveAppInFlight) { _saveAppQueued = true; return; }
  _saveAppInFlight = true;
  try {
    await finance.saveAppearance(theme.toAppearanceDto());
  } catch {
    // non-fatal background cloud sync
  } finally {
    _saveAppInFlight = false;
    if (_saveAppQueued) {
      _saveAppQueued = false;
      flushAppearanceSave();
    }
  }
}
bus.on("theme:changed", (detail) => {
  if (detail?.fromCloud) return;
  clearTimeout(_saveAppTimer);
  _saveAppTimer = setTimeout(flushAppearanceSave, 450);
});

bus.on("income:edit", (id) => {
  const item = rawSnapshot.incomes.find(x => Number(x.id) === id); if (!item) return;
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
  const t = document.getElementById("incomeModalTitle"); if (t) t.textContent = "Edit Income";
  modal.open("incomeModal");
});

bus.on("goal:edit", (id) => {
  const item = rawSnapshot.goals.find(x => Number(x.id) === id); if (!item) return;
  document.getElementById("goalId").value = String(item.id);
  document.getElementById("goalName").value = item.name || "";
  document.getElementById("goalTarget").value = String(item.targetAmount || "");
  document.getElementById("goalCurrent").value = String(item.currentAmount || 0);
  if (document.getElementById("goalTargetDate")) document.getElementById("goalTargetDate").value = String(item.targetDate || "").slice(0, 10);
  const t = document.getElementById("goalModalTitle"); if (t) t.textContent = "Edit Savings Goal";
  modal.open("goalModal");
});

bus.on("loan:edit", (id) => {
  const item = rawSnapshot.loans.find(x => Number(x.id) === id); if (!item) return;
  document.getElementById("loanId").value = String(item.id);
  document.getElementById("loanPerson").value = item.counterparty || item.personName || "";
  document.getElementById("loanAmount").value = String(item.amount || "");
  document.getElementById("loanType").value = item.type || "LENT";
  document.getElementById("loanNote").value = item.notes || item.description || item.note || "";
  const t = document.getElementById("loanModalTitle"); if (t) t.textContent = "Edit Peer Loan";
  modal.open("loanModal");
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
      const firstCatId = rawSnapshot.categories?.[0]?.id || 1;
      await finance.createRecurring({ description: desc, amount: amt, expenseDate: todayISO(), categoryId: firstCatId, frequency: freq, isRecurring: true });
      toast.show("Recurring subscription added");
    }
    e.target.reset();
    setFieldValue("subEditId", "");
    setFieldValue("subFreq", "MONTHLY", true);
    const btn = document.getElementById("subSubmitBtn");
    if (btn) btn.textContent = "Add";
    await finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
    refreshData();
  } catch (err) { toast.error(err.message); }
});

document.getElementById("verifyPinBtn")?.addEventListener("click", async () => {
  const pin = document.getElementById("secPinInput")?.value.trim();
  if (!pin) return toast.error("Enter PIN to verify");
  try { await finance.verifySecurityPin(pin); toast.show("Security PIN verified!"); } catch (err) { toast.error(err.message); }
});

const passkeyDateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

async function loadPasskeysList() {
  const listEl = document.getElementById("passkeyList");
  const summaryEl = document.getElementById("passkeySummaryText");
  const clearBtn = document.getElementById("delPasskeyBtn");
  if (!listEl) return;
  try {
    const status = await finance.webauthnStatus();
    const creds = Array.isArray(status?.credentials) ? status.credentials : [];
    const count = Number.isFinite(status?.count) ? status.count : creds.length;
    if (clearBtn) clearBtn.hidden = !status?.enabled && count === 0;
    if (summaryEl) {
      summaryEl.textContent = count > 0
        ? `${count} passkey${count === 1 ? "" : "s"} active — add another device anytime`
        : "Sign in with fingerprint, face, phone, or security key";
    }
    if (!creds.length) {
      listEl.innerHTML = `<div style="font-size:0.75rem;color:var(--muted);">No passkeys registered on this account yet.</div>`;
      return;
    }
    listEl.innerHTML = creds.map((c, idx) => {
      const label = esc(c.label || `Passkey #${idx + 1}`);
      const added = c.createdAt ? `Added ${passkeyDateFmt.format(new Date(c.createdAt))}` : "";
      const used = c.lastUsedAt ? ` · Last used ${passkeyDateFmt.format(new Date(c.lastUsedAt))}` : "";
      return `<div class="passkey-item">
        <div class="passkey-item-meta">
          <strong>${label}</strong>
          <small>${esc(added + used)}</small>
        </div>
        <button type="button" class="btn btn-sm" data-del-passkey="${esc(String(c.id))}">Remove</button>
      </div>`;
    }).join("");
  } catch {
    if (summaryEl) summaryEl.textContent = "Unable to load registered passkeys";
  }
}

document.getElementById("regPasskeyBtn")?.addEventListener("click", async () => {
  const labelInput = document.getElementById("passkeyLabelInput");
  try {
    await finance.registerPasskey(labelInput?.value || "");
    if (labelInput) labelInput.value = "";
    toast.show("Biometric Passkey registered");
    await loadPasskeysList();
  } catch (err) { toast.error(err.message); }
});
document.getElementById("passkeyList")?.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-del-passkey]");
  if (!btn) return;
  try {
    await finance.webauthnDeleteOne(btn.dataset.delPasskey);
    toast.show("Passkey removed");
    await loadPasskeysList();
  } catch (err) { toast.error(err.message); }
});
document.getElementById("delPasskeyBtn")?.addEventListener("click", async () => {
  try {
    await finance.webauthnDelete();
    toast.show("All passkeys removed");
    await loadPasskeysList();
  } catch (err) { toast.error(err.message); }
});

document.getElementById("saveNotifPrefsBtn")?.addEventListener("click", async () => {
  try {
    await finance.saveNotifPrefs({ emailAlerts: Boolean(document.getElementById("prefEmailAlerts")?.checked), weeklyDigest: Boolean(document.getElementById("prefWeeklyDigest")?.checked) });
    toast.show("Notification preferences saved");
  } catch (err) { toast.error(err.message); }
});

// Custom Luxury Cursor, Tactile Sound FX & Power-User Shortcuts (?, N, Alt+M)
initLuxuryCursor();
const soundFx = new SoundFx();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

function syncSoundControls() {
  const pref = document.getElementById("prefSoundFx");
  if (pref) pref.checked = soundFx.enabled;
  const btn = document.getElementById("soundToggleBtn");
  if (btn) {
    btn.style.opacity = soundFx.enabled ? "1" : "0.52";
    btn.title = soundFx.enabled ? "Sound FX On (Alt+M to mute)" : "Sound FX Muted (Alt+M to unmute)";
  }
}
syncSoundControls();

document.getElementById("prefSoundFx")?.addEventListener("change", (e) => {
  const on = soundFx.setEnabled(e.target.checked);
  if (on) soundFx.notify();
  syncSoundControls();
  toast.show(on ? "Alert & Sound FX enabled" : "Alert & Sound FX muted");
});

document.getElementById("soundToggleBtn")?.addEventListener("click", () => {
  const on = soundFx.toggle();
  syncSoundControls();
  toast.show(on ? "Tactile Sound FX enabled" : "Tactile Sound FX muted");
});
document.addEventListener("click", (e) => {
  if (e.target.closest(".nav-btn, .slicer-pill, .leg-btn, .preset-btn, #calcKeys button")) soundFx.click();
});
document.addEventListener("keydown", (e) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
  if (e.altKey && e.key.toLowerCase() === "m") { e.preventDefault(); const on = soundFx.toggle(); syncSoundControls(); toast.show(on ? "Sound FX enabled" : "Sound FX muted"); }
  else if (!typing && e.key === "?") { e.preventDefault(); modal.open("shortcutsModal"); }
  else if (!typing && e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); openNewExpense(); }
});

// Scroll Up / Down Quick-Jump Arrows
document.getElementById("scrollTopBtn")?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
document.getElementById("scrollBottomBtn")?.addEventListener("click", () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }));

// Visual 12-Month + Year Chip Report Picker
(() => {
  const yrWrap = document.getElementById("reportYearChips");
  const moWrap = document.getElementById("reportMonthGrid");
  const inp = document.getElementById("reportMonthInput");
  if (!yrWrap || !moWrap) return;
  let selYr = new Date().getFullYear();
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const renderPicker = () => {
    yrWrap.innerHTML = [selYr - 1, selYr, selYr + 1].map(y => `<button type="button" class="slicer-pill ${y === selYr ? "active" : ""}" data-ryr="${y}">${y}</button>`).join("");
    moWrap.innerHTML = months.map((m, i) => `<button type="button" class="btn btn-xs" data-rmo="${String(i + 1).padStart(2, "0")}">${m}</button>`).join("");
  };
  yrWrap.addEventListener("click", e => { const b = e.target.closest("[data-ryr]"); if (b) { selYr = Number(b.dataset.ryr); renderPicker(); } });
  moWrap.addEventListener("click", e => {
    const b = e.target.closest("[data-rmo]");
    if (!b || !inp) return;
    inp.value = `${selYr}-${b.dataset.rmo}`;
    document.getElementById("loadReportBtn")?.click();
  });
  renderPicker();
})();

// Typography Font Choice Switcher
document.getElementById("fontChoiceSelect")?.addEventListener("change", (e) => {
  const v = e.target.value;
  const r = document.documentElement.style;
  if (v === "modern") { r.setProperty("--font-display", '"DM Sans", system-ui, sans-serif'); r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif'); }
  else if (v === "mono") { r.setProperty("--font-display", '"IBM Plex Mono", monospace'); r.setProperty("--font-sans", '"IBM Plex Mono", monospace'); }
  else { r.setProperty("--font-display", '"Cormorant Garamond", Georgia, serif'); r.setProperty("--font-sans", '"DM Sans", system-ui, sans-serif'); }
  toast.show("Typography updated");
});

initCustomSelects();

initCustomNumberSteppers();
initSmartModals();

// Silky Theme & Palette Cross-Fade + Tab Panel Glide
// v76: instant 1-frame theme switch (zero compositor lag)
document.addEventListener("click", (e) => {
  const tab = e.target.closest(".tab-btn, [data-ledger-tab], [data-plan-tab], [data-ml-mode]");
  if (!tab) return;
  const host = tab.closest(".card, section");
  if (!host) return;
  requestAnimationFrame(() => {
    host.querySelectorAll(".tab-pane:not([hidden]), .ledger-list, .plan-grid, #mlResultBox").forEach((pane) => {
      pane.classList.remove("tab-panel-enter");
      void pane.offsetWidth;
      pane.classList.add("tab-panel-enter");
    });
  });
});

// Spatial 3D Vault Inspect Mode (Alt+V or topbar 3D button)
const setSpatialInspect = (on) => {
  document.body.classList.toggle("spatial-inspect", on);
  document.body.classList.toggle("spatial-interactive", on);
  if (on) bus.emit("spatial:burst");
};
document.getElementById("spatialInspectBtn")?.addEventListener("click", () => {
  setSpatialInspect(!document.body.classList.contains("spatial-inspect"));
});
document.getElementById("exitSpatialBtn")?.addEventListener("click", () => setSpatialInspect(false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("spatial-inspect")) setSpatialInspect(false);
  if (e.altKey && e.key.toLowerCase() === "v") { e.preventDefault(); setSpatialInspect(!document.body.classList.contains("spatial-inspect")); }
});

// Monthly HTML Statement Preview & Download (Exact ?year=Y&month=M Spring Boot Contract)
document.getElementById("previewMonthlyHtmlBtn")?.addEventListener("click", async () => {
  const ym = document.getElementById("reportMonthInput")?.value || new Date().toISOString().slice(0, 7);
  try {
    const raw = await finance.getMonthlyReportHtml(ym);
    const htmlText = raw instanceof Blob ? await raw.text() : String(raw || "");
    openReportPreview({ title: `Monthly Statement (${ym})`, kind: "html", content: htmlText, filename: `expense-report-${ym}.html` });
  } catch (err) { toast.error(err.message || "Could not load HTML report"); }
});

document.getElementById("previewFullPdfBtn")?.addEventListener("click", async () => {
  try {
    const blob = await finance.exportBlob("report", "pdf");
    openReportPreview({ title: "Full Executive Financial Report (PDF)", kind: "pdf", content: blob, filename: "expense-tracker-report.pdf" });
  } catch (err) { toast.error(err.message || "Could not load PDF report"); }
});

document.getElementById("previewFullExcelBtn")?.addEventListener("click", async () => {
  try {
    const blob = await finance.exportBlob("report", "excel");
    await openReportPreview({ title: "Full Executive Workbook (.xlsx)", kind: "xlsx", content: blob, filename: "expense-tracker-report.xlsx" });
  } catch (err) { toast.error(err.message || "Could not load Excel report"); }
});

document.getElementById("previewRangeExcelBtn")?.addEventListener("click", async () => {
  const from = document.getElementById("rangeFrom")?.value;
  const to = document.getElementById("rangeTo")?.value;
  if (!from || !to) return toast.error("Select From and To dates");
  try {
    const blob = await finance.exportRangeBlob(from, to, "excel");
    await openReportPreview({ title: `Range Workbook (${from} to ${to})`, kind: "xlsx", content: blob, filename: `report-${from}-to-${to}.xlsx` });
  } catch (err) { toast.error(err.message || "Could not load range Excel"); }
});

document.getElementById("previewRangePdfBtn")?.addEventListener("click", async () => {
  const from = document.getElementById("rangeFrom")?.value;
  const to = document.getElementById("rangeTo")?.value;
  if (!from || !to) return toast.error("Select From and To dates");
  try {
    const blob = await finance.exportRangeBlob(from, to, "pdf");
    openReportPreview({ title: `Range Report (${from} to ${to})`, kind: "pdf", content: blob, filename: `report-${from}-to-${to}.pdf` });
  } catch (err) { toast.error(err.message || "Could not load range PDF"); }
});
document.getElementById("downloadMonthlyHtmlBtn")?.addEventListener("click", async () => {
  const ym = document.getElementById("reportMonthInput")?.value || new Date().toISOString().slice(0, 7);
  try {
    const raw = await finance.getMonthlyReportHtml(ym);
    const htmlText = raw instanceof Blob ? await raw.text() : String(raw || "");
    await openReportPreview({ title: `Monthly Statement (${ym})`, kind: "html", content: htmlText, filename: `monthly-report-${ym}.html` });
  } catch (err) { toast.error(err.message); }
});

// v49: Directional Money Flow Month Transitions + What-If Gain Pulse + Slicer Cascade
document.getElementById("mfPrev")?.addEventListener("click", () => {
  const b = document.getElementById("mfBody");
  if (!b) return;
  b.classList.remove("mf-slide-next", "mf-slide-prev");
  void b.offsetWidth;
  b.classList.add("mf-slide-prev");
});
document.getElementById("mfNext")?.addEventListener("click", () => {
  const b = document.getElementById("mfBody");
  if (!b) return;
  b.classList.remove("mf-slide-next", "mf-slide-prev");
  void b.offsetWidth;
  b.classList.add("mf-slide-next");
});
["whatIfTrim", "whatIfBoost"].forEach((id) => {
  document.getElementById(id)?.addEventListener("input", () => {
    ["whatIfMonthlyGain", "whatIfYearlyGain"].forEach((bid) => {
      const el = document.getElementById(bid);
      if (!el) return;
      el.classList.remove("badge-pulse-pop");
      void el.offsetWidth;
      el.classList.add("badge-pulse-pop");
    });
  });
});


// Plug-and-play dashboard feature registrations (DI + OCP)
initAiInsightsEnricher({
  finance,
  bus,
  getSnapshot: () => rawSnapshot,
  getCurrency: () => session.currency || "INR",
  formatMoney,
  esc,
});

const notificationsPlugin = initLiveNotifications({
  finance,
  session,
  soundFx,
  toast,
  getSnapshot: () => rawSnapshot,
  renderList: renderNotificationsListDom,
});

// v92: Calm 3-Tab Profile & Security Modal switcher
document.getElementById("profileTabs")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-prof-tab]");
  if (!b) return;
  const tab = b.dataset.profTab;
  document.querySelectorAll("#profileTabs [data-prof-tab]").forEach(x => x.classList.toggle("active", x === b));
  document.querySelectorAll("#profileModal [data-prof-panel]").forEach(p => { p.hidden = p.dataset.profPanel !== tab; });
  if (tab === "security") loadPasskeysList();
});

const expenseAiPlugin = initExpenseAutoCategory({
  finance,
  bus,
  toast,
  getSnapshot: () => rawSnapshot,
  esc,
});

mountImportTemplateButton({ toast });
