/**
 * @module pages/dashboard-page
 * @description Main dashboard page controller coordinating KPI cards, ledgers, charts, modals, notifications, live ML assistance, and appearance sync.
 */
import { CURRENCIES, populateCurrencySelect } from "../core/currencies.js";
import { mountHtmlPartials } from "../core/html-partials.js";
import { initAiInsightsEnricher } from "../features/ai-insights-plugin.js";
import { initLiveNotifications } from "../features/notifications-plugin.js";
import { initExpenseAutoCategory } from "../features/expense-ai-plugin.js";
import { mountImportTemplateButton } from "../features/import-template-plugin.js";
import { initReportsAndTransfers } from "../features/reports-plugin.js";
import { initProfileSecurity } from "../features/profile-security-plugin.js";
import { initSubscriptionsAndCategories } from "../features/subscriptions-categories-plugin.js";
import { initPlanningCrud } from "../features/planning-crud-plugin.js";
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
import { FinanceService } from "../services/finance-service.js";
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
await mountHtmlPartials();

const http = new HttpClient(session);
const auth = new AuthService(http, session);
const finance = new FinanceService(http, session);
const theme = new ThemeEngine(bus);
const toast = new ToastService();
const modal = new ModalManager();
const calendarPicker = new CalendarPickerModal();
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
    const fallbackCatId = parsed.categoryId
      ?? rawSnapshot.categories?.find(c => /\b(other|misc|general)\b/i.test(String(c?.name || "")))?.id
      ?? rawSnapshot.categories?.[0]?.id
      ?? null;
    if (fallbackCatId == null) {
      throw new Error("Create a category first before using quick-add.");
    }
    await finance.createExpense({
      description: parsed.description,
      amount: parsed.amount,
      expenseDate: parsed.expenseDate,
      categoryId: fallbackCatId,
      isRecurring: Boolean(parsed.recurring)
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
const charts = new ChartsView(bus);
const ledger = new LedgerView(bus);
const planning = new PlanningView(bus);
const calculator = new CalculatorWidget(bus);
const themeStudio = new ThemeStudio(theme, toast);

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

function syncAmountFilterPlaceholders(currency) {
  const sym = (CURRENCIES.find(c => c.code === String(currency || "INR").toUpperCase())?.symbol) || currency || "₹";
  const minEl = document.getElementById("minAmtFilter");
  const maxEl = document.getElementById("maxAmtFilter");
  if (minEl) minEl.placeholder = `Min ${sym}`;
  if (maxEl) maxEl.placeholder = `Max ${sym}`;
}

function renderAll() {
  const filtered = slicers.apply(rawSnapshot);
  const cur = session.currency;
  syncAmountFilterPlaceholders(cur);
  smartPulse.update({ expenses: filtered.expenses || [], categories: rawSnapshot.categories || [], currency: cur || "INR" });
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
  subsCatsPlugin.renderSubscriptionsModal();
  subsCatsPlugin.syncCategorySelects();
  subsCatsPlugin.renderCategoriesModal();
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
    b.setAttribute("tabindex", on ? "0" : "-1");
  });
  let visIdx = 0;
  document.querySelectorAll("[data-group]").forEach(sec => {
    const show = (g === "all" || sec.dataset.group === g);
    sec.style.display = show ? "" : "none";
    if (show) {
      sec.classList.remove("section-glide-in");
      sec.style.animationDelay = `${Math.min(visIdx * 55, 240)}ms`;
      requestAnimationFrame(() => sec.classList.add("section-glide-in"));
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
function switchNavGroupSmooth(group) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  if (!reduced && !document.hidden && typeof document.startViewTransition === "function") {
    try {
      const vt = document.startViewTransition(() => applyNavGroup(group));
      vt?.ready?.catch(() => {});
      vt?.finished?.catch(() => {});
    } catch {
      applyNavGroup(group);
    }
  } else {
    applyNavGroup(group);
  }
}
document.getElementById("railNav")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-nav-group]");
  if (btn) switchNavGroupSmooth(btn.dataset.navGroup);
});
document.getElementById("workspaceTabs")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-nav-group]");
  if (btn) switchNavGroupSmooth(btn.dataset.navGroup);
});
document.getElementById("workspaceTabs")?.addEventListener("keydown", (e) => {
  const tabs = Array.from(e.currentTarget.querySelectorAll('[role="tab"]'));
  const idx = tabs.indexOf(document.activeElement);
  if (idx < 0) return;
  let nextIdx = -1;
  if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
  else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
  else if (e.key === "Home") nextIdx = 0;
  else if (e.key === "End") nextIdx = tabs.length - 1;
  if (nextIdx >= 0) {
    e.preventDefault();
    tabs[nextIdx].focus();
    switchNavGroupSmooth(tabs[nextIdx].dataset.navGroup);
  }
});

// removed per-move card specular sheen to eliminate Intel iGPU repaint thrashing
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
  document.querySelectorAll("[data-toggle-stealth]").forEach(b => b.setAttribute("aria-pressed", on ? "true" : "false"));
  toast.show(on ? "Stealth Mode enabled (hover amounts to peek)" : "Stealth Mode disabled");
}
document.querySelectorAll("[data-toggle-stealth]").forEach(b => b.addEventListener("click", toggleStealth));
document.querySelectorAll("[data-toggle-theme]").forEach(b => b.addEventListener("click", () => theme.toggleMode()));

// Mobile Drawer & Menus
const drawer = document.getElementById("mobileDrawer"), scrim = document.getElementById("drawerScrim");
const openDrawerBtn = document.getElementById("openDrawerBtn");
const appShell = document.querySelector(".app-shell");
const setDrawer = (open) => {
  drawer?.classList.toggle("open", open);
  scrim?.classList.toggle("open", open);
  if (drawer) {
    drawer.setAttribute("aria-hidden", open ? "false" : "true");
    if (open) { drawer.removeAttribute("inert"); appShell?.setAttribute("inert", ""); drawer.querySelector("button,a")?.focus(); }
    else {
      drawer.setAttribute("inert", "");
      if (!document.querySelector("dialog[open]")) {
        appShell?.removeAttribute("inert");
        openDrawerBtn?.focus();
      }
    }
  }
};
openDrawerBtn?.addEventListener("click", () => setDrawer(true));
document.getElementById("closeDrawerBtn")?.addEventListener("click", () => setDrawer(false));
scrim?.addEventListener("click", () => setDrawer(false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !e.defaultPrevented && drawer?.classList.contains("open") && !document.querySelector("dialog[open]")) setDrawer(false);
});

const syncMenuExpanded = () => {
  document.querySelectorAll("[data-toggle-menu]").forEach(btn => {
    const panel = document.getElementById(btn.dataset.toggleMenu);
    btn.setAttribute("aria-expanded", panel?.classList.contains("open") ? "true" : "false");
  });
};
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
    syncMenuExpanded();
    return;
  }
  if (!e.target.closest(".menu-wrap")) {
    document.querySelectorAll(".menu-panel.open").forEach(p => p.classList.remove("open"));
    syncMenuExpanded();
  }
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
    const opt = expenseAiPlugin.findOption([r.category]);
    if (opt) expenseAiPlugin.applyOption(opt);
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
    modal.close("expenseModal"); burstConfetti(); soundFx.chime(); toast.show(id ? "Expense updated" : payload.isRecurring ? "Recurring commitment recorded" : "Expense recorded"); void refreshData();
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
        const opt = expenseAiPlugin.findOption([want])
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
  const item = rawSnapshot.expenses.find(x => Number(x.id) === Number(id));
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
    void refreshData();
  } catch (err) {
    toast.error(err.message);
  }
});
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

// Income, Budgets, Goals, Loans CRUD moved to features/planning-crud-plugin.js

let notifVisibleLimit = 40;
function renderNotificationsListDom() {
  const el = document.getElementById("notifList"); if (!el) return;
  const list = rawSnapshot.notifications || [];
  if (!list.length) {
    el.innerHTML = `<p class="plan-sub">All caught up — no notifications.</p>`;
    return;
  }
  const visible = list.slice(0, notifVisibleLimit);
  const moreBtn = list.length > notifVisibleLimit
    ? `<div style="display:flex;justify-content:center;padding-top:10px;"><button type="button" class="btn btn-xs" id="notifLoadMoreBtn">Show more (${list.length - notifVisibleLimit} remaining)</button></div>`
    : "";
  el.innerHTML = visible.map(n => `<div class="tx-row" style="min-height:54px;"><div><strong>${esc(n.title || "Alert")}</strong><div class="plan-sub">${esc(n.message || n.body || "")}</div></div><div style="display:flex;gap:6px;align-items:center;"><span class="badge ${n.read ? "" : "badge-warn"}">${n.read ? "Read" : "New"}</span><button type="button" class="btn btn-xs btn-danger" data-del-notif="${esc(n.id)}" title="Delete notification" aria-label="Delete notification">&times;</button></div></div>`).join("") + moreBtn;
  document.getElementById("notifLoadMoreBtn")?.addEventListener("click", () => {
    notifVisibleLimit += 40;
    renderNotificationsListDom();
  }, { once: true });
}
function renderNotificationsModal() {
  renderNotificationsListDom();
  notificationsPlugin?.handleIncoming(rawSnapshot.notifications || []);
}
document.getElementById("markNotifReadBtn")?.addEventListener("click", async () => { try { await finance.markNotificationsRead(); toast.show("Marked read"); void refreshData(); } catch (err) { toast.error(err.message); } });
document.getElementById("clearNotifBtn")?.addEventListener("click", async () => { try { await finance.clearNotifications(); toast.show("Cleared"); void refreshData(); } catch (err) { toast.error(err.message); } });
document.getElementById("sendTestNotifModalBtn")?.addEventListener("click", async () => {
  try {
    await finance.testNotification();
    soundFx.notify();
    toast.show("Test alert sent");
    void notificationsPlugin.showBrowserNotification("ExpenseTracker PRO", "Test alert from Notifications Inbox.");
    void refreshData();
  } catch (err) { toast.error(err.message); }
});

const commandPalette = new CommandPalette(modal, [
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

const origMlRun = mlSuite.run.bind(mlSuite);
mlSuite.run = () => origMlRun(rawSnapshot.expenses);

// Cloud Appearance Sync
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
      void flushAppearanceSave();
    }
  }
}
bus.on("theme:changed", (detail) => {
  if (detail?.fromCloud) return;
  clearTimeout(_saveAppTimer);
  _saveAppTimer = setTimeout(flushAppearanceSave, 450);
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
    btn.setAttribute("aria-pressed", soundFx.enabled ? "true" : "false");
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

initCustomSelects();

initCustomNumberSteppers();
initSmartModals();

// Silky Theme & Palette Cross-Fade + Tab Panel Glide
// instant 1-frame theme switch (zero compositor lag)
document.addEventListener("click", (e) => {
  const tab = e.target.closest(".tab-btn, [data-ledger-tab], [data-plan-tab], [data-ml-mode]");
  if (!tab) return;
  const host = tab.closest(".card, section");
  if (!host) return;
  requestAnimationFrame(() => {
    host.querySelectorAll(".tab-pane:not([hidden]), .ledger-list, .plan-grid, #mlResultBox").forEach((pane) => {
      pane.classList.remove("tab-panel-enter");
      requestAnimationFrame(() => pane.classList.add("tab-panel-enter"));
    });
  });
});

// Spatial 3D Vault Inspect Mode (Alt+V or topbar 3D button)
const setSpatialInspect = (on) => {
  document.body.classList.toggle("spatial-inspect", on);
  document.body.classList.toggle("spatial-interactive", on);
  document.getElementById("spatialInspectBtn")?.setAttribute("aria-pressed", on ? "true" : "false");
  if (on) bus.emit("spatial:burst");
};
document.getElementById("spatialInspectBtn")?.addEventListener("click", () => {
  setSpatialInspect(!document.body.classList.contains("spatial-inspect"));
});
document.getElementById("exitSpatialBtn")?.addEventListener("click", () => setSpatialInspect(false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !e.defaultPrevented && document.body.classList.contains("spatial-inspect") && !document.querySelector("dialog[open]")) setSpatialInspect(false);
  if (e.altKey && e.key.toLowerCase() === "v") { e.preventDefault(); setSpatialInspect(!document.body.classList.contains("spatial-inspect")); }
});

// Directional Money Flow Month Transitions + What-If Gain Pulse + Slicer Cascade
document.getElementById("mfPrev")?.addEventListener("click", () => {
  const b = document.getElementById("mfBody");
  if (!b) return;
  b.classList.remove("mf-slide-next", "mf-slide-prev");
  requestAnimationFrame(() => b.classList.add("mf-slide-prev"));
});
document.getElementById("mfNext")?.addEventListener("click", () => {
  const b = document.getElementById("mfBody");
  if (!b) return;
  b.classList.remove("mf-slide-next", "mf-slide-prev");
  requestAnimationFrame(() => b.classList.add("mf-slide-next"));
});
["whatIfTrim", "whatIfBoost"].forEach((id) => {
  document.getElementById(id)?.addEventListener("input", () => {
    ["whatIfMonthlyGain", "whatIfYearlyGain"].forEach((bid) => {
      const el = document.getElementById(bid);
      if (!el) return;
      el.classList.remove("badge-pulse-pop");
      requestAnimationFrame(() => el.classList.add("badge-pulse-pop"));
    });
  });
});


// Plug-and-play dashboard feature registrations (DI + OCP)
initAiInsightsEnricher({
  finance,
  bus,
  checkMlHealth: () => mlSuite.checkHealth(),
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

const subsCatsPlugin = initSubscriptionsAndCategories({
  finance,
  bus,
  modal,
  session,
  toast,
  getSnapshot: () => rawSnapshot,
  setFieldValue,
  formatMoney,
  todayISO,
  esc,
  refreshData,
});

initReportsAndTransfers({
  finance,
  session,
  toast,
  openReportPreview,
  todayISO,
  formatMoney,
  esc,
  refreshData,
});

initProfileSecurity({
  auth,
  finance,
  session,
  toast,
  soundFx,
  notificationsPlugin,
  uiConfirm,
  uiPrompt,
  esc,
  renderAll,
  refreshData,
});

initPlanningCrud({
  finance,
  bus,
  modal,
  toast,
  soundFx,
  getSnapshot: () => rawSnapshot,
  setFieldValue,
  resetIncomeModal,
  kindOfIncome,
  todayISO,
  burstConfetti,
  refreshData,
});

const expenseAiPlugin = initExpenseAutoCategory({
  finance,
  bus,
  toast,
  getSnapshot: () => rawSnapshot,
  isMlOnline: () => mlSuite.isOnline,
  esc,
});

mountImportTemplateButton({ toast });

const mountedControllers = [calendarPicker, calculator, themeStudio, commandPalette];
window.addEventListener("pagehide", () => {
  mountedControllers.forEach((ctrl) => ctrl?.dispose?.());
}, { once: true });

// Initial boot after every plugin and renderer is wired
void finance.getAppearance().then(dto => theme.hydrateFromCloud(dto)).catch(() => {});
void refreshData();
void mlSuite.checkHealth();
