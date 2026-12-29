/**
 * @module tests/frontend.batch12-dom-tilt-chrome-calc.unit
 * @description Unit tests for dashboard-dom-helpers, tilt-3d,
 * dashboard-chrome-interactions, and CalculatorWidget.
 * Run with: node --test frontend/tests/frontend.batch12-dom-tilt-chrome-calc.unit.test.mjs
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

const domHelpers = await loadBrowserEsm("pages/dashboard/dashboard-dom-helpers.js");
const tilt3d = await loadBrowserEsm("spatial/tilt-3d.js");
const { initDashboardChromeInteractions } = await loadBrowserEsm("features/workspace/dashboard-chrome-interactions.js");
const { CalculatorWidget } = await loadBrowserEsm("components/tools/calculator-widget.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, tagName: tag.toUpperCase(), id: "", className: "", value: "", placeholder: "",
    textContent: "", innerHTML: "", title: "", checked: false, options: [], selectedIndex: 0,
    dataset: {}, children: [],
    style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } },
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); }, appendChild(c) { this.children.push(c); return c; },
    remove() { this._removed = true; }, reset() { this._reset = true; }, focus() { this._focused = true; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    dispatchEvent(ev) { (this._events ||= []).push(ev.type); this.emit(ev.type, ev); },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    getBoundingClientRect() { return { top: this._top ?? 0 }; },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const next = on === undefined ? !classes.has(c) : Boolean(on); if (next) classes.add(c); else classes.delete(c); return next; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("dashboard-dom-helpers: confetti, placeholders, field reset, and identity hydration", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origCS = globalThis.getComputedStyle, origST = globalThis.setTimeout, origEv = globalThis.Event;
  const ids = {};
  const get = (id) => (ids[id] ||= makeEl(id.includes("Select") ? "select" : "div"));
  ["minAmtFilter", "maxAmtFilter", "incomeForm", "incId", "incDate", "incKind", "incRecurring", "incFrequency", "incInterval", "incCountsMonth", "incReimbCat", "incomeModalTitle", "welcomeLine", "profileBtn", "profileAdminLink", "mobileAdminLink", "profName", "profEmail", "profCurrency", "calcFxFrom", "calcFxTo", "quickPaletteSelect"].forEach(get);
  ids.profileAdminLink.setAttribute("hidden", "");
  ids.mobileAdminLink.setAttribute("hidden", "");
  ids.quickPaletteSelect.options = [{ text: "Nordic" }];
  const body = makeEl("body");
  const timers = [];
  globalThis.window = { innerWidth: 800, innerHeight: 600 };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "#123456" });
  globalThis.setTimeout = (fn) => { timers.push(fn); return 1; };
  globalThis.Event = class { constructor(type) { this.type = type; } };
  globalThis.document = {
    documentElement: makeEl("html"), body,
    createElement: (t) => makeEl(t),
    getElementById: (id) => ids[id] || null,
  };

  domHelpers.burstConfetti(100, 200);
  assert.equal(body.children.length, 22);
  timers[0]();
  assert.equal(body.children[0]._removed, true);

  domHelpers.syncAmountFilterPlaceholders("USD");
  assert.equal(ids.minAmtFilter.placeholder, "Min $");
  assert.equal(ids.maxAmtFilter.placeholder, "Max $");

  domHelpers.setFieldValue("incId", "42", true);
  assert.equal(ids.incId.value, "42");
  assert.ok(ids.incId._events.includes("change"));

  domHelpers.resetIncomeModal();
  assert.equal(ids.incomeForm._reset, true);
  assert.equal(ids.incKind.value, "SALARY");
  assert.equal(ids.incomeModalTitle.textContent, "Record Income");

  const themeEvents = [];
  const applied = [];
  const bus = { on: (e, fn) => { if (e === "theme:changed") themeEvents.push(fn); } };
  const toasts = [];
  domHelpers.hydrateDashboardIdentityAndPalette({
    session: { userName: "Yoge", email: "y@example.com", currency: "INR", isAdmin: true },
    theme: { currentPreset: "kyoto", applyPreset: (p) => applied.push(p) },
    bus, toast: { show: (m) => toasts.push(m) },
  });
  assert.equal(ids.welcomeLine.textContent, "Yoge");
  assert.equal(ids.profileBtn.textContent, "Y");
  assert.equal(ids.profileAdminLink.getAttribute("hidden"), undefined);
  ids.quickPaletteSelect.value = "nordic"; ids.quickPaletteSelect.emit("change", {});
  assert.deepEqual(applied, ["nordic"]); assert.equal(toasts[0], "Switched palette to Nordic");
  themeEvents[0]({ preset: "kyoto" }); assert.equal(ids.quickPaletteSelect.value, "kyoto");

  globalThis.document = origDoc; globalThis.window = origWin; globalThis.getComputedStyle = origCS; globalThis.setTimeout = origST; globalThis.Event = origEv;
});

test("tilt-3d: updates scroll hairline, touch press state, and IntersectionObserver reveals", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRaf = globalThis.requestAnimationFrame, origIO = globalThis.IntersectionObserver;
  const hairline = makeEl("div");
  const above = makeEl("section"); above._top = 100;
  const below = makeEl("section"); below._top = 1200;
  const docEl = makeEl("html"); docEl.scrollHeight = 1800;
  const winListeners = {};
  const docListeners = {};
  let ioCb = null;
  const observed = [];
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.IntersectionObserver = class { constructor(cb) { ioCb = cb; } observe(el) { observed.push(el); } unobserve(el) { el._unobserved = true; } };
  globalThis.window = {
    innerWidth: 1200, innerHeight: 800, scrollY: 500,
    matchMedia: () => ({ matches: false }),
    addEventListener: (e, fn) => { winListeners[e] = fn; },
    IntersectionObserver: globalThis.IntersectionObserver,
  };
  globalThis.document = {
    documentElement: docEl,
    querySelector: (s) => (s === ".scroll-hairline" ? hairline : null),
    querySelectorAll: () => [above, below],
    addEventListener: (e, fn) => { docListeners[e] = fn; },
  };

  tilt3d.initSpatialMotion();
  winListeners.scroll();
  assert.equal(hairline.style.transform, "scaleX(0.5000)");
  assert.equal(above.classList.contains("is-revealed"), true);
  assert.equal(observed[0], below);
  ioCb([{ isIntersecting: true, target: below }]);
  assert.equal(below.classList.contains("is-revealed"), true);
  assert.equal(below._unobserved, true);

  const btn = makeEl("button");
  docListeners.pointerdown({ pointerType: "touch", target: { closest: () => btn } });
  assert.equal(btn.classList.contains("is-touch-pressed"), true);
  docListeners.pointerup();
  assert.equal(btn.classList.contains("is-touch-pressed"), false);

  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRaf; globalThis.IntersectionObserver = origIO;
});

test("dashboard-chrome-interactions: wires sound FX, shortcuts, spatial inspect, and transitions", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRaf = globalThis.requestAnimationFrame;
  const ids = {};
  ["prefSoundFx", "soundToggleBtn", "scrollTopBtn", "scrollBottomBtn", "spatialInspectBtn", "exitSpatialBtn", "mfPrev", "mfNext", "mfBody", "whatIfTrim", "whatIfBoost", "whatIfMonthlyGain", "whatIfYearlyGain"].forEach((id) => { ids[id] = makeEl(); });
  const body = makeEl("body");
  const docEl = makeEl("html"); docEl.scrollHeight = 2000;
  const docListeners = {};
  const scrolls = [];
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.window = { scrollTo: (opts) => scrolls.push(opts) };
  globalThis.document = {
    body, documentElement: docEl, activeElement: { tagName: "DIV" },
    getElementById: (id) => ids[id] || null,
    querySelector: () => null,
    addEventListener: (e, fn) => { (docListeners[e] ||= []).push(fn); },
  };
  let enabled = false, clicks = 0, newExp = 0, burst = 0;
  const opened = [], toasts = [];
  const soundFx = { get enabled() { return enabled; }, setEnabled(v) { return (enabled = v); }, toggle() { return (enabled = !enabled); }, notify() {}, click() { clicks++; } };
  initDashboardChromeInteractions({
    bus: { emit: (e) => { if (e === "spatial:burst") burst++; } },
    modal: { open: (id) => opened.push(id) },
    toast: { show: (m) => toasts.push(m) },
    soundFx, getOpenNewExpense: () => () => newExp++,
  });
  ids.soundToggleBtn.emit("click", {});
  assert.equal(enabled, true);
  assert.equal(ids.soundToggleBtn.getAttribute("aria-pressed"), "true");
  docListeners.keydown[0]({ key: "?", altKey: false, preventDefault() {} });
  docListeners.keydown[0]({ key: "n", altKey: false, ctrlKey: false, metaKey: false, preventDefault() {} });
  assert.deepEqual(opened, ["shortcutsModal"]);
  assert.equal(newExp, 1);

  ids.spatialInspectBtn.emit("click", {});
  assert.equal(body.classList.contains("spatial-inspect"), true);
  assert.equal(burst, 1);
  docListeners.keydown[1]({ key: "Escape", defaultPrevented: false, altKey: false, preventDefault() {} });
  assert.equal(body.classList.contains("spatial-inspect"), false);

  ids.mfPrev.emit("click", {});
  assert.equal(ids.mfBody.classList.contains("mf-slide-prev"), true);
  ids.whatIfTrim.emit("input", {});
  assert.equal(ids.whatIfMonthlyGain.classList.contains("badge-pulse-pop"), true);
  ids.scrollTopBtn.emit("click", {});
  ids.scrollBottomBtn.emit("click", {});
  assert.equal(scrolls.length, 2);
  docListeners.click[0]({ target: { closest: (s) => (s.includes(".nav-btn") ? {} : null) } });
  assert.equal(clicks, 1);

  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRaf;
});

test("CalculatorWidget: evaluates arithmetic, splits bills, converts FX, and emits USE", () => {
  const origDoc = globalThis.document;
  const ids = {};
  ["calcPopover", "calcExpr", "calcVal", "calcFab", "calcClose", "calcKeys", "calcSplits", "calcFxBtn", "calcFxFrom", "calcFxTo"].forEach((id) => { ids[id] = makeEl(); });
  ids.calcFxFrom.value = "USD";
  ids.calcFxTo.value = "INR";
  const split2 = makeEl("button"); split2.dataset.split = "2";
  globalThis.document = {
    getElementById: (id) => ids[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [split2],
    addEventListener() {},
  };
  const used = [];
  new CalculatorWidget({ emit: (e, v) => { if (e === "calculator:use") used.push(v); } });
  ids.calcFab.emit("click", {});
  assert.equal(ids.calcPopover.classList.contains("open"), true);

  ["(", "100", "+", "50", ")", "*", "2", "="].forEach((k) => {
    ids.calcKeys.emit("click", { target: { closest: () => ({ dataset: { k } }) } });
  });
  assert.equal(ids.calcVal.textContent, 300);

  ids.calcSplits.emit("click", { target: { closest: () => split2 } }); assert.equal(ids.calcVal.textContent, 150);
  ids.calcKeys.emit("click", { target: { closest: () => ({ dataset: { k: "USE" } }) } });
  assert.deepEqual(used, [150]); assert.equal(ids.calcPopover.classList.contains("open"), false);

  ids.calcVal.textContent = "10"; ids.calcFxBtn.emit("click", {}); assert.equal(ids.calcVal.textContent, 422.5);
  globalThis.document = origDoc;
});
