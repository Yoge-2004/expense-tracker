/**
 * @module tests/frontend.batch11-theme-date-slicers.unit
 * @description Unit tests for ThemeEngine, enhanceDateInput, and SlicersBar.
 * Run with: node --test frontend/tests/frontend.batch11-theme-date-slicers.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "theme-media-store.js": `
    export async function loadWallpaperBlob() { return null; }
    export async function saveWallpaperBlob() {}
    export async function clearWallpaperBlob() {}
  `,
  "theme-dom-applier.js": `
    export function clearCustomColorVars() {}
    export function applyExtractedColors() {}
    export function applyFontTokens() {}
    export function syncStudioControls() {}
    export function mountVideoWallpaper() {}
    export function clearVideoWallpaper() {}
    export function syncThemeIconsAndBrowserChrome() {}
    export async function extractPaletteFromImage() { return ["#112233", "#445566"]; }
    export async function extractPaletteFromVideo() { return ["#778899", "#aabbcc"]; }
    export async function compressImageForCloud() { return ""; }
  `,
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

const { ThemeEngine } = await loadBrowserEsm("services/theme/theme-engine.js");
const { enhanceDateInput } = await loadBrowserEsm("ui/inputs/date-segmented-input.js");
const { SlicersBar } = await loadBrowserEsm("components/ledger/slicers-bar.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", className: "", type: "", value: "", textContent: "", innerHTML: "", dataset: {},
    style: { setProperty() {}, removeProperty() {} }, children: [], selectionStart: 0, selectionEnd: 0,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.unshift(c); },
    addEventListener(e, fn) { listeners.set(e, fn); },
    emit(e, ev) { return listeners.get(e)?.(ev); },
    dispatchEvent(ev) { (this._events ||= []).push(ev.type); },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    focus() { this._focused = true; }, select() {}, blur() {},
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
  };
}

test("ThemeEngine: toggles mode, applies presets/fonts/wallpapers, saves/restores themes, and syncs cloud DTO", async () => {
  const origDoc = globalThis.document, origLS = globalThis.localStorage, origRaf = globalThis.requestAnimationFrame, origUrl = globalThis.URL, origFR = globalThis.FileReader;
  const store = new Map();
  const root = makeEl("html");
  const vid = { pause() { this._paused = true; }, play() { return Promise.resolve(); } };
  globalThis.localStorage = { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v) };
  globalThis.requestAnimationFrame = (fn) => fn();
  globalThis.URL = { createObjectURL: () => "blob:t", revokeObjectURL: () => {} };
  globalThis.FileReader = class { readAsDataURL() { this.result = "data:font/woff2;base64,AA=="; this.onload(); } };
  globalThis.document = {
    documentElement: root, hidden: true,
    body: makeEl("body"),
    getElementById: (id) => (id === "wallpaperVideo" ? vid : null),
    addEventListener(e, fn) { if (e === "visibilitychange") this._vis = fn; },
  };
  const emitted = [];
  const te = new ThemeEngine({ emit: (e, p) => emitted.push([e, p.presetId, p.fromCloud]) });
  globalThis.document._vis();
  assert.equal(vid._paused, true);

  te.applyPreset("kyoto");
  assert.equal(te.currentPreset, "kyoto");
  te.applyPreset("nope");
  assert.equal(te.currentPreset, "kyoto");
  te.setFontChoice("mono");
  te.setGoogleFont("Inter");
  te.setWallpaperControls({ overlayOpacity: 0.7, blurIntensity: 8 });
  assert.equal(te.state.blurIntensity, 8);

  const saved = te.saveCurrentTheme("My Theme");
  assert.equal(te.getSavedThemes().length, 1);
  te.toggleMode();
  assert.equal(te.currentMode, "light");
  assert.equal(te.state.activeSavedThemeId, null);
  assert.equal(te.applySavedTheme(saved.id).name, "My Theme");
  te.deleteSavedTheme(saved.id);
  assert.equal(te.getSavedThemes().length, 0);

  te.hydrateFromCloud({ surface: "light", presetId: "nordic", wallpaperType: "none" });
  assert.equal(te.toAppearanceDto().presetId, "nordic_light");
  te.clearWallpaper();
  assert.equal(te.state.wallpaperType, "NONE");

  await assert.rejects(() => te.uploadCustomFont(null));
  await assert.rejects(() => te.uploadCustomFont({ name: "bad.txt", size: 10 }));
  await assert.rejects(() => te.uploadCustomFont({ name: "big.woff2", size: 999999 }));
  assert.equal(await te.uploadCustomFont({ name: "Space.woff2", size: 100 }), "Space");
  assert.ok(emitted.some((e) => e[0] === "theme:changed"));

  globalThis.document = origDoc; globalThis.localStorage = origLS; globalThis.requestAnimationFrame = origRaf;
  globalThis.URL = origUrl; globalThis.FileReader = origFR;
});

test("enhanceDateInput: syncs DD/MM/YYYY segments with native value, handles keyboard nav and calendar button", () => {
  const origDoc = globalThis.document, origInput = globalThis.HTMLInputElement, origHtmlEl = globalThis.HTMLElement;
  class FakeInput {}
  Object.defineProperty(FakeInput.prototype, "value", { get() { return this._nv ?? ""; }, set(v) { this._nv = String(v); }, configurable: true });
  class FakeHtmlEl {}
  globalThis.HTMLInputElement = FakeInput;
  globalThis.HTMLElement = FakeHtmlEl;
  const createdInputs = [];
  let calBtn = null;
  globalThis.document = {
    activeElement: null,
    createElement(tag) {
      const el = makeEl(tag);
      if (tag === "input") createdInputs.push(el);
      if (tag === "button") calBtn = el;
      return el;
    },
  };
  const inp = Object.assign(new FakeInput(), makeEl("input"));
  delete inp.value;
  inp.type = "date";
  inp._nv = "2026-12-29";
  inp.parentNode = makeEl("div");
  let opened = null;
  enhanceDateInput(inp, (target) => { opened = target; });
  assert.equal(inp.dataset.dateSegInit, "1");
  const [dd, mm, yyyy] = createdInputs;
  assert.equal(dd.value, "29");
  assert.equal(mm.value, "12");
  assert.equal(yyyy.value, "2026");

  dd.value = "5";
  dd.emit("input", {});
  assert.equal(dd.value, "05");
  assert.equal(mm._focused, true);

  mm.value = "15";
  mm.emit("input", {});
  assert.equal(mm.value, "12");
  mm.emit("keydown", { key: "ArrowUp", preventDefault() {} });
  assert.equal(mm.value, "01");
  mm.emit("keydown", { key: "ArrowLeft", preventDefault() {} });
  assert.equal(dd._focused, true);
  dd.emit("keydown", { key: "/", preventDefault() {} });
  dd.value = "";
  dd.emit("keydown", { key: "ArrowRight", preventDefault() {} });
  mm.emit("blur");
  assert.equal(inp.value, "2026-01-05");

  calBtn.emit("click", { preventDefault() {}, stopPropagation() {} });
  assert.equal(opened, inp);

  inp.value = "";
  assert.equal(dd.value, "");
  assert.equal(mm.value, "");
  assert.equal(yyyy.value, "");

  globalThis.document = origDoc; globalThis.HTMLInputElement = origInput; globalThis.HTMLElement = origHtmlEl;
});

test("SlicersBar: mounts advanced controls, filters across dimensions, sorts, and resets", () => {
  const origDoc = globalThis.document;
  const bar = makeEl("div");
  const sumEl = makeEl("span");
  const catSel = makeEl("select"); catSel.tagName = "SELECT"; catSel.value = "ALL";
  const nodes = {
    slicersBar: bar, slicerMatchSummary: sumEl, fltCategory: catSel,
    fltFromDate: makeEl("input"), fltToDate: makeEl("input"),
    fltMinAmt: makeEl("input"), fltMaxAmt: makeEl("input"),
    fltPayMethod: makeEl("select"), fltSort: makeEl("select"),
  };
  globalThis.document = {
    getElementById: (id) => nodes[id] || null,
    createElement: (t) => makeEl(t),
  };
  const events = [];
  const sb = new SlicersBar({ emit: (e, s) => events.push([e, { ...s }]) });
  const flowPill = {
    dataset: { dim: "flow", val: "outflows" },
    classList: makeEl("button").classList,
    setAttribute(k, v) { this[k] = v; },
  };
  bar._qa = (selector) => selector.includes('data-dim="flow"') ? [flowPill] : [];
  bar.emit("click", {
    target: { closest: (selector) => selector === ".slicer-pill[data-dim]" ? flowPill : null },
  });
  assert.equal(events.at(-1)[1].changed, "flow");
  assert.equal(flowPill["aria-pressed"], "true");
  sb.state.flow = "all";
  const now = new Date();
  const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const snap = {
    expenses: [
      { expenseDate: `${curYm}-05`, amount: 6000, categoryName: "Rent", paymentMethod: "UPI", description: "Apt", isRecurring: true },
      { expenseDate: `${curYm}-06`, amount: 200, categoryName: "Food", paymentMethod: "CASH", description: "" },
    ],
    incomes: [
      { incomeDate: `${curYm}-01`, countsTowardMonth: curYm, amount: 10000, kind: "SALARY", source: "Job" },
    ],
    recurring: [{ amount: 6000, categoryName: "Rent", description: "Apt" }],
  };

  let out = sb.apply(snap);
  assert.equal(out.expenses.length, 2);
  assert.match(sumEl.textContent, /Showing 2 exp · 1 inc/);

  sb.state.largeOnly = true;
  sb.state.sort = "amt_desc";
  out = sb.apply(snap);
  assert.equal(out.expenses.length, 1);
  assert.equal(out.expenses[0].amount, 6000);

  sb.state.flow = "outflows";
  assert.equal(sb.apply(snap).incomes.length, 0);

  sb.state.flow = "all";
  sb.state.horizon = "month";
  sb.state.commitment = "onetime";
  sb.state.withNotes = true;
  assert.equal(sb.apply(snap).recurring.length, 0);

  sb.state = { ...sb._defaultState(), fromDate: `${curYm}-04` };
  assert.equal(sb.apply({ expenses: [{ amount: 1 }], incomes: [] }).expenses.length, 0);

  bar.emit("click", { target: { closest: (s) => (s === "[data-reset-slicers]" ? {} : null) } });
  assert.equal(sb.state.largeOnly, false);
  assert.equal(events.length, 2);
  assert.equal(events.at(-1)[1].changed, "reset");
  globalThis.document = origDoc;
});
