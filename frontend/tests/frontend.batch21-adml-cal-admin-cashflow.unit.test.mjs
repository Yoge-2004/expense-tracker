/**
 * @module tests/frontend.batch21-adml-cal-admin-cashflow.unit
 * @description Final batch (21) unit tests for createAdminMlPanel, CalendarPickerModal,
 * CashflowBars3D, and admin-page boot orchestration.
 * Run with: node --test frontend/tests/frontend.batch21-adml-cal-admin-cashflow.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");

const STUBS = {
  "admin-logs.js": `
    export function unwrapList(v) { return Array.isArray(v) ? v : (v?.items || []); }
    export function formatPredictionOutput(r) { return "PRED:" + (r?.category || "OK"); }
    export function renderLogEntry(l) { return "<div class='log-entry'>" + l.level + ":" + l.msg + "</div>"; }
  `,
  "admin-ml-telemetry.js": `
    export function formatMlLogLine(l) { return "<div class='ml-line'>" + l + "</div>"; }
    export function renderMlTqdmProgress() { return "<div class='tqdm'>50%</div>"; }
  `,
  "date-segmented-input.js": `export function enhanceDateInput() {}`,
  "three.module.min.js": `
    class Obj { constructor() { this.position = { x: 0, y: 0, z: 0, set(a,b,c){this.x=a;this.y=b;this.z=c;} }; this.children = []; } add(...xs) { this.children.push(...xs); } lookAt() {} }
    export class WebGLRenderer { setPixelRatio() {} setSize() {} render() {} dispose() { this.disposed = true; } forceContextLoss() { this.lost = true; } }
    export class Scene extends Obj {}
    export class PerspectiveCamera extends Obj { updateProjectionMatrix() {} }
    export class AmbientLight extends Obj {}
    export class DirectionalLight extends Obj {}
    export class GridHelper extends Obj { constructor() { super(); this.geometry = { dispose() {} }; this.material = { opacity: 1, transparent: false, dispose() {} }; } }
    export class Group extends Obj {}
    export class Raycaster { setFromCamera() {} intersectObjects() { return globalThis.__CF_HITS || []; } }
    export class Vector2 { constructor() { this.x = 0; this.y = 0; } }
  `,
  "cashflow-bars-data.js": `
    export function aggregateLastSixMonths() { return [{ ym: "2026-12", label: "Dec", inc: 1000, exp: 400 }]; }
    export function buildCashflowCardMarkup() { return "<canvas id='cashflow3dCanvas'></canvas>"; }
    export function buildCashflowPillars(months, group) {
      const p = { userData: { ...months[0] }, geometry: { dispose() {} }, material: { emissiveIntensity: 0.14, dispose() {} } };
      group.children.push(p);
      return [p];
    }
  `,
  "session-store.js": `export class SessionStore { constructor() { this.isAuthed = true; this.role = "ADMIN"; } }`,
  "http-client.js": `export class HttpClient {}`,
  "admin-service.js": `
    export class AdminService {
      async summary() { globalThis.__AP_SUM = true; return { totalUsers: 7, totalExpensesCount: 42, activeUsers: 5, dbType: "SQLite", dbStatus: "UP" }; }
      async users() { return [{ id: 1, enabled: true }]; }
      async auditLogs() { return [{ action: "LOGIN", actor: "admin" }]; }
    }
  `,
  "admin-tabs.js": `export function createAdminTabRegistry() { const r = { register() { return r; }, bind() {}, getActiveTab() { return "users"; } }; return r; }`,
  "admin-ml-panel.js": `export function createAdminMlPanel() { return { bindEvents() {}, loadMlStats: async () => {}, isRetrainPolling: () => false, dispose() { globalThis.__AP_ML_DISP = true; } }; }`,
  "admin-resilience-panel.js": `export function createAdminResiliencePanel() { return { bindEvents() {}, loadResilience: async () => {} }; }`,
  "admin-utilities-panel.js": `export function createAdminUtilitiesPanel() { return { bindEvents() {}, loadExtendedAdminUtilities: async () => { globalThis.__AP_UTIL = true; } }; }`,
  "admin-user-modals.js": `export function createAdminUserModals() { return { bindEvents() {}, isActionMenuOpen: () => false }; }`,
  "admin-users-panel.js": `export function createAdminUsersPanel() { return { bindEvents() {}, renderUsers(u) { globalThis.__AP_USERS = u.length; }, renderRestricted() {} }; }`,
  "theme-engine.js": `export class ThemeEngine { toggleMode() {} }`,
  "toast.js": `export class ToastService { show() {} error() {} }`,
  "dialog.js": `export async function uiPrompt() { return "123456"; }`,
  "tooltip.js": `export function initTooltips() {}`,
  "dashboard-scene.js": `export class DashboardSpatialScene { dispose() { globalThis.__AP_SCENE_DISP = true; } }`,
  "ambient-backdrop.js": `export function initAmbientBackdrop() {}`,
  "tilt-3d.js": `export function initSpatialMotion() {}`,
  "cursor.js": `export function initLuxuryCursor() {}`,
  "custom-select.js": `export function initCustomSelects() {}`,
};

const dataUrlCache = new Map();
async function toDataUrl(absPath, skipStub = "") {
  const norm = path.resolve(absPath);
  const cacheKey = `${skipStub}|${norm}`; if (dataUrlCache.has(cacheKey)) return dataUrlCache.get(cacheKey);
  const stubKey = Object.keys(STUBS).find((k) => k !== skipStub && norm.endsWith(k));
  let src = stubKey ? STUBS[stubKey] : fs.readFileSync(norm, "utf8");
  if (!stubKey) {
    const dir = path.dirname(norm);
    for (const m of [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)]) {
      src = src.replace(m[0], `${m[1]}${await toDataUrl(path.resolve(dir, m[2]))}${m[3]}`);
    }
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(cacheKey, url);
  return url;
}
async function loadBrowserEsm(relPath, skipStub = "") {
  return import(await toDataUrl(path.resolve(FE_JS, relPath), skipStub));
}

const { createAdminMlPanel } = await loadBrowserEsm("pages/admin/admin-ml-panel.js", "admin-ml-panel.js");
const { CalendarPickerModal } = await loadBrowserEsm("ui/inputs/calendar-modal.js");
const { CashflowBars3D } = await loadBrowserEsm("spatial/viz/cashflow-bars-3d.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tagName: tag.toUpperCase(), id: "", className: "", value: "", type: "", textContent: "", innerHTML: "",
    dataset: {}, style: { display: "", opacity: "", cursor: "", animationPlayState: "" },
    children: [], open: false, clientWidth: 720, clientHeight: 255, scrollTop: 0, scrollHeight: 100,
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; }, prepend(c) { this.children.unshift(c); },
    showModal() { this.open = true; }, close() { this.open = false; }, dispatchEvent() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 720, height: 255, right: 720, bottom: 255 }; },
    querySelector(s) { return this._q?.(s) || null; }, querySelectorAll() { return []; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev = {}) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); }, remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("createAdminMlPanel: renders fleet/queue/logs, handles review & live test, and disposes polling", async () => {
  const origDoc = globalThis.document, origRAF = globalThis.requestAnimationFrame;
  const el = makeEl("div"), inp = Object.assign(makeEl("input"), { value: "Swiggy 300" }), out = makeEl("div"), btn = makeEl("button");
  const ids = { adminMlStats: el, mlTestPredInput: inp, mlTestPredOut: out, triggerRetrainBtn: btn };
  const reviewed = [], toasts = [];
  globalThis.requestAnimationFrame = () => 1;
  globalThis.document = { getElementById: (id) => ids[id] || null };
  const panel = createAdminMlPanel({
    admin: {
      mlStats: async () => ({ status: "ONLINE", activeModelVersion: "v3", totalFeedbackCount: 4, pendingFeedbackCount: 1, averageConfidence: 0.88 }),
      pendingFeedback: async () => [{ id: "f1", text: "Metro", predictedCategory: "OTHER", correctedCategory: "TRAVEL" }],
      retrainLogs: async () => ({ inProgress: false, fleet: [{ name: "Classifier", status: "ONLINE", accuracy: 0.92 }], terminalLogs: "epoch 1/1\n" }),
      reviewFeedback: async (id, ok) => reviewed.push([id, ok]),
      testPrediction: async () => ({ category: "FOOD" }),
    },
    toast: { show: (m) => toasts.push(m), error: (m) => toasts.push("ERR:" + m) },
  });
  panel.bindEvents();
  await panel.loadMlStats();
  assert.match(el.innerHTML, /v3/); assert.match(el.innerHTML, /Classifier/); assert.match(el.innerHTML, /88\.0%/);
  el.emit("click", { target: { closest: (s) => (s === "[data-fb-review]" ? { dataset: { fbReview: "f1", fbOk: "true" } } : null) } });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(reviewed, [["f1", true]]);
  el.emit("click", { target: { closest: (s) => (s === "#mlTestPredBtn" ? {} : null) } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(out.textContent, "PRED:FOOD");
  panel.dispose(); assert.equal(panel.isRetrainPolling(), false);
  globalThis.document = origDoc; globalThis.requestAnimationFrame = origRAF;
});

test("CalendarPickerModal: opens for date/month inputs, switches drill-down modes, and picks value", () => {
  const origDoc = globalThis.document, origDlg = globalThis.HTMLDialogElement, origMO = globalThis.MutationObserver;
  const body = makeEl("body"), sub = new Map();
  let dlg = null;
  globalThis.HTMLDialogElement = function () {}; globalThis.HTMLDialogElement.prototype = { closedBy: "" };
  globalThis.MutationObserver = class { observe() {} };
  ["#calCloseBtn", "#calPresets", "#calMonthYear", "#calPrev", "#calNext", "#calTodayBtn", "#calClearBtn", "#calBody", "#calTitle", "#calWeekdays", "#calSelectedPreview"].forEach((k) => sub.set(k, makeEl("div")));
  globalThis.document = {
    body, getElementById: (id) => (id === "customCalendarModal" ? dlg : null), querySelectorAll: () => [],
    createElement: (t) => { const el = makeEl(t); el._q = (s) => sub.get(s) || null; if (t === "dialog") dlg = el; return el; },
  };
  const picker = new CalendarPickerModal();
  const dateInp = Object.assign(makeEl("input"), { type: "date", value: "2026-12-15" });
  picker.openFor(dateInp);
  assert.equal(dlg.open, true); assert.equal(sub.get("#calTitle").textContent, "Select Date");
  sub.get("#calMonthYear").emit("click"); assert.equal(picker._mode, "months");
  sub.get("#calMonthYear").emit("click"); assert.equal(picker._mode, "years");
  sub.get("#calBody").emit("click", { target: { closest: () => ({ dataset: { iso: "2026-12-20" } }) } });
  assert.equal(dateInp.value, "2026-12-20"); assert.equal(dlg.open, false);
  globalThis.document = origDoc; globalThis.HTMLDialogElement = origDlg; globalThis.MutationObserver = origMO;
});

test("CashflowBars3D: mounts card, renders pillars, handles raycast click filter, and disposes", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRAF = globalThis.requestAnimationFrame;
  const grid = makeEl("div"), canvas = makeEl("canvas"), hud = makeEl("div"), legend = makeEl("div"), resetBtn = makeEl("button"), emitted = [];
  globalThis.requestAnimationFrame = () => 1;
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  globalThis.document = {
    documentElement: makeEl("html"),
    querySelector: (s) => (s.includes("charts-grid") ? grid : null),
    getElementById: () => null,
    createElement: () => Object.assign(makeEl("div"), { _q: (s) => ({ "#cashflow3dCanvas": canvas, "#cf3dHud": hud, "#cf3dMonthsLegend": legend, "#cf3dResetBtn": resetBtn }[s] || null) }),
  };
  const cf = new CashflowBars3D({ emit: (e, p) => emitted.push([e, p]), on() {} });
  cf.render({ expenses: [], incomes: [] }, "USD");
  assert.equal(cf._pillars.length, 1); assert.equal(legend.textContent, "Dec");
  globalThis.__CF_HITS = [{ object: cf._pillars[0] }];
  canvas.emit("click", { clientX: 100, clientY: 100 });
  assert.deepEqual(emitted, [["spatial:filter-month", { month: "2026-12", label: "Dec" }]]);
  const renderer = cf._renderer;
  cf.dispose(); assert.equal(cf._renderer, null); assert.equal(renderer.lost, true);
  delete globalThis.__CF_HITS;
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRAF;
});

test("admin-page: boots console, hydrates KPI summary and users count, and disposes on pagehide", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window;
  const ids = { admUsers: makeEl("div"), admExpenses: makeEl("div"), admIncomes: makeEl("div"), admHealth: makeEl("div") };
  const winL = new Map();
  globalThis.__AP_SUM = false; globalThis.__AP_UTIL = false; globalThis.__AP_ML_DISP = false; globalThis.__AP_SCENE_DISP = false;
  globalThis.window = {
    location: { replace() {} },
    addEventListener: (e, fn) => (winL.get(e) || (winL.set(e, []), winL.get(e))).push(fn),
  };
  globalThis.document = {
    hidden: false, activeElement: null, addEventListener() {},
    getElementById: (id) => ids[id] || null,
    querySelector: () => null, querySelectorAll: () => [],
  };
  await loadBrowserEsm("pages/admin-page.js");
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(globalThis.__AP_SUM, true); assert.equal(globalThis.__AP_UTIL, true);
  assert.equal(ids.admUsers.textContent, "7"); assert.equal(ids.admExpenses.textContent, "42");
  assert.equal(ids.admHealth.textContent, "SQLite · UP"); assert.equal(globalThis.__AP_USERS, 1);
  (winL.get("pagehide") || []).forEach((fn) => fn());
  assert.equal(globalThis.__AP_SCENE_DISP, true); assert.equal(globalThis.__AP_ML_DISP, true);
  globalThis.document = origDoc; globalThis.window = origWin;
});
