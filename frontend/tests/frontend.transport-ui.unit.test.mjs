/**
 * @module tests/frontend.transport-ui.unit
 * @description Unit tests for HttpClient security/CSRF/401/error handling, smart modal progressive disclosure, and XLSX column helpers.
 * Run with: node --test frontend/tests/frontend.transport-ui.unit.test.mjs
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

const { HttpClient } = await loadBrowserEsm("core/http-client.js");
const { isoOffset, setInputVal, mountProgressiveDisclosure } = await loadBrowserEsm("ui/smart-modal-parser.js");
const { colIndexToLetter } = await loadBrowserEsm("ui/reports/xlsx-parser.js");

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

function mockRes({ ok = true, status = 200, ct = "application/json", body = {}, text = "" } = {}) {
  return {
    ok,
    status,
    headers: { get: (k) => (k.toLowerCase() === "content-type" ? ct : "") },
    json: async () => body,
    text: async () => text,
    blob: async () => ({ size: 1, type: ct })
  };
}

test("HttpClient attaches Bearer token and sends CSRF header only on mutating methods", () => {
  withGlobals({ document: { cookie: "OTHER=1; ET_CSRF=tok%2F123" } }, () => {
    const http = new HttpClient({ token: "jwt-abc", clear() {} });
    const getH = http._headers(true, "GET");
    assert.equal(getH.Authorization, "Bearer jwt-abc");
    assert.equal(getH["Content-Type"], "application/json");
    assert.equal(getH["X-XSRF-TOKEN"], undefined);
    assert.equal(http._headers(true, "HEAD")["X-XSRF-TOKEN"], undefined);
    assert.equal(http._headers(true, "OPTIONS")["X-XSRF-TOKEN"], undefined);

    const postH = http._headers(true, "POST");
    assert.equal(postH["X-XSRF-TOKEN"], "tok/123");
    assert.equal(http._headers(false, "DELETE")["Content-Type"], undefined);
    assert.equal(http._headers(false, "DELETE")["X-XSRF-TOKEN"], "tok/123");
  });
});

test("HttpClient refuses authenticated requests to untrusted absolute origins", async () => {
  let fetchCalls = 0;
  await withGlobals({
    window: { location: { href: "https://app.example.test/dashboard.html", origin: "https://app.example.test", hostname: "app.example.test", protocol: "https:", port: "" } },
    fetch: async () => { fetchCalls++; return mockRes(); },
  }, async () => {
    const http = new HttpClient({ token: "secret-token", clear() {} });
    await assert.rejects(() => http.get("https://attacker.example.test/api/collect"), /Untrusted API origin/);
    assert.equal(fetchCalls, 0);
  });
});

test("HttpClient handles 204, JSON/text responses, and normalized API errors", async () => {
  const calls = [];
  const fakeFetch = async (url, opts) => {
    calls.push({ url, opts });
    if (url.endsWith("/204")) return mockRes({ status: 204 });
    if (url.endsWith("/text")) return mockRes({ ct: "text/plain", text: "ok-text" });
    if (url.endsWith("/bad")) return mockRes({ ok: false, status: 400, body: { message: "Bad amount" } });
    if (url.endsWith("/boom")) return { ok: false, status: 502, headers: { get: () => "" }, json: async () => { throw new Error("not json"); } };
    return mockRes({ body: { id: 7 } });
  };
  await withGlobals({ fetch: fakeFetch, document: { cookie: "" }, window: { location: { origin: "http://localhost:8080", hostname: "localhost", port: "8080", protocol: "http:" } }, location: { pathname: "/dashboard.html", origin: "http://localhost" } }, async () => {
    const http = new HttpClient({ token: "t", clear() {} });
    assert.equal(await http.get("/api/204"), null);
    assert.equal(await http.get("/api/text"), "ok-text");
    assert.deepEqual(await http.post("/api/items", { a: 1 }), { id: 7 });
    assert.equal(calls[2].opts.body, '{"a":1}');
    await assert.rejects(() => http.get("/api/bad"), (e) => e.status === 400 && e.message === "Bad amount");
    await assert.rejects(() => http.get("/api/boom"), (e) => e.status === 502 && /Request failed \(502\)/.test(e.message));
  });
});

test("HttpClient 401 handler clears session and redirects only outside auth routes/pages", async () => {
  let cleared = 0;
  let replaced = null;
  const win = { __AUTH_REDIRECTING__: false, location: { origin: "http://localhost:8080", hostname: "localhost", port: "8080", protocol: "http:", replace: (u) => { replaced = u; } } };
  await withGlobals({
    window: win,
    location: { pathname: "/dashboard.html", origin: "http://localhost" },
    document: { cookie: "" },
    fetch: async () => mockRes({ ok: false, status: 401, body: { error: "Unauthorized" } })
  }, async () => {
    const http = new HttpClient({ token: "t", clear: () => { cleared++; } });
    await assert.rejects(() => http.get("/api/auth/login"), (e) => e.status === 401);
    assert.equal(cleared, 0);
    assert.equal(replaced, null);

    await assert.rejects(() => http.get("/api/expenses"), (e) => e.status === 401);
    assert.equal(cleared, 1);
    assert.equal(replaced, "/index.html?expired=1");
  });
});

test("HttpClient normalizes network failures and AbortError timeouts", async () => {
  let mode = "net";
  const fakeFetch = async () => {
    if (mode === "abort") throw Object.assign(new Error("aborted"), { name: "AbortError" });
    throw new TypeError("Failed to fetch");
  };
  await withGlobals({ fetch: fakeFetch, document: { cookie: "" }, window: { location: { origin: "http://localhost:8080", hostname: "localhost", port: "8080", protocol: "http:" } }, location: { pathname: "/dashboard.html", origin: "http://localhost" } }, async () => {
    const http = new HttpClient({ token: "", clear() {} });
    await assert.rejects(() => http.get("/api/ping"), (e) => e.status === 0 && e.network === true && /Cannot reach/.test(e.message));
    mode = "abort";
    await assert.rejects(() => http.get("/api/ping"), (e) => e.status === 0 && e.network === true && /timed out/i.test(e.message));
  });
});

test("HttpClient streams directly to a chosen file and falls back when unavailable", async () => {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  const previousFetch = globalThis.fetch;
  const previousSetTimeout = globalThis.setTimeout;
  const previousClearTimeout = globalThis.clearTimeout;
  const writes = [];
  const pickerOptions = [];
  const fakeNode = () => ({
    textContent: "",
    style: {},
    classList: { add() {}, remove() {} },
    setAttribute() {},
    querySelector: () => fakeNode(),
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      location: { href: "http://localhost:8080/dashboard.html", origin: "http://localhost:8080", hostname: "localhost", port: "8080", protocol: "http:" },
      showSaveFilePicker: async (options) => {
        pickerOptions.push(options);
        return { createWritable: async () => ({
          write: async (chunk) => writes.push(Array.from(chunk)),
          close: async () => {},
          abort: async () => {},
        }) };
      },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { cookie: "", head: { appendChild() {} }, body: { appendChild() {} }, createElement: fakeNode },
  });
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: async () => ({
      ok: true,
      status: 200,
      headers: { get: (name) => name.toLowerCase() === "content-length" ? "3" : "" },
      body: { getReader: () => {
        let emitted = false;
        return {
          read: async () => emitted ? { done: true } : (emitted = true, { done: false, value: new Uint8Array([1, 2, 3]) }),
          cancel: async () => {},
        };
      } },
      blob: async () => { throw new Error("stream path must not buffer a Blob"); },
    }),
  });
  Object.defineProperty(globalThis, "setTimeout", { configurable: true, value: () => 1 });
  Object.defineProperty(globalThis, "clearTimeout", { configurable: true, value: () => {} });
  try {
    const http = new HttpClient({ token: "jwt", clear() {} });
    const saved = await http.downloadToFile("/api/export", "../report.csv");
    assert.deepEqual(saved, { saved: true });
    assert.deepEqual(pickerOptions, [{ suggestedName: "report.csv" }]);
    assert.deepEqual(writes, [[1, 2, 3]]);

    delete window.showSaveFilePicker;
    const fallbackBlob = { size: 10 };
    http.download = async () => fallbackBlob;
    assert.deepEqual(await http.downloadToFile("/api/export", "report.csv"), { saved: false, blob: fallbackBlob });
  } finally {
    for (const [key, previous] of Object.entries({
      window: previousWindow,
      document: previousDocument,
      fetch: previousFetch,
      setTimeout: previousSetTimeout,
      clearTimeout: previousClearTimeout,
    })) {
      if (previous) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: previous });
      else delete globalThis[key];
    }
  }
});

test("HttpClient upload resolves JSON and surfaces XHR failure modes", async () => {
  let mode = "ok";
  class FakeXHR {
    constructor() { this.upload = {}; this.headers = {}; }
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(k, v) { this.headers[k] = v; }
    send() {
      if (mode === "ok") { this.status = 200; this.responseText = '{"ok":true}'; this.onload(); }
      else if (mode === "fail") { this.status = 422; this.responseText = '{"message":"Bad file"}'; this.onload(); }
      else if (mode === "timeout") { this.ontimeout(); }
      else { this.onabort(); }
    }
  }
  await withGlobals({
    XMLHttpRequest: FakeXHR,
    document: { cookie: "ET_CSRF=abc", head: { appendChild() {} }, body: { appendChild() {} }, createElement: () => ({ id: "", innerHTML: "", textContent: "", style: {}, classList: { add() {}, remove() {} }, setAttribute() {}, querySelector: () => ({ textContent: "", style: {}, classList: { add() {}, remove() {} } }) }), getElementById: () => null },
    window: { location: { origin: "http://localhost:8080", hostname: "localhost", port: "8080", protocol: "http:" } },
    location: { pathname: "/dashboard.html", origin: "http://localhost" }
  }, async () => {
    const http = new HttpClient({ token: "jwt", clear() {} });
    assert.deepEqual(await http.upload("/api/import", {}), { ok: true });
    mode = "fail";
    await assert.rejects(() => http.upload("/api/import", {}), (e) => e.status === 422 && e.message === "Bad file");
    mode = "timeout";
    await assert.rejects(() => http.upload("/api/import", {}), (e) => e.status === 0 && e.network === true);
    mode = "abort";
    await assert.rejects(() => http.upload("/api/import", {}), (e) => e.status === 0 && e.aborted === true);
  });
});

test("smart-modal-parser isoOffset, setInputVal, and progressive disclosure rules", () => {
  assert.match(isoOffset(0), /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(isoOffset(-1), isoOffset(0));

  const events = [];
  const fakeEl = { value: "", dispatchEvent: (e) => events.push(e.type) };
  setInputVal(fakeEl, "245");
  assert.equal(fakeEl.value, "245");
  assert.deepEqual(events, ["input", "change"]);

  const makeField = (value = "") => {
    const listeners = new Map();
    const box = { style: { display: "" } };
    return {
      value,
      box,
      closest: (s) => (s === ".field" ? box : null),
      addEventListener: (t, fn) => { listeners.set(t, [...(listeners.get(t) || []), fn]); },
      dispatchEvent: (e) => { for (const fn of listeners.get(e.type) || []) fn(e); }
    };
  };
  const els = {
    expRecurring: makeField("false"),
    expFrequency: makeField("MONTHLY"),
    expRecFreqRow: { style: { display: "" } },
    expInterval: makeField(""),
    incKind: makeField("SALARY"),
    incRecurring: makeField("true"),
    incFrequency: makeField(""),
    incIntervalField: { style: { display: "" } },
    incReimbCat: makeField(""),
    incCountsMonth: makeField("")
  };
  withGlobals({ document: { getElementById: (id) => els[id] || null } }, () => {
    mountProgressiveDisclosure();
    assert.equal(els.expRecFreqRow.style.display, "none");
    assert.equal(els.incReimbCat.box.style.display, "none");

    els.expRecurring.value = "true";
    els.expFrequency.value = "CUSTOM";
    els.expFrequency.dispatchEvent(new Event("change"));
    assert.equal(els.expRecFreqRow.style.display, "");
    assert.equal(els.expInterval.box.style.display, "");

    els.incKind.value = "REIMBURSEMENT";
    els.incKind.dispatchEvent(new Event("change"));
    assert.equal(els.incRecurring.value, "false");
    assert.equal(els.incRecurring.box.style.display, "none");
    assert.equal(els.incReimbCat.box.style.display, "");
    assert.equal(els.incCountsMonth.box.style.display, "none");
  });
});

test("xlsx-parser colIndexToLetter converts boundary indices accurately", () => {
  assert.equal(colIndexToLetter(0), "A");
  assert.equal(colIndexToLetter(25), "Z");
  assert.equal(colIndexToLetter(26), "AA");
  assert.equal(colIndexToLetter(51), "AZ");
  assert.equal(colIndexToLetter(52), "BA");
  assert.equal(colIndexToLetter(701), "ZZ");
  assert.equal(colIndexToLetter(702), "AAA");
});
