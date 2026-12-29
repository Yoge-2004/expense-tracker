/**
 * @module tests/frontend.batch18-ledger-vault-select-customizer.unit
 * @description Unit tests for LedgerView, LiquidVaultTank, initCustomSelects,
 * and initWorkspaceCustomizer.
 * Run with: node --test frontend/tests/frontend.batch18-ledger-vault-select-customizer.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "ledger-row-templates.js": `
    export function renderExpenseRowsHtml(list, rem) { return list.map(x => x.description).join("|") + (rem > 0 ? "|MORE:" + rem : ""); }
    export function renderIncomeRowsHtml(list, rem) { return list.map(x => x.source).join("|") + (rem > 0 ? "|MORE:" + rem : ""); }
  `,
  "custom-select-portal.js": `
    export function ensureCustomSelectStyles() { return true; }
    export function positionSelectPortal(p) { p._positioned = true; }
    export function renderSelectOptions(p, sel, q = "") {
      p._rendered = Array.from(sel.options).filter(o => o.textContent.toLowerCase().includes(q.toLowerCase())).map(o => o.value);
    }
  `,
  "workspace-customizer-styles.js": `
    export function injectWorkspaceCustomizerStyles() { globalThis.__WS_STYLES = true; }
    export function bindSectionDragReorder() { globalThis.__WS_DRAG = true; }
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

const { LedgerView } = await loadBrowserEsm("components/ledger/ledger-view.js");
const { LiquidVaultTank } = await loadBrowserEsm("spatial/scenes/liquid-vault.js");
const { initCustomSelects } = await loadBrowserEsm("ui/inputs/custom-select.js");
const { initWorkspaceCustomizer } = await loadBrowserEsm("ui/chrome/workspace-customizer.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tagName: tag.toUpperCase(), id: "", className: "", value: "", textContent: "", innerHTML: "",
    dataset: {}, style: {}, children: [], options: [], selectedIndex: 0, isConnected: true, tabIndex: 0,
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); }, appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    prepend(c) { c.parentNode = this; this.children.unshift(c); },
    after(c) { this.afterEl = c; }, insertBefore(c) { c.parentNode = this; this.children.unshift(c); },
    focus() { this.focused = true; }, matches() { return false; },
    getBoundingClientRect() { return { left: 10, width: 320, height: 180 }; },
    closest(s) { return this._closest?.(s) || null; }, querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; }, contains(t) { return t === this || this.children.includes(t); },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev = {}) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    dispatchEvent(ev) { this.emit(ev.type, ev); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); }, remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("LedgerView: renders, filters, sorts, switches tabs, paginates, and emits row events", () => {
  const origDoc = globalThis.document, origST = globalThis.setTimeout, origCT = globalThis.clearTimeout;
  const ids = {};
  ["ledgerTabs", "globalSearch", "ledgerSortSelect", "minAmtFilter", "maxAmtFilter", "categoryFilter", "expenseList", "incomeList", "cntAll", "cntExp", "cntInc", "colExpCount", "colIncCount", "ledgerDual", "colExpenses", "colIncomes"].forEach((k) => { ids[k] = makeEl(); });
  globalThis.setTimeout = (fn) => { fn(); return 1; }; globalThis.clearTimeout = () => {};
  globalThis.document = { getElementById: (id) => ids[id] || null, querySelectorAll: () => [] };
  const emitted = [];
  const view = new LedgerView({ emit: (e, p) => emitted.push([e, p]) });
  const expenses = [
    { id: 1, description: "Coffee", amount: 150, categoryName: "Food", expenseDate: "2026-12-01" },
    { id: 2, description: "Flight", amount: 5000, categoryName: "Travel", expenseDate: "2026-12-05" },
  ];
  const incomes = [{ id: 9, source: "Salary", amount: 50000, incomeDate: "2026-12-01" }];
  view.render({ expenses, incomes }, "INR");
  assert.equal(ids.cntAll.textContent, "3"); assert.equal(ids.expenseList.innerHTML, "Flight|Coffee");
  ids.ledgerSortSelect.emit("change", { target: { value: "lowest" } });
  assert.equal(ids.expenseList.innerHTML, "Coffee|Flight");
  ids.categoryFilter.emit("change", { target: { value: "FOOD" } });
  assert.equal(ids.expenseList.innerHTML, "Coffee");
  ids.categoryFilter.emit("change", { target: { value: "ALL" } });
  ids.globalSearch.emit("input", { target: { value: "sal" } });
  assert.match(ids.expenseList.innerHTML, /No matching/); assert.equal(ids.incomeList.innerHTML, "Salary");
  ids.ledgerTabs.emit("click", { target: { closest: () => ({ dataset: { ltab: "incomes" } }) } });
  assert.equal(ids.colExpenses.style.display, "none"); assert.equal(ids.ledgerDual.classList.contains("single-col"), true);
  ids.expenseList.emit("click", { target: { closest: (s) => (s === "[data-edit-exp]" ? { dataset: { editExp: "2" } } : null) } });
  ids.incomeList.emit("click", { target: { closest: (s) => (s === "[data-del-inc]" ? { dataset: { delInc: "9" } } : null) } });
  assert.deepEqual(emitted, [["expense:edit", 2], ["income:delete", 9]]);
  globalThis.document = origDoc; globalThis.setTimeout = origST; globalThis.clearTimeout = origCT;
});

test("LiquidVaultTank: mounts canvas, updates target fill from bus, disturbs on pointer, and renders frame", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRAF = globalThis.requestAnimationFrame, origGCS = globalThis.getComputedStyle;
  const card = makeEl("div"); const title = makeEl("h2"); card.appendChild(title);
  const ctx = { setTransform() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, closePath() {}, fill() {}, stroke() {}, createLinearGradient: () => ({ addColorStop() {} }) };
  let filled = 0, canvas = null, busFn = null;
  ctx.fill = () => { filled++; };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.getComputedStyle = () => ({ position: "static", overflow: "visible", getPropertyValue: () => "" });
  globalThis.window = { devicePixelRatio: 1, scrollY: 0, matchMedia: () => ({ matches: false }), addEventListener() {} };
  globalThis.document = {
    hidden: false, documentElement: makeEl("html"),
    querySelector: (s) => (s === ".metal-card" ? card : null),
    createElement: (t) => { const el = makeEl(t); el.getContext = () => ctx; if (t === "canvas") canvas = el; return el; },
    addEventListener() {},
  };
  const tank = new LiquidVaultTank({ on: (e, fn) => { if (e === "finance:updated") busFn = fn; } });
  assert.equal(canvas.id, "liquidVaultCanvas"); assert.equal(card.style.position, "relative"); assert.equal(filled, 1);
  busFn({ expenses: [{ amount: 200 }], incomes: [{ amount: 1000, incomeKind: "EARNED" }] });
  assert.equal(tank._targetFill, 0.8);
  card.emit("pointermove", { clientX: 100 });
  assert.ok(tank._cols.some((c) => c.vy !== 0));
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRAF; globalThis.getComputedStyle = origGCS;
});

test("initCustomSelects: enhances select, opens searchable portal, selects option, and closes on Escape", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origMO = globalThis.MutationObserver, origST = globalThis.setTimeout, origEl = globalThis.Element, origCSS = globalThis.CSS, origEv = globalThis.Event;
  const body = makeEl("body"), selParent = makeEl("div"), sel = makeEl("select");
  sel.id = "curSel"; sel.parentNode = selParent;
  sel.options = Array.from({ length: 10 }, (_, i) => ({ value: `V${i}`, textContent: `Opt ${i}` }));
  let portal = null, createdBtn = null, labelEl = makeEl("span"), searchEl = makeEl("input");
  const docListeners = new Map();
  globalThis.Element = class {}; globalThis.CSS = { escape: (s) => s }; globalThis.Event = class { constructor(t) { this.type = t; } };
  globalThis.MutationObserver = class { observe() {} }; globalThis.setTimeout = (fn) => { fn(); return 1; };
  globalThis.window = { scrollY: 0, matchMedia: () => ({ matches: false }), addEventListener() {} };
  globalThis.document = {
    body, activeElement: null,
    querySelector: () => null, querySelectorAll: (s) => (s === "select.select" ? [sel] : []),
    createElement: (t) => {
      const el = makeEl(t);
      if (t === "div" && !portal) portal = el;
      if (t === "button") { createdBtn = el; el._q = (s) => (s === ".cselect-label" ? labelEl : null); }
      return el;
    },
    addEventListener: (e, fn) => (docListeners.get(e) || (docListeners.set(e, []), docListeners.get(e))).push(fn),
  };
  portal_setup: {
    initCustomSelects();
    portal._q = (s) => (s === ".cselect-search" ? searchEl : null);
  }
  assert.equal(sel.dataset.cselectInit, "1"); assert.equal(labelEl.textContent, "Opt 0");
  createdBtn.emit("click", { stopPropagation() {} });
  assert.equal(portal.classList.contains("open"), true); assert.equal(portal._positioned, true);
  assert.equal(portal._rendered.length, 10);
  searchEl.value = "Opt 3"; searchEl.emit("input");
  assert.deepEqual(portal._rendered, ["V3"]);
  portal.emit("click", { target: { closest: () => ({ dataset: { val: "V3" } }) } });
  assert.equal(sel.value, "V3"); assert.equal(portal.classList.contains("open"), false);
  createdBtn.emit("click", { stopPropagation() {} });
  (docListeners.get("keydown") || []).forEach((fn) => fn({ key: "Escape", preventDefault() {}, stopPropagation() {} }));
  assert.equal(portal.classList.contains("open"), false);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.MutationObserver = origMO; globalThis.setTimeout = origST; globalThis.Element = origEl; globalThis.CSS = origCSS; globalThis.Event = origEv;
});

test("initWorkspaceCustomizer: mounts bar, switches density, toggles visibility, and resets layout", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origLS = globalThis.localStorage, origRAF = globalThis.requestAnimationFrame;
  const shell = makeEl("main"), sec0 = makeEl("section"), sec1 = makeEl("section"), railHelp = makeEl("button"), docEl = makeEl("html"), body = makeEl("body");
  sec0.dataset.group = "overview"; sec1.dataset.group = "analytics";
  shell.children = [sec0, sec1];
  const densityHost = makeEl("div"), visHost = makeEl("div"), doneBtn = makeEl("button"), resetBtn = makeEl("button");
  const store = new Map();
  let bar = null, railCustomize = null;
  const toasts = [];
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.localStorage = { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  globalThis.window = { scrollTo() {} };
  globalThis.document = {
    documentElement: docEl, body,
    getElementById: (id) => (id === "railHelpBtn" ? railHelp : id === "railCustomizeBtn" ? railCustomize : null),
    querySelector: (s) => (s === "main.shell" ? shell : null),
    createElement: (t) => {
      const el = makeEl(t);
      if (t === "button") railCustomize = el;
      if (t === "div" && !bar) {
        bar = el;
        el._q = (s) => ({ "#wsDensityPills": densityHost, "#wsVisPills": visHost, "#wsDoneBtn": doneBtn, "#wsResetBtn": resetBtn }[s] || null);
      }
      return el;
    },
  };
  shell._qa = (s) => (s.includes("section[data-ws-id]") ? shell.children.filter((c) => c.tagName === "SECTION" && (!s.includes("hidden") || c.classList.contains("ws-section-hidden"))) : []);
  initWorkspaceCustomizer({ show: (m) => toasts.push(m) });
  assert.equal(globalThis.__WS_STYLES, true); assert.equal(globalThis.__WS_DRAG, true);
  assert.equal(sec0.dataset.wsId, "ws_0_overview");
  railCustomize.emit("click"); assert.equal(body.classList.contains("ws-customizing"), true);
  const densBtn = Object.assign(makeEl("button"), { dataset: { wsDens: "compact" } });
  densityHost.emit("click", { target: { closest: () => densBtn } });
  assert.equal(docEl.getAttribute("data-density"), "compact");
  const visBtn = Object.assign(makeEl("button"), { dataset: { wsToggle: "ws_1_analytics" } });
  visHost.emit("click", { target: { closest: () => visBtn } });
  assert.equal(sec1.classList.contains("ws-section-hidden"), true);
  doneBtn.emit("click"); assert.equal(body.classList.contains("ws-customizing"), false);
  resetBtn.emit("click"); assert.equal(sec1.classList.contains("ws-section-hidden"), false);
  assert.equal(store.size, 0);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.localStorage = origLS; globalThis.requestAnimationFrame = origRAF;
});
