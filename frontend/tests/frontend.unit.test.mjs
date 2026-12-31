/**
 * @module tests/frontend.unit
 * @description Core frontend unit tests covering formatters, finance-math,
 * EventBus, category-utils, FinanceService transfer jobs, and html-partials.
 * Run with: node --test frontend/tests/frontend.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");

/**
 * Loads browser ES modules (.js without package.json type:module) in Node 18+
 * by resolving relative imports recursively into data: URLs.
 */
const moduleCache = new Map();
async function loadBrowserEsm(absPath) {
  const norm = path.resolve(absPath);
  if (moduleCache.has(norm)) return moduleCache.get(norm);
  let src = fs.readFileSync(norm, "utf8");
  const dir = path.dirname(norm);
  const importMatches = [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)];
  for (const m of importMatches) {
    const depPath = path.resolve(dir, m[2]);
    const depUrl = await toDataUrl(depPath);
    src = src.replace(m[0], `${m[1]}${depUrl}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  const mod = await import(url);
  moduleCache.set(norm, mod);
  return mod;
}

const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  let src = fs.readFileSync(norm, "utf8");
  const dir = path.dirname(norm);
  const importMatches = [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)];
  for (const m of importMatches) {
    const depPath = path.resolve(dir, m[2]);
    const depUrl = await toDataUrl(depPath);
    src = src.replace(m[0], `${m[1]}${depUrl}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}

const formatters = await loadBrowserEsm(path.join(FE_JS, "core/formatters.js"));
const financeMath = await loadBrowserEsm(path.join(FE_JS, "core/finance-math.js"));
const { EventBus } = await loadBrowserEsm(path.join(FE_JS, "core/event-bus.js"));
const categoryUtils = await loadBrowserEsm(path.join(FE_JS, "core/category-utils.js"));
const { FinanceService, canonicalCategoryKey, createLatestRequestGuard } = await loadBrowserEsm(path.join(FE_JS, "services/finance-service.js"));

test("formatters: esc neutralizes XSS payloads and handles null/undefined", () => {
  assert.equal(formatters.esc('<script>alert("xss")</script>'), "&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
  assert.equal(formatters.esc("O'Reilly & Co"), "O&#39;Reilly &amp; Co");
  assert.equal(formatters.esc(null), "");
  assert.equal(formatters.esc(undefined), "");
});

test("formatters: formatMoney handles INR/USD/negative/NaN/zero safely", () => {
  assert.match(formatters.formatMoney(1250.5, "INR"), /1,250\.50/);
  assert.match(formatters.formatMoney(0, "USD"), /0\.00/);
  assert.match(formatters.formatMoney(Number.NaN, "INR"), /0\.00/);
  assert.match(formatters.formatMoney(-420, "INR"), /420/);
  assert.match(formatters.todayISO(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(typeof formatters.formatDate("2026-12-21"), "string");
});

test("formatters: base64url roundtrip", () => {
  const original = new Uint8Array([0, 1, 2, 250, 251, 252, 255]);
  const encoded = formatters.bytesToB64u(original);
  assert.ok(!encoded.includes("+") && !encoded.includes("/") && !encoded.includes("="));
  const decoded = formatters.b64uToBytes(encoded);
  assert.deepEqual(Array.from(decoded), Array.from(original));
});

test("finance-math: earned, custody, reimbursement, and netSpent math", () => {
  assert.equal(financeMath.amountOf("125.50"), 125.5);
  assert.equal(financeMath.amountOf(null), 0);
  assert.equal(financeMath.amountOf("not-a-number"), 0);

  const incomes = [
    { amount: 50000, kind: "SALARY" },
    { amount: 5000, kind: "REIMBURSEMENT" },
    { amount: 10000, kind: "CUSTODY" },
  ];
  const expenses = [
    { amount: 12000, expenseDate: "2026-12-01" },
    { amount: 3000, expenseDate: "2026-12-10" },
  ];
  assert.equal(financeMath.earnedTotal(incomes), 50000);
  assert.equal(financeMath.custodyTotal(incomes), 10000);
  assert.equal(financeMath.reimbursedTotal(incomes), 5000);
  assert.equal(financeMath.netSpent(expenses, incomes), 10000);

  assert.equal(financeMath.toMonthlyRate(1200, "YEARLY"), 100);
  assert.ok(financeMath.toMonthlyRate(700, "WEEKLY") > 2900 && financeMath.toMonthlyRate(700, "WEEKLY") < 3100);
  assert.ok(financeMath.computeDailyBurnRate(expenses, 15000, new Date("2026-12-15T12:00:00Z")) > 0);
  assert.equal(financeMath.computeDailyBurnRate([], 0, new Date("2026-12-15T12:00:00Z")), 0);
});

test("event-bus: subscribe, emit, and unsubscribe cleanly", () => {
  const bus = new EventBus();
  const seen = [];
  const off = bus.on("tx:added", (p) => seen.push(p));
  bus.emit("tx:added", { id: 1 });
  off();
  bus.emit("tx:added", { id: 2 });
  assert.deepEqual(seen, [{ id: 1 }]);
});

test("category-utils: deduplicates categories and matches aliases", () => {
  const deduped = categoryUtils.dedupeCategories([
    { id: 1, name: "Food & Dining" },
    { id: 2, name: "food & dining" },
    { id: 3, name: "Transport" },
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(categoryUtils.normCatLabel("  Food_&_Dining  "), "FOOD DINING");
  assert.equal(canonicalCategoryKey("  Food & Dining "), "food");
  const opts = deduped.map((c) => ({ value: String(c.id), textContent: c.name }));
  const matched = categoryUtils.matchCategoryOption(opts, ["dining", "food"]);
  assert.equal(matched?.value, "1");
});

test("latest-request guard helper and dashboard refresh use resource-scoped ordering", async () => {
  const guard = createLatestRequestGuard();
  const applied = [];
  const request = (delay, value) => {
    const sequence = guard.next();
    return new Promise((resolve) => setTimeout(resolve, delay, value)).then((result) => {
      if (guard.isCurrent(sequence)) applied.push(result);
    });
  };
  await Promise.all([request(15, "older"), request(1, "newer")]);
  assert.deepEqual(applied, ["newer"]);
  const dashboard = fs.readFileSync(path.join(FE_JS, "pages/dashboard-page.js"), "utf8");
  assert.match(dashboard, /refreshResourceSequence = new Map\(\)/);
  assert.match(dashboard, /requested\.filter\(\(name\) => refreshResourceSequence\.get\(name\) === sequence\)/);
});

test("FinanceService: async resumable transfer jobs endpoints & polling contract", async () => {
  const calls = [];
  let pollCount = 0;
  const mockHttp = {
    post: async (url, body) => {
      calls.push(["POST", url, body]);
      return { jobId: "job-42", status: "QUEUED", progress: 0 };
    },
    upload: async (url, fd) => {
      calls.push(["UPLOAD", url, fd]);
      return { jobId: "imp-7", status: "QUEUED", progress: 0 };
    },
    get: async (url) => {
      calls.push(["GET", url]);
      if (url.endsWith("/jobs")) return [{ jobId: "job-42", status: "COMPLETED", downloadReady: true }];
      pollCount++;
      return pollCount >= 2
        ? { jobId: "job-42", status: "COMPLETED", progress: 100, downloadReady: true }
        : { jobId: "job-42", status: "RUNNING", progress: 50, downloadReady: false };
    },
    download: async (url) => {
      calls.push(["DOWNLOAD", url]);
      return new Blob(["ok"]);
    },
    del: async (url) => {
      calls.push(["DELETE", url]);
      return { jobId: "job-42", status: "CANCELLED" };
    },
  };

  const svc = new FinanceService(mockHttp, { userId: 7, currency: "INR" });
  const queued = await svc.startExportJob({ scope: "range", format: "excel", from: "2026-01-01", to: "2026-12-21" });
  assert.equal(queued.jobId, "job-42");
  assert.match(calls[0][1], /\/api\/transfers\/user\/7\/exports\?.*scope=range.*format=excel/);

  const progressUpdates = [];
  const done = await svc.waitForTransferJob("job-42", {
    pollMs: 5,
    onProgress: (j) => progressUpdates.push(j.status),
  });
  assert.equal(done.status, "COMPLETED");
  assert.deepEqual(progressUpdates, ["RUNNING", "COMPLETED"]);

  const jobs = await svc.listTransferJobs();
  assert.equal(jobs.length, 1);

  const blob = await svc.downloadTransferJob("job-42");
  assert.ok(blob instanceof Blob);

  const cancelled = await svc.cancelTransferJob("job-42");
  assert.equal(cancelled.status, "CANCELLED");

  const ac = new AbortController();
  ac.abort();
  await assert.rejects(() => svc.waitForTransferJob("job-42", { signal: ac.signal }), /AbortError/);

  const activeCalls = [];
  const activeService = new FinanceService({
    get: async (url, options) => {
      activeCalls.push({ url, options });
      return { jobId: "job-active", status: "RUNNING" };
    },
  }, { userId: 7 });
  const activeAbort = new AbortController();
  const activeWait = activeService.waitForTransferJob("job-active", { pollMs: 30_000, signal: activeAbort.signal });
  await new Promise((resolve) => setTimeout(resolve, 0));
  activeAbort.abort();
  await assert.rejects(activeWait, { name: "AbortError" });
  assert.equal(activeCalls.length, 1);
  assert.equal(activeCalls[0].options.signal, activeAbort.signal);
});

test("reports-plugin.js and transfer-jobs-panel.js parse cleanly as valid ESM", () => {
  const src = fs.readFileSync(path.join(FE_JS, "features/transfer/reports-plugin.js"), "utf8");
  const panelSrc = fs.readFileSync(path.join(FE_JS, "features/transfer/transfer-jobs-panel.js"), "utf8");
  assert.match(src, /export function initReportsAndTransfers/);
  assert.match(src, /startImportJob/);
  assert.match(panelSrc, /export function createTransferJobsController/);
  assert.match(panelSrc, /bgTransferJobsPanel/);
  assert.match(panelSrc, /startExportJob/);
  new vm.Script(src.replace(/^import .*$/gm, "").replace(/^export /gm, ""));
  new vm.Script(panelSrc.replace(/^import .*$/gm, "").replace(/^export /gm, ""));
});

test("html-partials: mounts local partials and blocks unsafe URL schemes", async () => {
  const { mountHtmlPartials } = await loadBrowserEsm(path.join(FE_JS, "core/html-partials.js"));
  const replaced = [];
  const fakeDoc = {
    createElement: () => ({ innerHTML: "", get content() { return this.innerHTML; } }),
  };
  const makeSlot = (attr) => ({
    getAttribute: () => attr,
    replaceWith: (content) => replaced.push({ attr, content }),
  });
  const root = {
    ownerDocument: fakeDoc,
    querySelectorAll: () => [
      makeSlot("partials/dashboard-modals.html"),
      makeSlot("https://evil.example/x.html"),
      makeSlot("javascript:alert(1)"),
    ],
  };
  const fetcher = async (url) => ({
    ok: true,
    status: 200,
    text: async () => `<dialog id="loaded">${url}</dialog>`,
  });
  const count = await mountHtmlPartials(root, fetcher);
  assert.equal(count, 1);
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].attr, "partials/dashboard-modals.html");
  assert.match(replaced[0].content, /<dialog id="loaded">/);

  // Verify the real extracted partial exists and contains key modal IDs
  const realPartial = fs.readFileSync(path.resolve(__dirname, "../partials/dashboard-modals.html"), "utf8") + fs.readFileSync(path.resolve(__dirname, "../partials/dashboard-workspace-modals.html"), "utf8");
  for (const id of ["expenseModal", "incomeModal", "cmdPalette", "helpModal"]) {
    assert.ok(realPartial.includes(`id="${id}"`), `Missing modal #${id} in dashboard-modals.html`);
  }
});
