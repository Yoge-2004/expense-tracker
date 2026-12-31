/**
 * @module tests/frontend.batch20-world-cursor-dash-adutil.unit
 * @description Unit tests for LivingWorld, initLuxuryCursor, dashboard-page boot,
 * and createAdminUtilitiesPanel.
 * Run with: node --test frontend/tests/frontend.batch20-world-cursor-dash-adutil.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");

const STUBS = {
  "living-world-renderer.js": `
    export function stepWaterColumns() {}
    export function renderCaustics() {}
    export function renderWaterBody() {}
    export function stepAndRenderBubbles() {}
    export function stepAndRenderBuoys() {}
    export function stepAndRenderFish() {}
  `,
  "admin-tabs.js": `export function applyRbacMatrix(p, r) { globalThis.__RBAC = [p, r]; }`,
  "admin-logs.js": `
    export function unwrapList(v) { return Array.isArray(v) ? v : (v?.items || []); }
    export function renderStructuredLogLine(l) { return "<div class='log-entry'>" + String(l) + "</div>"; }
    export function formatUptime(t) { return t?.uptimeSeconds ? "Uptime: " + t.uptimeSeconds + "s" : ""; }
  `,
  "html-partials.js": `export async function mountHtmlPartials() {}`,
  "smart-modals.js": `export function initSmartModals() {}`,
  "dashboard-scene.js": `export class DashboardSpatialScene {}`,
  "ambient-backdrop.js": `export function initAmbientBackdrop() {}`,
  "custom-number.js": `export function initCustomNumberSteppers() {}`,
  "custom-select.js": `export function initCustomSelects() {}`,
  "heatmap-view.js": `export class HeatmapView { render() {} }`,
  "calendar-modal.js": `export class CalendarPickerModal { dispose() { globalThis.__DP_DISPOSED = (globalThis.__DP_DISPOSED || 0) + 1; } }`,
  "what-if-simulator.js": `export class WhatIfSimulator { render() {} }`,
  "cursor.js": `export function initLuxuryCursor() {}`,
  "sound-fx.js": `export class SoundFx {}`,
  "session-store.js": `export class SessionStore { constructor() { this.isAuthed = true; this.currency = "USD"; this.userName = "Alex"; } }`,
  "http-client.js": `export class HttpClient {}`,
  "auth-service.js": `export class AuthService { async migrateLegacySession() {} }`,
  "finance-service.js": `export function resourcesAffectedBy(kind) { return kind === "recurring-expense" ? ["expenses", "recurring", "budgets", "notifications"] : ["expenses", "budgets", "notifications"]; } export class FinanceService { async getAppearance() { return {}; } async loadAll(resources) { globalThis.__DP_LOADED = true; if (globalThis.__DP_LOAD_ALL) return globalThis.__DP_LOAD_ALL(resources); return { expenses: [{ id: 1, amount: 50, recurring: true }], incomes: [{ id: 1, amount: 200 }], budgets: [], goals: [], loans: [], recurring: [], categories: [], notifications: [], loadState: { expenses: { status: "error", error: "offline" } } }; } }`,
  "theme-engine.js": `export class ThemeEngine { hydrateFromCloud() {} }`,
  "toast.js": `export class ToastService { show() {} error() {} }`,
  "tooltip.js": `export function initTooltips() {}`,
  "modal.js": `export class ModalManager { open() {} }`,
  "ring-3d.js": `export class AllocationRing3D { render() {} }`,
  "cashflow-bars-3d.js": `export class CashflowBars3D { render() {} }`,
  "workspace-customizer.js": `export function initWorkspaceCustomizer() {}`,
  "tilt-3d.js": `export function initSpatialMotion() {}`,
  "kpi-bento.js": `export class KpiBento { render() {} }`,
  "insights-view.js": `export class InsightsView { render() {} }`,
  "money-flow.js": `export class MoneyFlow { render() {} }`,
  "slicers-bar.js": `export class SlicersBar { constructor(bus) { globalThis.__DP_BUS = bus; } apply(s) { return s; } }`,
  "smart-pulse.js": `export class SmartPulseBar { update() {} setSpatialFilter() {} }`,
  "ml-suite.js": `export class MlSuite { async run() {} async checkHealth() { return true; } }`,
  "charts-view.js": `export class ChartsView { render() { globalThis.__DP_CHARTS = (globalThis.__DP_CHARTS || 0) + 1; } }`,
  "ledger-view.js": `export class LedgerView { render() { globalThis.__DP_LEDGER = (globalThis.__DP_LEDGER || 0) + 1; } }`,
  "planning-view.js": `export class PlanningView { render() {} }`,
  "calculator-widget.js": `export class CalculatorWidget { dispose() {} }`,
  "theme-studio.js": `export class ThemeStudio { dispose() {} }`,
  "dashboard-dom-helpers.js": `export function burstConfetti() {} export function hydrateDashboardIdentityAndPalette() {} export function resetIncomeModal() {} export function setFieldValue() {} export function syncAmountFilterPlaceholders() {}`,
  "dashboard-notifications.js": `export function initDashboardNotificationsAndSync(options) { globalThis.__DP_REFRESH = options.refreshData; globalThis.__DP_SNAPSHOT = options.getSnapshot; return { renderNotificationsListDom() {}, renderNotificationsModal() {} }; }`,
  "dashboard-plugins-init.js": `export function initDashboardPlugins() { return { commandPalette: { dispose() {} }, notificationsPlugin: {}, subsCatsPlugin: { renderSubscriptionsModal() {}, syncCategorySelects() {}, renderCategoriesModal() {} } }; }`,
};

const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  const stubKey = Object.keys(STUBS).find((k) => norm.endsWith(k));
  let src = stubKey ? STUBS[stubKey] : fs.readFileSync(norm, "utf8");
  if (!stubKey) {
    const dir = path.dirname(norm);
    for (const m of [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)]) {
      src = src.replace(m[0], `${m[1]}${await toDataUrl(path.resolve(dir, m[2]))}${m[3]}`);
    }
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}
async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const { LivingWorld } = await loadBrowserEsm("spatial/viz/living-world.js");
const { initLuxuryCursor } = await import(`data:text/javascript;base64,${Buffer.from(fs.readFileSync(path.resolve(FE_JS, "ui/chrome/cursor.js"), "utf8"), "utf8").toString("base64")}`);
const { createAdminUtilitiesPanel } = await loadBrowserEsm("pages/admin/admin-utilities-panel.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tagName: tag.toUpperCase(), id: "", className: "", value: "", textContent: "", innerHTML: "",
    style: { cssText: "", opacity: "", display: "", width: "", transform: "" },
    children: [], width: 0, height: 0,
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    prepend(c) { this.children.unshift(c); }, append(...cs) { this.children.push(...cs); },
    appendChild(c) { this.children.push(c); return c; },
    getContext() { return { setTransform() {}, clearRect() {} }; },
    querySelector(s) { return this._q?.(s) || null; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev = {}) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); }, remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("LivingWorld: mounts canvas, initializes entities, reacts to finance:updated, and hides on wallpaper", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRAF = globalThis.requestAnimationFrame, origCAF = globalThis.cancelAnimationFrame, origGCS = globalThis.getComputedStyle;
  const body = makeEl("body"), html = makeEl("html"), winListeners = new Map(), busHandlers = new Map();
  let canvas = null;
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "75, 154, 171" });
  globalThis.window = {
    innerWidth: 1000, innerHeight: 600, devicePixelRatio: 1, scrollY: 0,
    matchMedia: () => ({ matches: false }),
    addEventListener: (e, fn) => (winListeners.get(e) || (winListeners.set(e, []), winListeners.get(e))).push(fn),
  };
  globalThis.document = {
    hidden: false, body, documentElement: html, addEventListener() {},
    getElementById: (id) => (id === "livingWorldCanvas" ? canvas : null),
    createElement: (t) => { const el = makeEl(t); if (t === "canvas") canvas = el; return el; },
  };
  const bus = { on: (e, fn) => busHandlers.set(e, fn) };
  const world = new LivingWorld(bus, { mode: "dashboard" });
  assert.equal(canvas.id, "livingWorldCanvas");
  assert.equal(world._buoys.length, 5); assert.equal(world._fish.length, 8); assert.equal(world._bubbles.length, 24);
  busHandlers.get("finance:updated")({ expenses: [{ amount: 200 }], incomes: [{ amount: 1000 }] });
  assert.ok(world._targetRatio > 0.22 && world._targetRatio <= 0.30);
  html.classList.add("has-wallpaper");
  world._loop();
  assert.equal(canvas.style.opacity, "0");
  (winListeners.get("pagehide") || []).forEach((fn) => fn());
  assert.equal(world._disposed, true);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRAF; globalThis.cancelAnimationFrame = origCAF; globalThis.getComputedStyle = origGCS;
});

test("initLuxuryCursor: injects precision cursor, updates reticle on pointer events, and hides on leave", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origEl = globalThis.Element, origRAF = globalThis.requestAnimationFrame, origCAF = globalThis.cancelAnimationFrame;
  const head = makeEl("head"), body = makeEl("body"), winL = new Map(), docL = new Map();
  let core = null, reticle = null; const badge = makeEl("span");
  class FakeEl { closest() { return null; } }
  globalThis.Element = FakeEl;
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; }; globalThis.cancelAnimationFrame = () => {};
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
    addEventListener: (e, fn) => (winL.get(e) || (winL.set(e, []), winL.get(e))).push(fn),
  };
  globalThis.document = {
    hidden: false, head, body,
    getElementById: (id) => ({ luxeCursorCore: core, luxeCursorReticle: reticle }[id] || null),
    createElement: (t) => { const el = makeEl(t); if (t === "div" && !core) core = el; else if (t === "div" && !reticle) { reticle = el; reticle._q = () => badge; } return el; },
    addEventListener: (e, fn) => (docL.get(e) || (docL.set(e, []), docL.get(e))).push(fn),
  };
  initLuxuryCursor();
  assert.equal(head.children.length, 1); assert.equal(body.classList.contains("custom-cursor"), true);
  const btn = new FakeEl(); btn.closest = (s) => (s.includes("button") ? btn : null);
  (winL.get("pointermove") || []).forEach((fn) => fn({ clientX: 120, clientY: 80, target: btn }));
  assert.equal(core.classList.contains("luxe-cursor-hidden"), false);
  assert.equal(core.classList.contains("is-pointer"), true);
  (winL.get("pointerdown") || []).forEach((fn) => fn()); assert.equal(core.classList.contains("is-down"), true);
  (winL.get("pointerup") || []).forEach((fn) => fn()); assert.equal(core.classList.contains("is-down"), false);
  (docL.get("pointerleave") || []).forEach((fn) => fn()); assert.equal(core.classList.contains("luxe-cursor-hidden"), true);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.Element = origEl; globalThis.requestAnimationFrame = origRAF; globalThis.cancelAnimationFrame = origCAF;
});

test("createAdminUtilitiesPanel: loads RBAC, ledger, telemetry, logs, and filters ledger rows", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window;
  const ids = {}; ["admTrendsMeta", "admExpCount", "admIncCount", "adminExpensesBody", "adminIncomesBody", "admMlQueue", "admJvmMem", "admJvmSub", "admUptimeSub", "sysTelemetryGrid", "sysLogsConsole", "adminLedgerSearch", "sysLogSearch"].forEach((k) => { ids[k] = makeEl("div"); });
  const rowA = Object.assign(makeEl("tr"), { textContent: "Swiggy lunch" }), rowB = Object.assign(makeEl("tr"), { textContent: "Cloud bill" });
  globalThis.window = {};
  globalThis.document = {
    getElementById: (id) => ids[id] || null,
    querySelectorAll: (s) => (s.includes("adminExpensesBody") ? [rowA, rowB] : []),
  };
  const panel = createAdminUtilitiesPanel({
    admin: {
      mePermissions: async () => ({ perms: ["ALL"] }),
      trends: async () => [{ label: "Nov", expenses: 5, users: 2 }],
      expenses: async () => [{ expenseDate: "2026-12-01", description: "Swiggy", amount: 120 }],
      incomes: async () => [{ incomeDate: "2026-12-02", source: "Salary", amount: 5000 }],
      telemetry: async () => ({ heapUsedMb: 128, heapMaxMb: 512, physicalRamUsedMb: 1024, physicalRamTotalMb: 4096, systemCpuPercent: 12.3, uptimeSeconds: 90 }),
      systemLogs: async () => ["INFO Booted", "WARN Slow query"],
      pendingFeedback: async () => [{ id: 1 }],
    },
    session: { role: "SUPER_ADMIN" },
    toast: { show() {}, error() {} },
    askStepUpPin: async () => null,
    triggerBlobDownload() {},
  });
  panel.bindEvents();
  await panel.loadExtendedAdminUtilities();
  assert.deepEqual(globalThis.__RBAC, [{ perms: ["ALL"] }, "SUPER_ADMIN"]);
  assert.equal(ids.admExpCount.textContent, "1"); assert.equal(ids.admIncCount.textContent, "1");
  assert.equal(ids.admMlQueue.textContent, "1"); assert.match(ids.sysTelemetryGrid.innerHTML, /Container \/ System RAM/);
  assert.match(ids.sysLogsConsole.innerHTML, /WARN Slow query/);
  ids.adminLedgerSearch.value = "swiggy"; ids.adminLedgerSearch.emit("input");
  assert.equal(rowA.style.display, ""); assert.equal(rowB.style.display, "none");
  globalThis.document = origDoc; globalThis.window = origWin;
});

test("dashboard-page: boots cleanly, hydrates data/HUD counters, and disposes mounted controllers on pagehide", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origNav = globalThis.navigator;
  const ids = { metalCardHolder: makeEl("div"), railExpCnt: makeEl("span"), mfQuickNet: makeEl("span"), ribSaved: makeEl("div"), ribDisc: makeEl("div"), ribRec: makeEl("div") };
  const mainContent = makeEl("main");
  mainContent.prepend = (el) => { globalThis.__DP_STATUS = el; };
  ids["main-content"] = mainContent;
  const winL = new Map();
  globalThis.__DP_LOADED = false; globalThis.__DP_DISPOSED = 0; globalThis.__DP_CHARTS = 0; globalThis.__DP_LEDGER = 0;
  Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
  globalThis.window = {
    location: { replace() {} },
    addEventListener: (e, fn) => (winL.get(e) || (winL.set(e, []), winL.get(e))).push(fn),
  };
  globalThis.document = {
    getElementById: (id) => ids[id] || null,
    createElement: (tag) => makeEl(tag),
    querySelector: () => null, querySelectorAll: () => [],
  };
  await loadBrowserEsm("pages/dashboard-page.js");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(globalThis.__DP_LOADED, true);
  assert.equal(ids.metalCardHolder.textContent, "ALEX");
  assert.equal(ids.railExpCnt.textContent, "1");
  assert.match(ids.mfQuickNet.textContent, /^\+/);
  assert.match(globalThis.__DP_STATUS.textContent, /Displayed balances may be incomplete/);
  const chartsBeforeSort = globalThis.__DP_CHARTS;
  globalThis.__DP_BUS.emit("slicers:changed", { changed: "sort" });
  assert.equal(globalThis.__DP_CHARTS, chartsBeforeSort);
  assert.equal(globalThis.__DP_LEDGER, 2);
  globalThis.__DP_BUS.emit("slicers:changed", { changed: "category" });
  assert.equal(globalThis.__DP_CHARTS, chartsBeforeSort + 1);

  const pending = [];
  globalThis.__DP_LOAD_ALL = (resources) => new Promise((resolve) => pending.push({ resources, resolve }));
  const resourceResult = (name, value) => ({
    [name]: value,
    loadState: { [name]: { status: "success", error: null } },
  });
  const expense = (amount) => [{ id: 9, amount, description: "Test", expenseDate: "2026-12-29", category: "FOOD" }];
  const expensesRequest = globalThis.__DP_REFRESH(["expenses"]);
  const budgetsRequest = globalThis.__DP_REFRESH(["budgets"]);
  pending[0].resolve(resourceResult("expenses", expense(101)));
  pending[1].resolve(resourceResult("budgets", [{ id: 3 }]));
  assert.equal(await expensesRequest, true);
  assert.equal(await budgetsRequest, true);
  assert.equal(globalThis.__DP_SNAPSHOT().expenses[0].amount, 101);
  assert.equal(globalThis.__DP_SNAPSHOT().budgets[0].id, 3);

  const oldExpensesRequest = globalThis.__DP_REFRESH(["expenses"]);
  const newExpensesRequest = globalThis.__DP_REFRESH(["expenses"]);
  pending[3].resolve(resourceResult("expenses", expense(202)));
  assert.equal(await newExpensesRequest, true);
  pending[2].resolve(resourceResult("expenses", expense(111)));
  assert.equal(await oldExpensesRequest, false);
  assert.equal(globalThis.__DP_SNAPSHOT().expenses[0].amount, 202);

  const stalePartialRequest = globalThis.__DP_REFRESH(["expenses"]);
  const fullRefreshRequest = globalThis.__DP_REFRESH();
  pending[4].resolve(resourceResult("expenses", expense(303)));
  assert.equal(await stalePartialRequest, false);
  const fullState = Object.fromEntries(["expenses", "incomes", "budgets", "goals", "loans", "recurring", "categories", "notifications", "loanMetrics"]
    .map((name) => [name, { status: "success", error: null }]));
  pending[5].resolve({
    expenses: expense(404), incomes: [{ id: 1, amount: 200 }], budgets: [], goals: [], loans: [],
    recurring: [], categories: [], notifications: [], loanMetrics: null, loadState: fullState,
  });
  assert.equal(await fullRefreshRequest, true);
  assert.equal(globalThis.__DP_SNAPSHOT().expenses[0].amount, 404);
  delete globalThis.__DP_LOAD_ALL;
  (winL.get("pagehide") || []).forEach((fn) => fn());
  assert.equal(globalThis.__DP_DISPOSED, 1);
  globalThis.document = origDoc; globalThis.window = origWin;
  Object.defineProperty(globalThis, "navigator", { value: origNav, configurable: true });
});
