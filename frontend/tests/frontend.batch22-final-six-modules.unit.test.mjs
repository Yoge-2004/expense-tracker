/**
 * @module tests/frontend.batch22-final-six-modules.unit
 * @description Direct unit tests for the final 6 modules: expense-crud-plugin,
 * planning-crud-plugin, not-found-renderer, theme-dom-applier, theme-media-store, and dialog.
 * Run with: node --test frontend/tests/frontend.batch22-final-six-modules.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");

const STUBS = {
  "theme-palette-clusterer.js": `export function extractClustersFromCanvas() { return []; }`,
  "theme-media-extract.js": `export function mountVideoWallpaper() {} export function clearVideoWallpaper() {} export function syncThemeIconsAndBrowserChrome() {} export async function extractPaletteFromImage() {} export async function extractPaletteFromVideo() {} export async function compressImageForCloud() {}`,
};
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  const stubKey = Object.keys(STUBS).find((k) => norm.endsWith(k));
  let src = stubKey ? STUBS[stubKey] : fs.readFileSync(norm, "utf8");
  const dir = path.dirname(norm);
  if (!stubKey) for (const m of [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)]) {
    src = src.replace(m[0], `${m[1]}${await toDataUrl(path.resolve(dir, m[2]))}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}
async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const { initExpenseCrud } = await loadBrowserEsm("features/ledger/expense-crud-plugin.js");
const { initPlanningCrud } = await loadBrowserEsm("features/ledger/planning-crud-plugin.js");
const { createTransferJobsController } = await loadBrowserEsm("features/transfer/transfer-jobs-panel.js");
const { initReportsAndTransfers } = await loadBrowserEsm("features/transfer/reports-plugin.js");
const { drawTankScene } = await loadBrowserEsm("pages/not-found/not-found-renderer.js");
const { applyExtractedColors, clearCustomColorVars, applyFontTokens, syncStudioControls } = await loadBrowserEsm("services/theme/theme-dom-applier.js");
const { saveWallpaperBlob, loadWallpaperBlob, clearWallpaperBlob } = await loadBrowserEsm("services/theme/theme-media-store.js");
const { uiPrompt, uiConfirm } = await loadBrowserEsm("ui/dialog.js");

function makeEl(tag = "div") {
  const listeners = new Map(), classes = new Set(), attrs = new Map();
  return {
    tagName: tag.toUpperCase(), id: "", value: "", textContent: "", innerHTML: "", dataset: {},
    style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } },
    children: [], options: [], selectedOptions: [{}], hidden: false, open: false,
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; }, remove() {}, reset() {}, focus() {},
    showModal() { this.open = true; }, close() { this.open = false; this.emit("close"); },
    dispatchEvent() {}, querySelector(s) { return this._q?.(s) || null; }, querySelectorAll() { return []; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev = {}) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); }, remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("expense-crud-plugin: opens new modal, submits expense, edits, deletes, and splits to loan", async () => {
  const origDoc = globalThis.document;
  const ids = {}; ["expenseForm", "expId", "expDesc", "expAmount", "expDate", "expCategory", "expRecurring", "expFrequency", "expInterval", "expenseModalTitle", "loanPerson", "loanAmount", "loanType", "loanNote", "loanExpenseId", "loanAdjDate"].forEach((k) => { ids[k] = makeEl(); });
  globalThis.document = { getElementById: (id) => ids[id] || null, querySelectorAll: () => [] };
  const handlers = new Map(), calls = [], refreshes = [];
  const api = initExpenseCrud({
    finance: {
      createExpense: async (p) => { calls.push(["create", p]); return { id: 10 }; },
      createRecurring: async (p) => { calls.push(["createRecurring", p]); return { id: 11 }; },
      updateExpense: async (id, p) => { calls.push(["update", id, p]); return { id }; },
      deleteExpense: async (id) => calls.push(["delete", id]),
      mlSubmitFeedback: async () => {},
    },
    bus: { emit() {}, on: (e, fn) => handlers.set(e, fn) },
    modal: { open: (m) => calls.push(["open", m]), close: (m) => calls.push(["close", m]) },
    toast: { show() {}, error() {} }, soundFx: { chime() {} },
    uiConfirm: async () => true,
    getSnapshot: () => ({ expenses: [
      { id: 5, description: "Dinner", amount: 80, categoryId: 2 },
      { id: 6, description: "Rent", amount: 80, categoryId: 2, recurring: true },
    ] }),
    setFieldValue: (id, v) => { if (ids[id]) ids[id].value = v; },
    getExpenseAiPlugin: () => null, todayISO: () => "2026-12-29", burstConfetti() {}, refreshData: async (resources) => { refreshes.push(resources); },
  });
  api.openNewExpense(); assert.equal(ids.expenseModalTitle.textContent, "Record Expense");
  ids.expDesc.value = "Coffee"; ids.expAmount.value = "4.5"; ids.expCategory.value = "1"; ids.expRecurring.value = "false";
  ids.expenseForm.emit("submit", { preventDefault() {}, target: ids.expenseForm });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.some((c) => c[0] === "create" && c[1].description === "Coffee"), true);
  assert.deepEqual(refreshes.at(-1), ["expenses", "budgets", "notifications"]);
  ids.expId.value = "";
  ids.expDesc.value = "Rent";
  ids.expAmount.value = "80";
  ids.expCategory.value = "1";
  ids.expRecurring.value = "true";
  ids.expenseForm.emit("submit", { preventDefault() {}, target: ids.expenseForm });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(refreshes.at(-1), ["expenses", "recurring", "budgets", "notifications"]);
  ids.expId.value = "6";
  ids.expRecurring.value = "false";
  ids.expenseForm.emit("submit", { preventDefault() {}, target: ids.expenseForm });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(refreshes.at(-1), ["expenses", "recurring", "budgets", "notifications"]);
  handlers.get("expense:split")(5); assert.equal(ids.loanAmount.value, "40.00"); assert.equal(ids.loanNote.value, "Split: Dinner");
  await handlers.get("expense:delete")(5); assert.equal(calls.some((c) => c[0] === "delete" && c[1] === 5), true);
  assert.deepEqual(refreshes.at(-1), ["expenses", "budgets", "notifications"]);
  globalThis.document = origDoc;
});

test("planning-crud-plugin: submits income/budget/goal/loan and handles settle/delete bus events", async () => {
  const origDoc = globalThis.document;
  const ids = {}; ["incomeForm", "incId", "incKind", "incSource", "incDesc", "incAmount", "incDate", "incRecurring", "budgetForm", "budCategory", "budLimit", "budPeriod", "goalForm", "goalId", "goalName", "goalTarget", "depositForm", "depGoalId", "depAmount", "loanForm", "loanId", "loanPerson", "loanType", "loanAmount"].forEach((k) => { ids[k] = makeEl(); });
  globalThis.document = { getElementById: (id) => ids[id] || null };
  const handlers = new Map(), calls = [];
  initPlanningCrud({
    finance: {
      createIncome: async () => calls.push("inc"),
      saveBudget: async () => calls.push("bud"),
      createGoal: async () => calls.push("goal"),
      depositGoal: async () => calls.push("dep"),
      createLoan: async () => calls.push("loan"),
      settleLoan: async () => calls.push("settle"),
      deleteLoan: async () => calls.push("delLoan"),
    },
    bus: { on: (e, fn) => handlers.set(e, fn) },
    modal: { open() {}, close() {} }, toast: { show() {}, error() {} }, soundFx: { chime() {} },
    getSnapshot: () => ({ incomes: [], goals: [], loans: [] }),
    setFieldValue: (id, v) => { if (ids[id]) ids[id].value = v; }, resetIncomeModal() {},
    kindOfIncome: () => "SALARY", todayISO: () => "2026-12-29", burstConfetti() {}, refreshData: async () => {},
  });

  test("completed background imports refresh mapped resources and unknown scopes trigger a full refresh", async () => {
    const previousDocument = globalThis.document, previousWindow = globalThis.window;
    const panel = {
      style: {}, innerHTML: "",
      querySelector: () => null,
      querySelectorAll: () => [],
      replaceChildren() {},
    };
    globalThis.document = {
      hidden: false,
      getElementById: (id) => id === "bgTransferJobsPanel" ? panel : null,
      addEventListener() {},
      createElement: () => panel,
      querySelector: () => null,
    };
    globalThis.window = { addEventListener() {} };
    const refreshes = [];
    const controller = createTransferJobsController({
      finance: {
        listTransferJobs: async () => [
          { jobId: "income-import", type: "IMPORT", scope: "incomes", status: "COMPLETED" },
          { jobId: "unknown-import", type: "IMPORT", scope: "unknown", status: "COMPLETED" },
        ],
      },
      toast: { show() {}, error() {} },
      openReportPreview() {},
      esc: (value) => String(value),
      refreshData: (resources) => refreshes.push(resources),
    });
    await controller.refreshTransferJobs();
    assert.deepEqual(refreshes, [["incomes"], null]);
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  });

  test("foreground statement imports refresh expenses, incomes, budgets, and notifications", async () => {
    const previousDocument = globalThis.document, previousWindow = globalThis.window;
    const inputs = new Map();
    const makeInput = () => {
      const listeners = new Map();
      return {
        files: [{ name: "statement.csv" }],
        value: "",
        addEventListener: (name, callback) => listeners.set(name, callback),
        click() {},
        fire: (name, event) => listeners.get(name)?.(event),
      };
    };
    ["importExpensesFile", "importIncomesFile", "reconcileStmtFile"].forEach((id) => inputs.set(id, makeInput()));
    globalThis.document = {
      getElementById: (id) => inputs.get(id) || null,
      querySelectorAll: () => [],
      addEventListener() {},
      hidden: true,
    };
    globalThis.window = { addEventListener() {} };
    const refreshes = [];
    initReportsAndTransfers({
      finance: { importFile: async () => {} },
      session: {},
      toast: { show() {}, error() {} },
      openReportPreview: async () => {},
      todayISO: () => "2026-12-31",
      formatMoney: (amount) => String(amount),
      esc: (value) => String(value),
      refreshData: (resources) => refreshes.push(resources),
    });
    for (const id of ["importExpensesFile", "importIncomesFile", "reconcileStmtFile"]) {
      const target = inputs.get(id);
      await target.fire("change", { target });
    }
    assert.deepEqual(refreshes, [
      ["expenses", "budgets", "notifications"],
      ["incomes"],
      ["expenses", "incomes", "budgets", "notifications"],
    ]);
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  });
  ids.incSource.value = "Acme"; ids.incAmount.value = "1000";
  ids.incomeForm.emit("submit", { preventDefault() {}, target: ids.incomeForm });
  ids.budLimit.value = "500"; ids.budgetForm.emit("submit", { preventDefault() {}, target: ids.budgetForm });
  ids.goalName.value = "Trip"; ids.goalTarget.value = "2000"; ids.goalForm.emit("submit", { preventDefault() {}, target: ids.goalForm });
  ids.depGoalId.value = "1"; ids.depAmount.value = "100"; ids.depositForm.emit("submit", { preventDefault() {}, target: ids.depositForm });
  ids.loanPerson.value = "Sam"; ids.loanType.value = "LENT"; ids.loanAmount.value = "50"; ids.loanForm.emit("submit", { preventDefault() {}, target: ids.loanForm });
  await handlers.get("loan:settle")(1); await handlers.get("loan:delete")(1);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls, ["inc", "bud", "goal", "dep", "loan", "settle", "delLoan"]);
  globalThis.document = origDoc;
});

test("not-found-renderer: drawTankScene renders sky, digits, kelp, fish, water, bubbles, and floor", () => {
  const ops = [];
  const grad = { addColorStop() {} };
  const ctx = new Proxy({}, { get: (_, k) => (k === "createLinearGradient" ? () => grad : (...a) => ops.push(k)) });
  drawTankScene(ctx, {
    W: 800, H: 600, WATER_LINE: 300, FLOOR_Y: 560, COLS: 2,
    cols: [{ y: 300 }, { y: 302 }, { y: 300 }],
    digits: [{ ch: "4", x: 300, y: 280, size: 80, angle: 0 }],
    kelp: [{ x: 100, h: 90, segs: 3, phase: 0, hue: "#2a6" }],
    fish: [{ x: 200, y: 400, vx: 1, size: 8, phase: 0, col: "#f90" }],
    bubbles: [{ x: 150, y: 350, r: 3 }], droplets: [{ x: 160, y: 260, r: 2, alpha: 0.7 }], time: 1.2,
  });
  assert.ok(ops.includes("fillText") && ops.includes("roundRect") && ops.includes("quadraticCurveTo"));
});

test("theme-dom-applier: applies extracted colors, fonts, clears vars, and syncs studio controls", () => {
  const origDoc = globalThis.document;
  const root = makeEl("html"), btn = Object.assign(makeEl("button"), { dataset: { presetId: "noir" } });
  const sel = Object.assign(makeEl("select"), { options: [{ value: "noir" }] });
  globalThis.document = {
    documentElement: root, head: makeEl("head"),
    getElementById: (id) => (id === "quickPaletteSelect" ? sel : null),
    querySelectorAll: () => [btn], createElement: (t) => makeEl(t),
  };
  applyExtractedColors(["#4b9aab", "#d4ae6d", "#76b39d"], false);
  assert.ok(root.style["--c1"] && root.style["--bg"] && root.style["--palette-8"]);
  applyFontTokens({ fontChoice: "mono" }); assert.match(root.style["--font-display"], /IBM Plex Mono/);
  syncStudioControls({ presetId: "noir", fontChoice: "mono" }); assert.equal(btn.classList.contains("active"), true);
  clearCustomColorVars(); assert.equal(root.style["--c1"], undefined);
  globalThis.document = origDoc;
});

test("theme-media-store: saves, loads, and clears wallpaper blobs via IndexedDB", async () => {
  const origIdb = globalThis.indexedDB;
  const store = new Map();
  globalThis.indexedDB = {
    open() {
      const req = {};
      queueMicrotask(() => {
        req.result = {
          objectStoreNames: { contains: () => true }, close() {},
          transaction() {
            const tx = {
              objectStore: () => ({
                put(v, k) { store.set(k, v); queueMicrotask(() => tx.oncomplete?.()); },
                get(k) { const r = {}; queueMicrotask(() => { r.result = store.get(k); r.onsuccess?.(); }); return r; },
                delete(k) { store.delete(k); queueMicrotask(() => tx.oncomplete?.()); },
              }),
            };
            return tx;
          },
        };
        req.onsuccess?.();
      });
      return req;
    },
  };
  await saveWallpaperBlob({ size: 42 }, "image");
  const loaded = await loadWallpaperBlob(); assert.deepEqual(loaded, { blob: { size: 42 }, mediaKind: "image" });
  await clearWallpaperBlob(); assert.equal(await loadWallpaperBlob(), null);
  globalThis.indexedDB = origIdb;
});

test("dialog: uiPrompt resolves input value and uiConfirm resolves boolean confirmation", async () => {
  const origDoc = globalThis.document, origDlg = globalThis.HTMLDialogElement;
  globalThis.HTMLDialogElement = function () {}; globalThis.HTMLDialogElement.prototype = { closedBy: "" };
  const head = makeEl("head"), body = makeEl("body");
  let lastDlg = null, formEl = null, inpEl = null;
  globalThis.document = {
    head, body, getElementById: () => null,
    createElement: (t) => {
      const el = makeEl(t);
      if (t === "dialog") {
        formEl = makeEl("form"); inpEl = makeEl("input");
        el._q = (s) => (s === "#etDlgForm" ? formEl : s === "#etDlgInput" ? inpEl : null);
        lastDlg = el;
      }
      return el;
    },
  };
  const p = uiPrompt({ title: "PIN" });
  inpEl.value = "123456"; formEl.emit("submit", { preventDefault() {} });
  assert.equal(await p, "123456");
  const c = uiConfirm({ title: "Delete?" });
  lastDlg.emit("click", { target: { closest: (s) => (s === "[data-dlg-ok]" ? {} : null) } });
  assert.equal(await c, true);
  globalThis.document = origDoc; globalThis.HTMLDialogElement = origDlg;
});
