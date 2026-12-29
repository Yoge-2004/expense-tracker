/**
 * @module tests/frontend.analytics-tools-ai.unit
 * @description Unit tests for CommandPalette, KpiBento, HeatmapView, and AI insights plugin.
 * Run with: node --test frontend/tests/frontend.analytics-tools-ai.unit.test.mjs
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

const { CommandPalette } = await loadBrowserEsm("components/tools/command-palette.js");
const { KpiBento } = await loadBrowserEsm("components/analytics/kpi-bento.js");
const { HeatmapView } = await loadBrowserEsm("components/analytics/heatmap-view.js");
const { initAiInsightsEnricher } = await loadBrowserEsm("features/ledger/ai-insights-plugin.js");

function makeEl(tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  return {
    tag, id: "", className: "", value: "", textContent: "", innerHTML: "", dataset: {}, children: [],
    addEventListener(e, fn) { listeners.set(e, fn); },
    emit(e, ev) { listeners.get(e)?.(ev); },
    click() { listeners.get("click")?.({ target: this }); },
    appendChild(c) { this.children.push(c); return c; },
    after(c) { this._after = c; },
    remove() { this._removed = true; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    closest() { return null; },
    classList: {
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
  };
}

test("CommandPalette: opens, filters commands, invokes selected item, and triggers keyboard shortcuts", () => {
  const origDoc = globalThis.document;
  const input = makeEl("input");
  const results = makeEl("div");
  const openBtn = makeEl("button");
  const docListeners = new Map();
  const nodes = { cmdInput: input, cmdResults: results, openCmdBtn: openBtn };
  globalThis.document = {
    getElementById: (id) => nodes[id] || null,
    addEventListener: (e, fn) => docListeners.set(e, fn),
  };
  const calls = [];
  const modal = { open: (id) => calls.push(`open:${id}`), close: (id) => calls.push(`close:${id}`) };
  const actions = [
    { id: "stealth", label: "Toggle Stealth", kbd: "Alt+S", run: () => calls.push("stealth") },
    { id: "studio", label: "Theme Studio", run: () => calls.push("studio") },
    { id: "inspect3d", label: "3D Inspect", run: () => calls.push("inspect3d") },
  ];
  new CommandPalette(modal, actions);
  openBtn.click();
  assert.match(results.innerHTML, /Toggle Stealth/);
  assert.match(results.innerHTML, /Alt\+S/);

  input.value = "studio";
  input.emit("input");
  assert.match(results.innerHTML, /Theme Studio/);
  assert.doesNotMatch(results.innerHTML, /Toggle Stealth/);
  results.emit("click", { target: { closest: () => ({ dataset: { cmdIdx: "0" } }) } });
  assert.ok(calls.includes("close:cmdPalette"));
  assert.ok(calls.includes("studio"));

  input.value = "zzzz";
  input.emit("input");
  assert.match(results.innerHTML, /No matching commands/);

  const keydown = docListeners.get("keydown");
  let prevented = 0;
  const ev = (extra) => ({ key: "", ctrlKey: false, metaKey: false, altKey: false, preventDefault() { prevented++; }, ...extra });
  keydown(ev({ ctrlKey: true, key: "K" }));
  keydown(ev({ altKey: true, key: "s" }));
  keydown(ev({ altKey: true, key: "t" }));
  keydown(ev({ altKey: true, key: "3" }));
  assert.equal(prevented, 4);
  assert.ok(calls.includes("stealth"));
  assert.ok(calls.includes("inspect3d"));
  globalThis.document = origDoc;
});

test("KpiBento: computes surplus/deficit, burn rate, top category, goals, and reduced-motion counters", () => {
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancel = globalThis.cancelAnimationFrame;
  const nodes = {};
  [
    "netLiquidityVal", "netStatusBadge", "dailyBurnVal", "safeDailyVal",
    "totalInflowVal", "inflowCountBadge", "inflowSub", "totalOutflowVal",
    "outflowCountBadge", "outflowSub", "savingsRateVal", "goalsCountBadge",
    "savingsSub", "subsTotalVal", "subsCountBadge",
  ].forEach((id) => { nodes[id] = makeEl("div"); });
  globalThis.document = { getElementById: (id) => nodes[id] || null };
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};

  const now = new Date();
  const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const bento = new KpiBento();
  bento.render({
    incomes: [{ kind: "SALARY", source: "Acme", incomeDate: iso, amount: 5000 }],
    expenses: [
      { categoryName: "Food", expenseDate: iso, amount: 1200 },
      { categoryName: "Rent", expenseDate: iso, amount: 2000, isRecurring: true, frequency: "MONTHLY" },
    ],
    goals: [{ currentAmount: 800 }],
    recurring: [],
  }, "INR");
  assert.equal(nodes.netStatusBadge.textContent, "Surplus");
  assert.equal(nodes.inflowCountBadge.textContent, "1 streams");
  assert.equal(nodes.inflowSub.textContent, "Latest: Acme");
  assert.match(nodes.outflowSub.textContent, /Top: Rent/);
  assert.equal(nodes.goalsCountBadge.textContent, "1 goals");
  assert.equal(nodes.savingsRateVal.textContent, "36.0%");
  assert.equal(nodes.subsCountBadge.textContent, "1 active");

  bento.render({ expenses: [{ amount: 300 }] }, "USD");
  assert.equal(nodes.netStatusBadge.textContent, "Deficit");
  assert.equal(nodes.netStatusBadge.classList.contains("badge-outflow"), true);
  assert.equal(nodes.inflowSub.textContent, "No inflows yet");

  globalThis.window = { matchMedia: () => ({ matches: false }) };
  bento.render({ incomes: [{ kind: "SALARY", amount: 1000 }], expenses: [] }, "USD");
  globalThis.document = origDoc;
  globalThis.window = origWin;
  globalThis.requestAnimationFrame = origRaf;
  globalThis.cancelAnimationFrame = origCancel;
});

test("HeatmapView: renders 84 cells, binds hover readout, legend, and 3-stat cadence footer", () => {
  const origDoc = globalThis.document;
  const grid = makeEl("div");
  const meta = makeEl("span");
  const pane = makeEl("div");
  let legend = null;
  let foot = null;
  pane.querySelector = (s) => (s === "#heatmapLegend" ? legend : (s === "#heatmapFootStats" ? foot : null));
  pane.appendChild = (el) => { if (el.id === "heatmapFootStats") foot = el; return el; };
  grid.closest = (s) => (s === ".split-pane" ? pane : null);
  grid.after = (el) => { if (el.id === "heatmapLegend") legend = el; };
  globalThis.document = {
    getElementById: (id) => (id === "spendHeatmapGrid" ? grid : (id === "heatmapSummary" ? meta : null)),
    createElement: (tag) => makeEl(tag),
  };

  const today = new Date();
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const hv = new HeatmapView();
  hv.render([
    { expenseDate: fmt(today), amount: 1000 },
    { expenseDate: fmt(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)), amount: 600 },
    { expenseDate: fmt(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 2)), amount: 300 },
    { expenseDate: fmt(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3)), amount: 100 },
  ], "INR");
  assert.equal((grid.innerHTML.match(/hm-cell/g) || []).length, 84);
  assert.match(meta.textContent, /4 active spend days/);
  assert.ok(legend && foot);
  assert.match(foot.innerHTML, /12-Week Total/);

  grid.emit("pointerover", { target: { closest: () => ({ dataset: { tip: "Hover tip" } }) } });
  assert.equal(meta.textContent, "Hover tip");
  grid.emit("pointerleave");
  assert.match(meta.textContent, /4 active spend days/);
  globalThis.document = origDoc;
});

test("ai-insights-plugin: skips when offline, enriches forecast and anomaly cards, and throttles repeat runs", async () => {
  const origDoc = globalThis.document;
  const origSetTimeout = globalThis.setTimeout;
  const strip = makeEl("div");
  globalThis.document = {
    getElementById: (id) => (id === "insightsStrip" ? strip : null),
    createElement: (tag) => makeEl(tag),
  };
  globalThis.setTimeout = () => 1;
  const handlers = new Map();
  const bus = { on: (e, fn) => handlers.set(e, fn) };
  let online = false;
  const finance = {
    mlHealth: async () => ({ status: online ? "ok" : "offline" }),
    mlForecastSpending: async () => ({ forecast: [{ predicted_amount: 1500 }, { amount: 1500 }] }),
    mlScoreAnomalies: async () => ({ results: [{ is_anomaly: true }, { is_anomaly: false }] }),
  };
  const { enrichNow } = initAiInsightsEnricher({
    finance,
    bus,
    getSnapshot: () => ({ expenses: [{ expenseDate: "2026-12-20", amount: 500, categoryName: "Food", description: "Dinner" }] }),
    getCurrency: () => "INR",
    formatMoney: (n, c) => `${c} ${n}`,
    esc: (s) => s,
  });
  await enrichNow();
  assert.equal(strip.children.length, 0);

  online = true;
  await enrichNow();
  assert.equal(strip.children.length, 2);
  assert.match(strip.children[0].innerHTML, /AI 30-Day Spend Forecast/);
  assert.match(strip.children[1].innerHTML, /AI Anomaly Watch · 1 Spike/);

  await enrichNow();
  assert.equal(strip.children.length, 2);
  globalThis.document = origDoc;
  globalThis.setTimeout = origSetTimeout;
});
