import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ORIGIN = "https://expense.example.test";

function createWorker(source) {
  const handlers = new Map();
  const deleted = [];
  const storage = new Map();
  const cacheFor = (name) => {
    if (!storage.has(name)) storage.set(name, new Map());
    const entries = storage.get(name);
    return {
      async put(request, response) {
        entries.set(typeof request === "string" ? new URL(request, ORIGIN).href : request.url, response);
      },
      async keys() { return [...entries.keys()].map((url) => ({ url })); },
      async delete(request) { return entries.delete(request.url); },
      async match(request) { return entries.get(typeof request === "string" ? new URL(request, ORIGIN).href : request.url); },
    };
  };
  storage.set("other-app-cache", new Map());
  storage.set("expense-tracker-old-cache", new Map());
  const caches = {
    async keys() { return [...storage.keys()]; },
    async delete(name) { deleted.push(name); return storage.delete(name); },
    async open(name) { return cacheFor(name); },
    async match(request) {
      for (const name of storage.keys()) {
        const found = await cacheFor(name).match(request);
        if (found) return found;
      }
      return undefined;
    },
  };
  const response = {
    ok: true,
    status: 200,
    type: "basic",
    headers: { get: (name) => name.toLowerCase() === "cache-control" ? "public, max-age=60" : "" },
    clone() { return this; },
  };
  const self = {
    location: { origin: ORIGIN },
    clients: { claim: async () => {} },
    addEventListener(name, handler) { handlers.set(name, handler); },
    skipWaiting() {},
    registration: { showNotification: async () => {} },
  };
  vm.runInNewContext(source, {
    self, caches, fetch: async () => response, URL, Request, Response, Promise, console,
  });
  return { handlers, storage, deleted };
}

for (const workerPath of [path.join(ROOT, "frontend/sw.js"), path.join(ROOT, "sw.js")]) {
  test(`service worker ${path.relative(ROOT, workerPath)} keeps cache private, bounded, and app-scoped`, async () => {
    const { handlers, storage, deleted } = createWorker(fs.readFileSync(workerPath, "utf8"));
    let activation;
    handlers.get("activate")({ waitUntil(promise) { activation = promise; } });
    await activation;
    assert.deepEqual(deleted, ["expense-tracker-old-cache"]);
    assert.ok(storage.has("other-app-cache"));

    for (const request of [
      { url: `${ORIGIN}/dashboard.html`, method: "GET", mode: "navigate" },
      { url: `${ORIGIN}/api/expenses?user=1`, method: "GET", mode: "cors" },
      { url: `${ORIGIN}/profile/data.js?user=1`, method: "GET", mode: "same-origin" },
    ]) {
      let intercepted = false;
      handlers.get("fetch")({
        request,
        respondWith() { intercepted = true; },
        waitUntil() {},
      });
      assert.equal(intercepted, false);
    }

    const cacheName = workerPath === path.join(ROOT, "sw.js")
      ? "expense-tracker-cache-v6"
      : "expense-tracker-flagship-v114";
    for (let index = 0; index < 125; index++) {
      let responsePromise;
      const waits = [];
      handlers.get("fetch")({
        request: { url: `${ORIGIN}/assets/item-${index}.css`, method: "GET", mode: "same-origin" },
        respondWith(promise) { responsePromise = promise; },
        waitUntil(promise) { waits.push(promise); },
      });
      await responsePromise;
      await Promise.all(waits);
    }
    assert.ok(storage.get(cacheName).size <= 120);
  });
}
