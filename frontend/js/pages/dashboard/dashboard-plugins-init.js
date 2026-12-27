/**
 * @module pages/dashboard-plugins-init
 * @description Plug-and-play dashboard feature plugin registration and Command Palette
 * wiring extracted from {@link ./dashboard-page} (SRP + OCP).
 */
import { initAiInsightsEnricher } from "../../features/ledger/ai-insights-plugin.js";
import { initLiveNotifications } from "../../features/workspace/notifications-plugin.js";
import { initExpenseAutoCategory } from "../../features/ledger/expense-ai-plugin.js";
import { initExpenseCrud } from "../../features/ledger/expense-crud-plugin.js";
import { initDashboardChrome } from "../../features/workspace/dashboard-chrome-plugin.js";
import { mountImportTemplateButton } from "../../features/transfer/import-template-plugin.js";
import { initReportsAndTransfers } from "../../features/transfer/reports-plugin.js";
import { initProfileSecurity } from "../../features/workspace/profile-security-plugin.js";
import { initSubscriptionsAndCategories } from "../../features/ledger/subscriptions-categories-plugin.js";
import { initPlanningCrud } from "../../features/ledger/planning-crud-plugin.js";
import { CommandPalette } from "../../components/tools/command-palette.js";
import { openReportPreview } from "../../ui/reports/report-viewer.js";
import { uiPrompt, uiConfirm } from "../../ui/dialog.js";
import { formatMoney, todayISO, esc } from "../../core/formatters.js";
import { kindOfIncome } from "../../core/finance-math.js";

/**
 * Registers all dashboard feature plugins and the Command Palette using DI.
 */
export function initDashboardPlugins({
  auth,
  finance,
  bus,
  session,
  theme,
  modal,
  toast,
  soundFx,
  ring3D,
  charts,
  mlSuite,
  getSnapshot,
  setFieldValue,
  resetIncomeModal,
  renderNotificationsListDom,
  burstConfetti,
  renderAll,
  refreshData,
}) {
  let expenseAiPlugin = null;

  const { openNewExpense } = initExpenseCrud({
    finance,
    bus,
    modal,
    toast,
    soundFx,
    uiConfirm,
    getSnapshot,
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
    getSnapshot,
    getCurrency: () => session.currency || "INR",
    formatMoney,
    esc,
  });

  const notificationsPlugin = initLiveNotifications({
    finance,
    session,
    soundFx,
    toast,
    getSnapshot,
    renderList: renderNotificationsListDom,
  });

  const subsCatsPlugin = initSubscriptionsAndCategories({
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
    getSnapshot,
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
    getSnapshot,
    isMlOnline: () => mlSuite.isOnline,
    esc,
  });

  mountImportTemplateButton({ toast });

  return { commandPalette, notificationsPlugin, subsCatsPlugin };
}
