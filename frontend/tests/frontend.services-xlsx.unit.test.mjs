/**
 * @module tests/frontend.services-xlsx.unit
 * @description Unit tests for API base URL discovery/validation, FinanceService gateway contracts, and XLSX ZIP/color/number helpers.
 * Run with: node --test frontend/tests/frontend.services-xlsx.unit.test.mjs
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
    const depUrl = await toDataUrl(path.resolve(dir, m[2]));
    src = src.replace(m[0], `${m[1]}${depUrl}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}

async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const { resolveApiBase, setApiBase, buildApiUrl, LOCAL_BACKEND, CLOUD_FALLBACK } = await loadBrowserEsm("core/api-config.js");
const { FinanceService, resourcesAffectedBy } = await loadBrowserEsm("services/finance-service.js");
const { formatExcelNumber, ooxmlColorToCss, unzipEntries } = await loadBrowserEsm("ui/reports/xlsx-styles.js");

function withGlobals(overrides, fn) {
  const saved = new Map();
  for (const [k, v] of Object.entries(overrides)) {
    saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  }
  const restore = () => {
    for (const [k, desc] of saved.entries()) {
      if (desc) Object.defineProperty(globalThis, k, desc);
      else delete globalThis[k];
    }
  };
  try {
    const out = fn();
    if (out && typeof out.then === "function") return out.finally(restore);
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function makeSingleEntryZip(fileName, content) {
  const enc = new TextEncoder();
  const nameBytes = enc.encode(fileName);
  const dataBytes = enc.encode(content);
  const lfhLen = 30 + nameBytes.length;
  const cdLen = 46 + nameBytes.length;
  const buf = new ArrayBuffer(lfhLen + dataBytes.length + cdLen + 22);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);

  dv.setUint32(0, 0x04034b50, true);
  dv.setUint16(26, nameBytes.length, true);
  u8.set(nameBytes, 30);
  u8.set(dataBytes, lfhLen);

  const cdOff = lfhLen + dataBytes.length;
  dv.setUint32(cdOff, 0x02014b50, true);
  dv.setUint16(cdOff + 10, 0, true);
  dv.setUint32(cdOff + 20, dataBytes.length, true);
  dv.setUint16(cdOff + 28, nameBytes.length, true);
  dv.setUint32(cdOff + 42, 0, true);
  u8.set(nameBytes, cdOff + 46);

  const eocdOff = cdOff + cdLen;
  dv.setUint32(eocdOff, 0x06054b50, true);
  dv.setUint16(eocdOff + 10, 1, true);
  dv.setUint32(eocdOff + 16, cdOff, true);
  return buf;
}

test("api-config resolves origins across hosts, overrides, and rejects unsafe schemes", () => {
  const store = makeStorage();
  withGlobals({ localStorage: store, window: { location: { protocol: "http:", hostname: "localhost", port: "8080" } } }, () => {
    assert.equal(resolveApiBase(), "");
    assert.equal(buildApiUrl("api/health"), "/api/health");
    assert.equal(buildApiUrl("https://cdn.example/x"), "https://cdn.example/x");

    setApiBase("javascript:alert(1)");
    assert.equal(store.getItem("et_api_base_url"), null);
    setApiBase("https://api.example.com///");
    assert.equal(resolveApiBase(), "");
    setApiBase(`${CLOUD_FALLBACK}///`);
    assert.equal(resolveApiBase(), CLOUD_FALLBACK);
    assert.equal(buildApiUrl("/api/ping"), `${CLOUD_FALLBACK}/api/ping`);
    setApiBase("");
    assert.equal(store.getItem("et_api_base_url"), null);
  });

  withGlobals({ localStorage: makeStorage(), window: { location: { protocol: "http:", hostname: "localhost", port: "5500" } } }, () => {
    assert.equal(resolveApiBase(), LOCAL_BACKEND);
  });
  withGlobals({ localStorage: makeStorage(), window: { location: { protocol: "https:", hostname: "my-app.netlify.app", port: "" } } }, () => {
    assert.equal(resolveApiBase(), "");
  });
  withGlobals({ localStorage: makeStorage(), window: { location: { protocol: "https:", hostname: "demo.hf.space", port: "" } } }, () => {
    assert.equal(resolveApiBase(), "");
  });
  withGlobals({ localStorage: makeStorage(), window: { location: { protocol: "https:", hostname: "user.github.io", port: "" } } }, () => {
    assert.equal(resolveApiBase(), CLOUD_FALLBACK);
  });
});

test("FinanceService mlSubmitFeedback guards IDs and clamps confidence", async () => {
  const calls = [];
  const http = { post: async (u, b) => { calls.push({ u, b }); return { ok: true }; } };
  const svc = new FinanceService(http, { userId: 42, currency: "INR" });

  assert.equal(await svc.mlSubmitFeedback("coffee", "food", "dining", 0.9, "v1", "abc"), null);
  assert.equal(calls.length, 0);

  await svc.mlSubmitFeedback("coffee", "Food & Dining", "Groceries", 1.8, "v2", "105");
  assert.equal(calls[0].u, "/api/ml/feedback");
  assert.equal(calls[0].b.confidence, 1);
  assert.equal(calls[0].b.transactionId, "105");

  await svc.mlSubmitFeedback("tea", "food", "food", NaN, "v2", "106");
  assert.equal(calls[1].b.confidence, 0.85);
});

test("FinanceService loadAll degrades partial failures and routes imports/exports cleanly", async () => {
  const urls = [];
  const http = {
    get: async (u) => {
      urls.push(u);
      if (u.includes("/incomes/")) throw new Error("down");
      if (u.includes("/categories/user/")) return [{ id: 1, name: "Food" }];
      if (u.includes("/categories/global")) return [{ id: 2, name: "Food & Dining" }];
      if (u.includes("/metrics/")) return { totalDebt: 500 };
      return [];
    },
    upload: async (u) => { urls.push(`UPLOAD:${u}`); return { ok: true }; },
    download: async (u) => { urls.push(`DL:${u}`); return { ok: true }; }
  };
  await withGlobals({ FormData: class { append() {} } }, async () => {
    const svc = new FinanceService(http, { userId: 7, currency: "INR" });
    const data = await svc.loadAll();
    assert.deepEqual(data.incomes, []);
    assert.deepEqual(data.loadState.incomes, { status: "error", error: "down" });
    assert.deepEqual(data.loadState.expenses, { status: "success", error: null });
    assert.deepEqual(data.loanMetrics, { totalDebt: 500 });
    assert.equal(data.categories.length >= 1, true);

    urls.length = 0;
    await svc.loadAll(["expenses"]);
    assert.deepEqual(urls, ["/api/expenses/user/7"]);

    await svc.importFile("statement", { name: "bank.csv" });
    await svc.importFile("expenses", { name: "exp.xlsx" });
    await svc.importFile("incomes", { name: "inc.json" });
    await svc.exportRangeBlob("2026-01-01", "2026-03-31", "pdf");
    await svc.getMonthlyReport("2026-12");

    assert.ok(urls.includes("UPLOAD:/api/expenses/user/7/import/statement"));
    assert.ok(urls.includes("UPLOAD:/api/expenses/user/7/import/xlsx"));
    assert.ok(urls.includes("UPLOAD:/api/incomes/user/7/import/json"));
    assert.ok(urls.includes("DL:/api/reports/user/7/export/range/pdf?from=2026-01-01&to=2026-03-31&currency=INR"));
    assert.ok(urls.includes("/api/reports/monthly/user/7?year=2026&month=12"));
  });

  test("resourcesAffectedBy maps expense, recurring, statement, and loan imports safely", () => {
    assert.deepEqual(resourcesAffectedBy("expense"), ["expenses", "budgets", "notifications"]);
    assert.deepEqual(resourcesAffectedBy("recurring-expense"), ["expenses", "recurring", "budgets", "notifications"]);
    assert.deepEqual(resourcesAffectedBy("statement"), ["expenses", "incomes", "budgets", "notifications"]);
    assert.deepEqual(resourcesAffectedBy("loan"), ["loans", "loanMetrics", "notifications"]);
    assert.deepEqual(resourcesAffectedBy("income"), ["incomes"]);
    assert.equal(resourcesAffectedBy("unexpected-kind"), null);
  });
});

test("xlsx-styles formats Excel numbers, colors, and unzips stored XML entries", async () => {
  assert.equal(formatExcelNumber("not-a-num", "0.00"), "not-a-num");
  assert.equal(formatExcelNumber(0.256, "0.0%"), "25.6%");
  assert.equal(formatExcelNumber(-1234.5, '"₹"#,##0.00'), "-₹1,234.50");
  assert.equal(formatExcelNumber(42, "General"), "42");

  const mkColor = (attrs) => ({ getAttribute: (k) => attrs[k] ?? null });
  assert.equal(ooxmlColorToCss(null), "");
  assert.equal(ooxmlColorToCss(mkColor({ rgb: "FF12AB34" })), "#12AB34");
  assert.equal(ooxmlColorToCss(mkColor({ rgb: "#00ff00" })), "#00ff00");
  assert.equal(ooxmlColorToCss(mkColor({ theme: "4" })), "#4472c4");
  assert.equal(ooxmlColorToCss(mkColor({ rgb: "invalid" })), "");

  await assert.rejects(() => unzipEntries(new Uint8Array(10).buffer), /Not a valid \.xlsx archive/);
  const xmlZip = makeSingleEntryZip("xl/workbook.xml", "<workbook/>");
  const files = await unzipEntries(xmlZip);
  assert.equal(files.get("xl/workbook.xml"), "<workbook/>");

  const binZip = makeSingleEntryZip("media/logo.png", "PNG");
  assert.equal((await unzipEntries(binZip)).size, 0);
});
