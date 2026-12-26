/**
 * @module pages/dashboard-page
 * @description Main dashboard page composition root coordinating KPI cards, ledgers, charts,
 * modals, notifications, live ML assistance, appearance sync, and plug-and-play feature modules.
 */
import { CURRENCIES, populateCurrencySelect } from "../core/currencies.js";
import { mountHtmlPartials } from "../core/html-partials.js";
import { initAiInsightsEnricher } from "../features/ai-insights-plugin.js";
import { initLiveNotifications } from "../features/notifications-plugin.js";
import { initExpenseAutoCategory } from "../features/expense-ai-plugin.js";
import { initExpenseCrud } from "../features/expense-crud-plugin.js";
import { initDashboardChrome } from "../features/dashboard-chrome-plugin.js";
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
const soundFx = new SoundFx();

new DashboardSpatialScene(bus);
const ring3D = new AllocationRing3D(bus);
const cashflow3D = new CashflowBars3D(bus);
initAmbientBackdrop();
initSpatialMotion();
initTooltips();
initWorkspaceCustomizer(toast);
initLuxuryCursor();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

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
bus.on("ring:filter", (cat) => {
  const sel = document.getElementById("categoryFilter");
  if (sel) {
    sel.value = cat;
    sel.dispatchEvent(new Event("change"));
  }
});

const mlSuite = new MlSuite(finance, toast, () => rawSnapshot.expenses || []);
const charts = new ChartsView(bus);
const ledger = new LedgerView(bus);
const planning = new PlanningView(bus);
const calculator = new CalculatorWidget(bus);
const themeStudio = new ThemeStudio(theme, toast);

let rawSnapshot = { expenses: [], incomes: [], budgets: [], goals: [], loans: [], recurring: [], categories: [], notifications: [] };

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
  const mfQuick = document.getElementById("mfQuickNet");
  if (mfQuick) mfQuick.textContent = `${totIn - totOut >= 0 ? "+" : ""}${formatMoney(totIn - totOut, cur)}`;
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
document.querySelectorAll('[data-open-modal="incomeModal"]').forEach(b => b.addEventListener("click", resetIncomeModal));

// Notifications inbox modal list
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

const origMlRun = mlSuite.run.bind(mlSuite);
mlSuite.run = () => origMlRun(rawSnapshot.expenses);

initCustomSelects();
initCustomNumberSteppers();
initSmartModals();

// Plug-and-play dashboard feature registrations (DI + OCP)
let expenseAiPlugin = null;
const { openNewExpense } = initExpenseCrud({
  finance,
  bus,
  modal,
  toast,
  soundFx,
  uiConfirm,
  getSnapshot: () => rawSnapshot,
  setFieldValue,
  getExpenseAiPlugin: () => expenseAiPlugin,
  todayISO,
  burstConfetti,
  refreshData,
});

const { toggleStealth } = initDashboardChrome({
  bus,
  theme,
  modal,
  toast,
  soundFx,
  ring3D,
  charts,
  getOpenNewExpense: () => openNewExpense,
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

expenseAiPlugin = initExpenseAutoCategory({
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
