/**
 * @module pages/dashboard-page
 * @description Main dashboard page composition root coordinating KPI cards, ledgers, charts,
 * modals, notifications, live ML assistance, appearance sync, and plug-and-play feature modules.
 */
import { mountHtmlPartials } from "../core/html-partials.js";
import { initSmartModals } from "../ui/smart-modals.js";
import { DashboardSpatialScene } from "../spatial/scenes/dashboard-scene.js";
import { initAmbientBackdrop } from "../spatial/ambient-backdrop.js";
import { initCustomNumberSteppers } from "../ui/inputs/custom-number.js";
import { initCustomSelects } from "../ui/inputs/custom-select.js";
import { HeatmapView } from "../components/analytics/heatmap-view.js";
import { CalendarPickerModal } from "../ui/inputs/calendar-modal.js";
import { WhatIfSimulator } from "../components/tools/what-if-simulator.js";
import { initLuxuryCursor } from "../ui/chrome/cursor.js";
import { SoundFx } from "../ui/chrome/sound-fx.js";
import { EventBus } from "../core/event-bus.js";
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { formatMoney, todayISO } from "../core/formatters.js";
import { earnedTotal, netSpent } from "../core/finance-math.js";
import { AuthService } from "../services/auth-service.js";
import { FinanceService } from "../services/finance-service.js";
import { ThemeEngine } from "../services/theme/theme-engine.js";
import { ToastService } from "../ui/toast.js";
import { initTooltips } from "../ui/chrome/tooltip.js";
import { ModalManager } from "../ui/modal.js";
import { AllocationRing3D } from "../spatial/ring-3d.js";
import { CashflowBars3D } from "../spatial/viz/cashflow-bars-3d.js";
import { initWorkspaceCustomizer } from "../ui/chrome/workspace-customizer.js";
import { initSpatialMotion } from "../spatial/tilt-3d.js";
import { KpiBento } from "../components/analytics/kpi-bento.js";
import { InsightsView } from "../components/analytics/insights-view.js";
import { MoneyFlow } from "../components/analytics/money-flow.js";
import { SlicersBar } from "../components/ledger/slicers-bar.js";
import { SmartPulseBar } from "../components/ledger/smart-pulse.js";
import { MlSuite } from "../components/analytics/ml-suite.js";
import { ChartsView } from "../components/analytics/charts-view.js";
import { LedgerView } from "../components/ledger/ledger-view.js";
import { PlanningView } from "../components/tools/planning-view.js";
import { CalculatorWidget } from "../components/tools/calculator-widget.js";
import { ThemeStudio } from "../components/tools/theme-studio.js";
import {
  burstConfetti,
  hydrateDashboardIdentityAndPalette,
  resetIncomeModal,
  setFieldValue,
  syncAmountFilterPlaceholders,
} from "./dashboard/dashboard-dom-helpers.js";
import { initDashboardNotificationsAndSync } from "./dashboard/dashboard-notifications.js";
import { initDashboardPlugins } from "./dashboard/dashboard-plugins-init.js";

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
      ?? rawSnapshot.categories?.find((c) => /\b(other|misc|general)\b/i.test(String(c?.name || "")))?.id
      ?? rawSnapshot.categories?.[0]?.id
      ?? null;
    if (fallbackCatId == null) throw new Error("Create a category first before using quick-add.");
    await finance.createExpense({
      description: parsed.description,
      amount: parsed.amount,
      expenseDate: parsed.expenseDate,
      categoryId: fallbackCatId,
      isRecurring: Boolean(parsed.recurring),
    });
    toast.show(`Logged ${parsed.description} (${parsed.categoryName || "Expense"})`);
    await refreshData();
  },
  onFilterSpikes: () => document.querySelector('[data-flag="largeOnly"]')?.click(),
  onClearSpatial: () => document.querySelector("[data-reset-slicers]")?.click(),
});

bus.on("spatial:filter-category", ({ category }) => {
  const catSel = document.getElementById("slicerCategory");
  if (catSel && category) {
    const opt = Array.from(catSel.options).find(
      (o) => o.value.toUpperCase() === category.toUpperCase() || o.textContent.toUpperCase().includes(category.toUpperCase())
    );
    if (opt) {
      catSel.value = opt.value;
      catSel.dispatchEvent(new Event("change", { bubbles: true }));
      smartPulse.setSpatialFilter(category);
      toast.show(`3D Drill-Down: ${category}`);
    }
  }
});
bus.on("spatial:filter-month", ({ month, label }) => {
  if (document.getElementById("slicerSearch") && month) {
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
  const recOut = filtered.expenses.filter((x) => x.recurring || x.isRecurring).reduce((s, x) => s + Number(x.amount || 0), 0);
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

hydrateDashboardIdentityAndPalette({ session, theme, bus, toast });
bus.on("slicers:changed", () => renderAll());
bus.on("calculator:use", (val) => {
  document.getElementById("expId").value = "";
  document.getElementById("expAmount").value = String(val);
  document.getElementById("expDate").value = todayISO();
  modal.open("expenseModal");
});
document.querySelectorAll('[data-open-modal="incomeModal"]').forEach((b) => b.addEventListener("click", resetIncomeModal));

let notificationsPluginRef = null;
const { renderNotificationsListDom, renderNotificationsModal } = initDashboardNotificationsAndSync({
  finance, bus, theme, toast, soundFx,
  getSnapshot: () => rawSnapshot,
  getNotificationsPlugin: () => notificationsPluginRef,
  refreshData,
});

const origMlRun = mlSuite.run.bind(mlSuite);
mlSuite.run = () => origMlRun(rawSnapshot.expenses);
initCustomSelects();
initCustomNumberSteppers();
initSmartModals();

const { commandPalette, notificationsPlugin, subsCatsPlugin } = initDashboardPlugins({
  auth, finance, bus, session, theme, modal, toast, soundFx, ring3D, charts, mlSuite,
  getSnapshot: () => rawSnapshot,
  setFieldValue, resetIncomeModal, renderNotificationsListDom, burstConfetti, renderAll, refreshData,
});
notificationsPluginRef = notificationsPlugin;

const mountedControllers = [calendarPicker, calculator, themeStudio, commandPalette];
window.addEventListener("pagehide", () => {
  mountedControllers.forEach((ctrl) => ctrl?.dispose?.());
}, { once: true });

void finance.getAppearance().then((dto) => theme.hydrateFromCloud(dto)).catch(() => {});
void refreshData();
void mlSuite.checkHealth();
