/**
 * @module tests/frontend.insights-ui-styles.unit
 * @description Unit tests for TransferProgress, report-viewer-styles, InsightsView,
 * and workspace-customizer-styles.
 * Run with: node --test frontend/tests/frontend.insights-ui-styles.unit.test.mjs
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

const { TransferProgress } = await loadBrowserEsm("ui/transfer-progress.js");
const { ensureViewerStyles, enhanceHtmlForResponsivePreview } = await loadBrowserEsm("ui/reports/report-viewer-styles.js");
const { InsightsView } = await loadBrowserEsm("components/analytics/insights-view.js");
const { injectWorkspaceCustomizerStyles, bindSectionDragReorder } = await loadBrowserEsm("ui/chrome/workspace-customizer-styles.js");

function makeEl(tag = "div") {
  const attrs = new Map();
  const listeners = new Map();
  const classes = new Set();
  return {
    tag, id: "", textContent: "", innerHTML: "", style: {}, children: [],
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(e, fn) { listeners.set(e, fn); },
    emit(e, ev) { listeners.get(e)?.(ev); },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
  };
}

test("TransferProgress: injects DOM once, starts, clamps updates, completes, and fails with auto-hide timers", () => {
  const origDoc = globalThis.document;
  const origSetTimeout = globalThis.setTimeout;
  const origClearTimeout = globalThis.clearTimeout;
  const head = makeEl("head");
  const body = makeEl("body");
  const labelEl = makeEl("span");
  const pctEl = makeEl("span");
  const fillEl = makeEl("div");
  let barRef = null;
  const timers = [];
  globalThis.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  globalThis.clearTimeout = () => {};
  globalThis.document = {
    head, body,
    createElement(tag) {
      const el = makeEl(tag);
      if (tag === "div") {
        barRef = el;
        el._q = (s) => (s === "#etTpLabel" ? labelEl : (s === "#etTpPct" ? pctEl : (s === "#etTpFill" ? fillEl : null)));
      }
      return el;
    },
  };

  TransferProgress.start("Uploading CSV");
  assert.equal(head.children.length, 1);
  assert.equal(body.children.length, 1);
  assert.equal(labelEl.textContent, "Uploading CSV");
  assert.equal(pctEl.textContent, "…");
  assert.equal(fillEl.classList.contains("indet"), true);
  assert.equal(barRef.classList.contains("show"), true);

  TransferProgress.update(142.4, "2 MB");
  assert.equal(fillEl.classList.contains("indet"), false);
  assert.equal(fillEl.style.width, "100%");
  assert.equal(pctEl.textContent, "100% · 2 MB");

  TransferProgress.update(-10);
  assert.equal(fillEl.style.width, "0%");
  assert.equal(pctEl.textContent, "0%");

  TransferProgress.done("Export ready");
  assert.equal(pctEl.textContent, "100%");
  assert.equal(labelEl.textContent, "Export ready");
  timers.pop()();
  assert.equal(barRef.classList.contains("show"), false);

  TransferProgress.fail("Network error");
  assert.equal(labelEl.textContent, "Network error");
  assert.equal(pctEl.textContent, "Error");
  timers.pop()();

  globalThis.document = origDoc;
  globalThis.setTimeout = origSetTimeout;
  globalThis.clearTimeout = origClearTimeout;
});

test("report-viewer-styles: injects stylesheet idempotently and wraps raw HTML with CSP and viewport", () => {
  const origDoc = globalThis.document;
  const head = makeEl("head");
  let existing = null;
  globalThis.document = {
    head,
    getElementById: (id) => (id === "etReportViewerStyles" ? existing : null),
    createElement: (tag) => { const el = makeEl(tag); existing = el; return el; },
  };
  ensureViewerStyles();
  ensureViewerStyles();
  assert.equal(head.children.length, 1);
  assert.equal(existing.id, "etReportViewerStyles");

  const withHead = enhanceHtmlForResponsivePreview("<html><head><title>R</title></head><body>Hi</body></html>");
  assert.match(withHead, /Content-Security-Policy/);
  assert.match(withHead, /<title>R<\/title>/);
  const fragment = enhanceHtmlForResponsivePreview("<p>Fragment</p>");
  assert.match(fragment, /<!DOCTYPE html><html><head>/);
  assert.match(fragment, /<body><p>Fragment<\/p><\/body>/);
  globalThis.document = origDoc;
});

test("InsightsView: computes health score, weekend rhythm, runway branches, and budget alerts", () => {
  const origDoc = globalThis.document;
  const scoreEl = makeEl("span");
  const statusEl = makeEl("span");
  const arcEl = makeEl("circle");
  const stripEl = makeEl("div");
  const nodes = { healthScoreVal: scoreEl, healthStatusLabel: statusEl, healthRingFg: arcEl, insightsStrip: stripEl };
  globalThis.document = { getElementById: (id) => nodes[id] || null };

  const view = new InsightsView();
  view.render({}, "INR");
  assert.match(stripEl.innerHTML, /All Budgets On Track/);
  assert.match(stripEl.innerHTML, /Cash Runway · Ready/);
  assert.match(stripEl.innerHTML, /Log dated expenses/);

  view.render({
    incomes: [{ kind: "SALARY", incomeDate: "2026-12-01", amount: 10000 }],
    expenses: [
      { expenseDate: "2026-12-05", amount: 1000 }, // Sat
      { expenseDate: "2026-12-07", amount: 200 },  // Mon
      { expenseDate: "2026-12-14", amount: 200 },  // Mon
    ],
    budgets: [{ categoryName: "Food", limit: 500, spent: 700 }],
    recurring: [{ amount: 500, frequency: "MONTHLY" }],
  }, "INR");
  assert.match(scoreEl.textContent, /\/100$/);
  assert.match(stripEl.innerHTML, /Food Over Limit/);
  assert.match(stripEl.innerHTML, /Cash Runway · \d+ Day/);

  view.render({
    incomes: [],
    expenses: [{ expenseDate: "2026-12-05", amount: 500 }],
    budgets: [{ categoryName: "Bills", monthlyLimit: 1000, spentAmount: 900 }],
  }, "USD");
  assert.match(stripEl.innerHTML, /Bills Near Limit · 90%/);
  assert.match(stripEl.innerHTML, /Cash Runway · 0 Days/);
  assert.match(stripEl.innerHTML, /100% of tracked spend/);

  view.render({
    incomes: [{ kind: "SALARY", amount: 1000 }],
    expenses: [{ expenseDate: "2026-12-07", amount: 1200 }],
    budgets: [{ categoryName: "Misc", limitAmount: 2000, spentAmount: 100 }],
  }, "USD");
  assert.match(stripEl.innerHTML, /Cash Runway · Deficit/);
  assert.match(stripEl.innerHTML, /Zero weekend spend/);
  assert.match(stripEl.innerHTML, /All Budgets On Track/);
  globalThis.document = origDoc;
});

test("workspace-customizer-styles: injects styles and reorders sections via drag-and-drop", () => {
  const origDoc = globalThis.document;
  const head = makeEl("head");
  const body = makeEl("body");
  globalThis.document = { head, body, createElement: (tag) => makeEl(tag) };

  injectWorkspaceCustomizerStyles();
  assert.equal(head.children.length, 1);
  assert.match(head.children[0].textContent, /ws-customizing/);

  const inserted = [];
  const shell = {
    querySelectorAll: () => [s2],
    insertBefore(a, b) { inserted.push([a, b]); },
  };
  const s1 = makeEl("section");
  const s2 = makeEl("section");
  let changes = 0;
  bindSectionDragReorder(shell, [s1, s2], () => { changes++; });
  assert.equal(s1.getAttribute("draggable"), "true");

  let prevented = 0;
  const makeEv = () => ({ dataTransfer: {}, preventDefault() { prevented++; } });
  s1.emit("dragstart", makeEv());
  assert.equal(prevented, 1);

  body.classList.add("ws-customizing");
  const startEv = makeEv();
  s1.emit("dragstart", startEv);
  assert.equal(startEv.dataTransfer.effectAllowed, "move");
  assert.equal(s1.classList.contains("ws-dragging"), true);

  s2.emit("dragover", makeEv());
  assert.equal(s2.classList.contains("ws-drop-over"), true);
  s2.emit("dragleave");
  assert.equal(s2.classList.contains("ws-drop-over"), false);
  s2.emit("drop", makeEv());
  assert.deepEqual(inserted, [[s1, s2]]);
  s1.emit("dragend");
  assert.equal(s1.classList.contains("ws-dragging"), false);
  assert.equal(changes, 2);
  globalThis.document = origDoc;
});
