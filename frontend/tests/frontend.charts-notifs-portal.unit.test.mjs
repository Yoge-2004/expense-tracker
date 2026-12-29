/**
 * @module tests/frontend.charts-notifs-portal.unit
 * @description Unit tests for ambient-backdrop, custom-select-portal, ChartsView,
 * and dashboard-notifications.
 * Run with: node --test frontend/tests/frontend.charts-notifs-portal.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  let src = fs.readFileSync(norm, "utf8");
  const dir = path.dirname(norm);
  for (const m of [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)]) {
    src = src.replace(m[0], `${m[1]}${await toDataUrl(path.resolve(dir, m[2]))}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}
async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const { initAmbientBackdrop } = await loadBrowserEsm("spatial/ambient-backdrop.js");
const { ensureCustomSelectStyles, positionSelectPortal, renderSelectOptions } = await loadBrowserEsm("ui/inputs/custom-select-portal.js");
const { ChartsView } = await loadBrowserEsm("components/analytics/charts-view.js");
const { initDashboardNotificationsAndSync } = await loadBrowserEsm("pages/dashboard/dashboard-notifications.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map();
  return {
    tag, id: "", className: "", textContent: "", innerHTML: "", style: {}, children: [], scrollTop: 99,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; },
    prepend(c) { this.children.unshift(c); },
    addEventListener(e, fn) { listeners.set(e, fn); },
    emit(e, ev) { return listeners.get(e)?.(ev); },
    querySelector(s) { return this._q?.(s) || null; },
  };
}

test("ambient-backdrop: creates reduced and full stages idempotently", () => {
  const origDoc = globalThis.document, origWin = globalThis.window;
  let stage = null;
  const body = makeEl("body");
  globalThis.document = {
    body,
    getElementById: (id) => (id === "ambientStage" ? stage : null),
    createElement: (t) => { stage = makeEl(t); return stage; },
  };
  globalThis.window = { innerWidth: 1200, matchMedia: () => ({ matches: false }) };
  initAmbientBackdrop();
  assert.equal(stage.getAttribute("aria-hidden"), "true");
  assert.match(stage.innerHTML, /ambient-grid/);
  initAmbientBackdrop();
  assert.equal(body.children.length, 1);

  stage = null;
  globalThis.window = { innerWidth: 500, matchMedia: () => ({ matches: true }) };
  initAmbientBackdrop();
  assert.doesNotMatch(stage.innerHTML, /ambient-grid/);
  globalThis.document = origDoc; globalThis.window = origWin;
});

test("custom-select-portal: injects styles once, positions up/down within viewport, and filters options", () => {
  const origDoc = globalThis.document, origWin = globalThis.window;
  const head = makeEl("head");
  let styleEl = null;
  globalThis.document = {
    head,
    getElementById: (id) => (id === "customSelectStyles" ? styleEl : null),
    createElement: (t) => { styleEl = makeEl(t); return styleEl; },
  };
  assert.equal(ensureCustomSelectStyles(), true);
  assert.equal(ensureCustomSelectStyles(), false);
  assert.equal(head.children.length, 1);

  globalThis.window = { innerWidth: 400, innerHeight: 500, visualViewport: { width: 400, height: 500, offsetTop: 0 } };
  const portal = makeEl("div");
  positionSelectPortal(portal, null, 3, false);
  positionSelectPortal(portal, { getBoundingClientRect: () => ({ left: 300, top: 440, bottom: 470, width: 120 }) }, 10, true);
  assert.equal(portal.style.width, "220px");
  assert.equal(portal.style.left, "170px");
  assert.ok(parseFloat(portal.style.top) < 440);

  const listEl = makeEl("div");
  portal._q = (s) => (s === ".cselect-list" ? listEl : null);
  const sel = { value: "b", options: [{ value: "a", textContent: "Alpha" }, { value: "b", textContent: "Beta" }] };
  renderSelectOptions(portal, sel, "bet");
  assert.match(listEl.innerHTML, /aria-selected="true"/);
  assert.doesNotMatch(listEl.innerHTML, /Alpha/);
  assert.equal(portal.scrollTop, 0);
  renderSelectOptions(portal, sel, "zzz");
  assert.match(listEl.innerHTML, /No matches/);
  globalThis.document = origDoc; globalThis.window = origWin;
});

test("ChartsView: draws all 5 charts, handles dirty theme refresh, and skips when Chart is missing", () => {
  const origDoc = globalThis.document, origChart = globalThis.Chart, origGCS = globalThis.getComputedStyle, origTO = globalThis.setTimeout, origCT = globalThis.clearTimeout;
  const created = [];
  let destroyed = 0;
  class FakeChart {
    constructor(canvas, cfg) { this.canvas = canvas; this.cfg = cfg; created.push(this); }
    destroy() { destroyed++; }
  }
  const canvases = {};
  ["categoryChart", "trendChart", "recurringChart", "dayOfWeekChart", "budgetVsActualChart"].forEach((id) => {
    canvases[id] = { id, offsetParent: null };
  });
  globalThis.document = { documentElement: {}, getElementById: (id) => canvases[id] || null };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
  globalThis.setTimeout = (fn) => { fn(); return 1; };
  globalThis.clearTimeout = () => {};
  const listeners = new Map();
  const bus = { on: (e, fn) => listeners.set(e, fn) };

  const cv = new ChartsView(bus);
  globalThis.Chart = undefined;
  cv.render({ expenses: [] });
  assert.equal(created.length, 0);

  globalThis.Chart = FakeChart;
  cv.render({
    expenses: [
      { categoryName: "Food", amount: 250, expenseDate: "2026-12-20", isRecurring: true },
      { categoryName: "Travel", amount: 150, expenseDate: "2026-12-21" },
    ],
    budgets: [
      { categoryName: "Food", limit: 200, spent: 250 },
      { categoryName: "Travel", monthlyLimit: 500, spentAmount: 150 },
    ],
  });
  assert.equal(created.length, 5);
  assert.equal(created[0].cfg.type, "doughnut");
  assert.equal(created[4].cfg.data.datasets[1].backgroundColor[0], "#d67b63");

  listeners.get("theme:changed")();
  assert.equal(cv._themeDirty, true);
  cv.refreshIfDirty();
  assert.equal(cv._themeDirty, false);
  assert.equal(destroyed, 5);

  canvases.categoryChart.offsetParent = {};
  listeners.get("theme:changed")();
  assert.equal(created.length, 15);
  assert.equal(created[10].cfg.options.animation, false);

  globalThis.document = origDoc; globalThis.Chart = origChart; globalThis.getComputedStyle = origGCS;
  globalThis.setTimeout = origTO; globalThis.clearTimeout = origCT;
});

test("dashboard-notifications: renders inbox with pagination, wires actions, and debounces cloud appearance sync", async () => {
  const origDoc = globalThis.document, origTO = globalThis.setTimeout, origCT = globalThis.clearTimeout;
  const listEl = makeEl("div"), markBtn = makeEl("button"), clearBtn = makeEl("button"), testBtn = makeEl("button"), moreBtn = makeEl("button");
  const nodes = { notifList: listEl, markNotifReadBtn: markBtn, clearNotifBtn: clearBtn, sendTestNotifModalBtn: testBtn, notifLoadMoreBtn: moreBtn };
  globalThis.document = { getElementById: (id) => nodes[id] || null };
  globalThis.setTimeout = (fn) => { fn(); return 1; };
  globalThis.clearTimeout = () => {};

  const busHandlers = new Map();
  const calls = [];
  const notifs = Array.from({ length: 42 }, (_, i) => ({ id: String(i), title: `Alert ${i}`, message: "Msg", read: i > 0 }));
  const api = initDashboardNotificationsAndSync({
    finance: {
      markNotificationsRead: async () => { calls.push("read"); },
      clearNotifications: async () => { calls.push("clear"); },
      testNotification: async () => { calls.push("test"); },
      saveAppearance: async () => { calls.push("saveApp"); },
    },
    bus: { on: (e, fn) => busHandlers.set(e, fn) },
    theme: { toAppearanceDto: () => ({ mode: "dark" }) },
    toast: { show: (m) => calls.push(`toast:${m}`), error: (m) => calls.push(`err:${m}`) },
    soundFx: { notify: () => calls.push("sfx") },
    getSnapshot: () => ({ notifications: notifs }),
    getNotificationsPlugin: () => ({ handleIncoming: () => calls.push("incoming"), showBrowserNotification: () => calls.push("browser") }),
    refreshData: async () => { calls.push("refresh"); },
  });

  api.renderNotificationsModal();
  assert.match(listEl.innerHTML, /Show more \(2 remaining\)/);
  assert.ok(calls.includes("incoming"));
  moreBtn.emit("click");
  assert.doesNotMatch(listEl.innerHTML, /Show more/);

  await markBtn.emit("click");
  await clearBtn.emit("click");
  await testBtn.emit("click");
  assert.ok(calls.includes("read") && calls.includes("clear") && calls.includes("test") && calls.includes("sfx") && calls.includes("browser"));

  busHandlers.get("theme:changed")({ fromCloud: true });
  assert.equal(calls.filter((c) => c === "saveApp").length, 0);
  busHandlers.get("theme:changed")({ fromCloud: false });
  await new Promise((r) => setImmediate(r));
  assert.equal(calls.filter((c) => c === "saveApp").length, 1);

  globalThis.document = origDoc; globalThis.setTimeout = origTO; globalThis.clearTimeout = origCT;
});
