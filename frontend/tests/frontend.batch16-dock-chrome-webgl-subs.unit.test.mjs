/**
 * @module tests/frontend.batch16-dock-chrome-webgl-subs.unit
 * @description Unit tests for initFloatingDock, initDashboardChrome,
 * SpatialEngine, and initSubscriptionsAndCategories.
 * Run with: node --test frontend/tests/frontend.batch16-dock-chrome-webgl-subs.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "dashboard-chrome-interactions.js": `export function initDashboardChromeInteractions() { return { syncSoundControls() {} }; }`,
  "finance-service.js": `export function canonicalCategoryKey(s) { return String(s || "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, ""); }`,
  "three.module.min.js": `
    class Color { constructor(v) { this.value = v; } set(v) { this.value = v; } }
    class Vec3 { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }
    class Light { constructor(c, i) { this.color = new Color(c); this.intensity = i; this.position = new Vec3(); } }
    export const ACESFilmicToneMapping = 4;
    export class WebGLRenderer {
      constructor() { this.disposed = false; }
      setPixelRatio(r) { this.pr = r; }
      setSize(w, h) { this.w = w; this.h = h; }
      render() { globalThis.__WGL_RENDERS = (globalThis.__WGL_RENDERS || 0) + 1; }
      dispose() { this.disposed = true; }
    }
    export class Scene { constructor() { this.items = []; } add(...xs) { this.items.push(...xs); } }
    export class PerspectiveCamera { constructor() { this.position = new Vec3(); } updateProjectionMatrix() { this.updated = true; } }
    export class Clock { getDelta() { return 0.016; } getElapsedTime() { return 1.5; } }
    export class AmbientLight extends Light {}
    export class DirectionalLight extends Light {}
    export class PointLight extends Light {}
  `,
};
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath); if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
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

const { initFloatingDock } = await loadBrowserEsm("ui/chrome/floating-dock.js");
const { initDashboardChrome } = await loadBrowserEsm("features/workspace/dashboard-chrome-plugin.js");
const { SpatialEngine } = await loadBrowserEsm("spatial/webgl-engine.js");
const { initSubscriptionsAndCategories } = await loadBrowserEsm("features/ledger/subscriptions-categories-plugin.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", value: "", textContent: "", innerHTML: "", dataset: {}, style: {}, children: [],
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); }, appendChild(c) { this.children.push(c); return c; },
    focus() { this.focused = true; }, click() { this.clicked = true; }, reset() { this.wasReset = true; },
    getBoundingClientRect() { return this._rect || { left: 100, right: 200, width: 42 }; },
    closest(s) { return this._closest?.(s) || null; },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev = {}) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("initFloatingDock: guards mount, magnifies on pointermove, resets on leave, and syncs nav clicks", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRAF = globalThis.requestAnimationFrame, head = makeEl("head"), body = makeEl("body");
  let dockEl = null, railClicked = false, scrolled = false;
  const navBtn = makeEl("button"); navBtn.dataset.dockNav = "analytics"; navBtn._rect = { left: 100, width: 40 };
  const railBtn = { click: () => { railClicked = true; } };
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.window = { addEventListener() {}, scrollTo: (o) => { scrolled = o.top === 0; } };
  globalThis.document = {
    head, body,
    getElementById: (id) => (id === "floatingDock" ? dockEl : null),
    querySelector: (s) => (s === ".app-shell" ? makeEl() : s.includes("analytics") ? railBtn : null),
    createElement: (t) => { const el = makeEl(t); if (t === "nav") { dockEl = el; el._qa = () => [navBtn]; } return el; },
  };
  initFloatingDock();
  assert.equal(head.children.length, 1);
  assert.equal(body.children.length, 1);
  // Idempotent guard
  initFloatingDock();
  assert.equal(body.children.length, 1);
  dockEl.emit("pointerenter"); dockEl.emit("pointermove", { clientX: 120 }); assert.match(navBtn.style.transform, /scale\(/);
  dockEl.emit("pointerleave"); assert.equal(navBtn.style.transform, "");
  dockEl.emit("click", { target: { closest: (s) => (s === "[data-dock-nav]" ? navBtn : null) } });
  assert.equal(railClicked, true); assert.equal(scrolled, true); assert.equal(navBtn.classList.contains("active"), true);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRAF;
});

test("initDashboardChrome: switches nav groups, handles tab keyboard, stealth, drawer, and dropdown menus", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRAF = globalThis.requestAnimationFrame, origST = globalThis.setTimeout, origEv = globalThis.Event;
  const glider = makeEl("div"), railNav = makeEl("div"), tabs = makeEl("div");
  const drawer = makeEl("div"), scrim = makeEl("div"), openDrawerBtn = makeEl("button"), appShell = makeEl("div");
  const menuPanel = makeEl("div"); menuPanel.id = "m1"; menuPanel._rect = { left: 100, right: 200 }; const menuToggle = makeEl("button"); menuToggle.dataset.toggleMenu = "m1";
  const secOverview = makeEl("section"); secOverview.dataset.group = "overview"; const secAnalytics = makeEl("section"); secAnalytics.dataset.group = "analytics";
  const t0 = makeEl("button"); t0.dataset.navGroup = "overview"; const t1 = makeEl("button"); t1.dataset.navGroup = "analytics"; const r1 = makeEl("button"); r1.dataset.navGroup = "analytics"; r1.dataset.idx = "2";
  const docListeners = new Map();
  let resized = false, dirtyChecked = false;
  const toasts = [];
  tabs._qa = () => [t0, t1];
  globalThis.Event = class { constructor(t) { this.type = t; } };
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.setTimeout = (fn) => { fn(); return 1; };
  globalThis.window = { innerWidth: 1200, matchMedia: () => ({ matches: true }), dispatchEvent: () => {} };
  globalThis.document = {
    body: makeEl("body"), hidden: false, activeElement: t0,
    getElementById: (id) => ({ navGlider: glider, railNav, workspaceTabs: tabs, mobileDrawer: drawer, drawerScrim: scrim, openDrawerBtn, m1: menuPanel }[id] || null),
    querySelector: (s) => (s === ".app-shell" ? appShell : s.includes('data-nav-group="analytics"') ? r1 : null),
    querySelectorAll: (s) => (s === "[data-group]" ? [secOverview, secAnalytics] : s === ".menu-panel" || s === ".menu-panel.open" ? [menuPanel] : s === "[data-toggle-menu]" ? [menuToggle] : s.includes("workspaceTabs") ? [t0, t1] : []),
    addEventListener: (e, fn) => (docListeners.get(e) || (docListeners.set(e, []), docListeners.get(e))).push(fn),
  };
  const api = initDashboardChrome({
    bus: {}, theme: { toggleMode() {} }, modal: {}, toast: { show: (m) => toasts.push(m) },
    soundFx: {}, ring3D: { resize: () => { resized = true; } }, charts: { refreshIfDirty: () => { dirtyChecked = true; } },
    getOpenNewExpense: () => () => {},
  });
  assert.equal(secOverview.style.display, ""); assert.equal(secAnalytics.style.display, "none"); assert.equal(resized, true);
  api.applyNavGroup("analytics"); assert.equal(glider.style.transform, "translateY(88px)"); assert.equal(secAnalytics.style.display, ""); assert.equal(dirtyChecked, true);
  tabs.emit("keydown", { key: "ArrowRight", currentTarget: tabs, preventDefault() {} });
  assert.equal(t1.focused, true);
  api.toggleStealth();
  assert.match(toasts[0], /enabled/);
  openDrawerBtn.emit("click"); assert.equal(drawer.classList.contains("open"), true); assert.equal(drawer.getAttribute("aria-hidden"), "false");
  (docListeners.get("keydown") || []).forEach((fn) => fn({ key: "Escape", defaultPrevented: false }));
  assert.equal(drawer.classList.contains("open"), false);
  (docListeners.get("click") || []).forEach((fn) => fn({ target: { closest: (s) => (s === "[data-toggle-menu]" ? menuToggle : null) } }));
  assert.equal(menuPanel.classList.contains("open"), true);
  assert.equal(menuToggle.getAttribute("aria-expanded"), "true");
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRAF; globalThis.setTimeout = origST; globalThis.Event = origEv;
});

test("SpatialEngine: guards narrow viewports, initializes WebGL, applies theme, runs updaters, and disposes", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origNav = globalThis.navigator, origRAF = globalThis.requestAnimationFrame, origCAF = globalThis.cancelAnimationFrame, origGCS = globalThis.getComputedStyle;
  const canvas = makeEl("canvas");
  const winListeners = new Map();
  let updates = 0;
  globalThis.__WGL_RENDERS = 0;
  globalThis.getComputedStyle = () => ({ getPropertyValue: (k) => ({ "--scene-primary": "#111111", "--scene-secondary": "#222222", "--scene-accent": "#333333" }[k] || "") });
  globalThis.requestAnimationFrame = () => 9;
  globalThis.cancelAnimationFrame = () => {};
  Object.defineProperty(globalThis, "navigator", { value: { hardwareConcurrency: 8, deviceMemory: 8 }, configurable: true });
  globalThis.window = {
    innerWidth: 500, innerHeight: 800, devicePixelRatio: 2, scrollY: 100,
    matchMedia: () => ({ matches: false }),
    addEventListener: (e, fn) => (winListeners.get(e) || (winListeners.set(e, []), winListeners.get(e))).push(fn),
  };
  globalThis.document = {
    body: makeEl("body"), hidden: false,
    documentElement: { scrollHeight: 1600, getAttribute: () => "light" },
    getElementById: () => canvas, addEventListener() {},
  };
  const narrow = new SpatialEngine("spatialCanvas"); assert.equal(narrow.active, false); assert.equal(canvas.style.display, "none");

  globalThis.window.innerWidth = 1440;
  const eng = new SpatialEngine("spatialCanvas");
  assert.equal(eng.active, true);
  eng.applyThemeColors(); assert.equal(eng.keyLight.color.value, "#111111"); assert.equal(eng.ambient.intensity, 1.1);
  const off = eng.onUpdate(() => { updates++; });
  globalThis.__WGL_RENDERS = 0;
  eng._loop();
  assert.equal(updates, 1);
  assert.equal(globalThis.__WGL_RENDERS, 1);
  off();
  (winListeners.get("scroll") || []).forEach((fn) => fn());
  assert.ok(eng.scrollRatio > 0);
  eng.dispose(); assert.equal(eng.active, false); assert.equal(eng.renderer.disposed, true);
  globalThis.document = origDoc; globalThis.window = origWin; Object.defineProperty(globalThis, "navigator", { value: origNav, configurable: true }); globalThis.requestAnimationFrame = origRAF; globalThis.cancelAnimationFrame = origCAF; globalThis.getComputedStyle = origGCS;
});

test("initSubscriptionsAndCategories: syncs selects, renders modals, and handles CRUD with duplicate guard", async () => {
  const origDoc = globalThis.document;
  const els = {
    expCategory: makeEl("select"), budCategory: makeEl("select"), incReimbCat: makeEl("select"),
    subsList: makeEl("div"), categoriesList: makeEl("div"), newSubForm: makeEl("form"),
    subEditId: makeEl("input"), subDesc: makeEl("input"), subAmt: makeEl("input"), subFreq: makeEl("select"), subSubmitBtn: makeEl("button"),
    newCategoryForm: makeEl("form"), newCatName: makeEl("input"),
  };
  const calls = [], toasts = [];
  const snap = {
    categories: [{ id: 1, name: "Food" }, { id: 2, name: "food" }],
    recurring: [{ id: 10, description: "Spotify", amount: 119, frequency: "MONTHLY", nextDueDate: "2026-12-30" }],
    expenses: [],
  };
  globalThis.document = { getElementById: (id) => els[id] || null };
  const api = initSubscriptionsAndCategories({
    finance: {
      createRecurring: async (d) => calls.push(["createSub", d.description]),
      updateRecurring: async (id, d) => calls.push(["updateSub", id, d.description]),
      deleteRecurring: async (id) => calls.push(["delSub", id]),
      createCategory: async (n) => calls.push(["createCat", n]),
      deleteCategory: async (id) => calls.push(["delCat", id]),
    },
    bus: { emit: () => {} }, modal: { close: () => {} }, session: { currency: "INR" },
    toast: { show: (m) => toasts.push(["ok", m]), error: (m) => toasts.push(["err", m]) },
    getSnapshot: () => snap, setFieldValue: (id, v) => { if (els[id]) els[id].value = v; },
    formatMoney: (n) => `₹${n}`, todayISO: () => "2026-12-29", esc: (s) => String(s), refreshData: () => calls.push(["refresh"]),
  });
  api.syncCategorySelects(); assert.match(els.expCategory.innerHTML, /Food/); assert.match(els.incReimbCat.innerHTML, /None/);
  api.renderSubscriptionsModal(); assert.match(els.subsList.innerHTML, /Spotify/);
  api.renderCategoriesModal(); assert.match(els.categoriesList.innerHTML, /data-del-cat="1"/);

  // Duplicate category guard
  els.newCatName.value = "FOOD"; els.newCategoryForm.emit("submit", { preventDefault() {} }); assert.equal(toasts.at(-1)[0], "err");
  // Create new category
  els.newCatName.value = "Travel"; els.newCategoryForm.emit("submit", { preventDefault() {} }); await Promise.resolve();
  assert.deepEqual(calls.find((c) => c[0] === "createCat"), ["createCat", "TRAVEL"]);
  // Create new subscription
  els.subDesc.value = "Netflix"; els.subAmt.value = "499"; els.subFreq.value = "MONTHLY";
  els.newSubForm.emit("submit", { preventDefault() {}, target: els.newSubForm }); await Promise.resolve();
  assert.deepEqual(calls.find((c) => c[0] === "createSub"), ["createSub", "Netflix"]);
  // Delete subscription
  els.subsList.emit("click", { target: { closest: (s) => (s === "[data-del-sub]" ? { dataset: { delSub: "10" } } : null) } }); await Promise.resolve();
  assert.deepEqual(calls.find((c) => c[0] === "delSub"), ["delSub", "10"]);
  globalThis.document = origDoc;
});
