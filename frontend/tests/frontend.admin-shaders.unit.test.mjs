/**
 * @module tests/frontend.admin-shaders.unit
 * @description Unit tests for spatial/shaders.js, pages/admin/admin-logs.js,
 * pages/admin/admin-ml-telemetry.js, and pages/admin/admin-resilience-panel.js.
 * Run with: node --test frontend/tests/frontend.admin-shaders.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const THREE_STUB_SRC = `
  export const DoubleSide = 2;
  export class Color { constructor(hex) { this.hex = hex; } }
  export class ShaderMaterial { constructor(opts) { Object.assign(this, opts); } }
`;
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  let src = norm.endsWith("three.module.min.js") ? THREE_STUB_SRC : fs.readFileSync(norm, "utf8");
  if (!norm.endsWith("three.module.min.js")) {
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

const { createLiquidMineralMaterial, createScanRingMaterial } = await loadBrowserEsm("spatial/shaders.js");
const {
  unwrapList, classifyLogLevel, renderLogEntry, renderStructuredLogLine, formatUptime, formatPredictionOutput,
} = await loadBrowserEsm("pages/admin/admin-logs.js");
const {
  stripAnsi, formatMlLogLine, parseLatestTqdm, renderMlTqdmProgress,
} = await loadBrowserEsm("pages/admin/admin-ml-telemetry.js");
const { createAdminResiliencePanel } = await loadBrowserEsm("pages/admin/admin-resilience-panel.js");

test("spatial/shaders: builds liquid mineral and scan ring shader materials with defaults and overrides", () => {
  const mineral = createLiquidMineralMaterial();
  assert.equal(mineral.transparent, true);
  assert.equal(mineral.uniforms.uPrimary.value.hex, "#5eead4");
  assert.equal(mineral.uniforms.uPulse.value, 1.0);
  assert.match(mineral.vertexShader, /wave\(/);
  assert.match(mineral.fragmentShader, /fresnel/);

  const customMineral = createLiquidMineralMaterial({ primary: "#112233", secondary: "#445566", accent: "#778899" });
  assert.equal(customMineral.uniforms.uPrimary.value.hex, "#112233");
  assert.equal(customMineral.uniforms.uSecondary.value.hex, "#445566");
  assert.equal(customMineral.uniforms.uAccent.value.hex, "#778899");

  const ring = createScanRingMaterial({ color: "#fb7185" });
  assert.equal(ring.transparent, true);
  assert.equal(ring.side, 2);
  assert.equal(ring.depthWrite, false);
  assert.equal(ring.uniforms.uColor.value.hex, "#fb7185");
  assert.match(ring.fragmentShader, /smoothstep/);
});

test("admin-logs: unwraps lists, classifies levels, renders structured entries, formats uptime and predictions", () => {
  assert.deepEqual(unwrapList([1, 2]), [1, 2]);
  assert.deepEqual(unwrapList({ content: [3] }), [3]);
  assert.deepEqual(unwrapList({ users: [4] }), [4]);
  assert.deepEqual(unwrapList(null), []);

  assert.deepEqual(classifyLogLevel("error"), { cls: "lvl-error", label: "ERROR" });
  assert.deepEqual(classifyLogLevel("WARNING", "failed"), { cls: "lvl-warn", label: "WARN" });
  assert.deepEqual(classifyLogLevel("info", "exception"), { cls: "lvl-info", label: "INFO" });
  assert.deepEqual(classifyLogLevel("debug"), { cls: "lvl-debug", label: "DEBUG" });
  assert.deepEqual(classifyLogLevel("SUCCESS"), { cls: "lvl-ok", label: "SUCCESS" });
  assert.deepEqual(classifyLogLevel("", 'GET /api HTTP/1.1" 502'), { cls: "lvl-error", label: "ERROR" });
  assert.deepEqual(classifyLogLevel("", "request timeout"), { cls: "lvl-warn", label: "WARN" });
  assert.deepEqual(classifyLogLevel("", "model promoted"), { cls: "lvl-ok", label: "OK" });
  assert.deepEqual(classifyLogLevel("", "debug trace"), { cls: "lvl-debug", label: "DEBUG" });
  assert.deepEqual(classifyLogLevel("", "plain message"), { cls: "lvl-info", label: "INFO" });

  const entryHtml = renderLogEntry({ level: "ERROR", ts: "2026-12-29 10:00:00", logger: "Auth", msg: "<boom>" });
  assert.match(entryHtml, /log-logger/);
  assert.match(entryHtml, /&lt;boom&gt;/);

  const objLine = renderStructuredLogLine({ level: "WARN", timestamp: "2026-12-29T10:00:00.123Z", logger: "a.b.DbPool", message: "slow" });
  assert.match(objLine, /DbPool/);
  assert.match(objLine, /2026-12-29 10:00:00/);
  const txtLine = renderStructuredLogLine("2026-12-29 10:00:00 ERROR failed to connect");
  assert.match(txtLine, /lvl-error/);
  assert.match(renderStructuredLogLine("raw stdout"), /raw stdout/);

  assert.equal(formatUptime({ uptime: "2h 15m" }), "Uptime: 2h 15m");
  assert.equal(formatUptime({ uptimeSeconds: 90061 }), "Uptime: 1d 1h 1m");
  assert.equal(formatUptime({ uptimeSeconds: 3660 }), "Uptime: 1h 1m");
  assert.equal(formatUptime({}), null);

  assert.equal(
    formatPredictionOutput({
      predictedCategory: "Food",
      confidence: 0.875,
      topPredictions: [
        { category: "Food", confidence: 0.875 },
        { category: "Travel", confidence: 0.1 },
        { label: "Bills", score: 5 },
      ],
    }),
    "Predicted: Food (87.5%) · Alternatives: Travel (10%), Bills (5%)"
  );
  assert.equal(formatPredictionOutput(null), "Predicted: Unknown (--)");
  assert.equal(
    formatPredictionOutput({ category: "Food", confidence: 0.88, topK: [{ category: "Food", score: 0.88 }, { category: "Dining", score: 0.09 }] }),
    "Predicted: Food (88.0%) · Alternatives: Dining (9%)"
  );
});

test("admin-ml-telemetry: strips ANSI, formats ML log lines, parses TQDM, and renders progress card", () => {
  assert.equal(stripAnsi("\u001B[32mOK\u001B[0m\u0007"), "OK");
  assert.match(formatMlLogLine("\u001B[31m2026-12-29T08:00:00.5Z [ERROR]: boom\u001B[0m"), /lvl-error/);
  assert.match(formatMlLogLine("2026-12-29 08:00:00 INFO: started"), /lvl-info/);
  assert.match(formatMlLogLine("unformatted output"), /unformatted output/);

  assert.equal(parseLatestTqdm(["no progress here"]), null);
  const pct = parseLatestTqdm([
    "[ml] Epochs: 42%|████      | 42/100 [00:10<00:14, 4.1it/s]",
  ]);
  assert.deepEqual(pct, {
    stage: "Epochs",
    percent: 42,
    detail: "42/100 [00:10<00:14, 4.1it/s]",
    indeterminate: false,
  });
  const indet = parseLatestTqdm(["Tokenizing: 1200 it [00:04, 300it/s]"]);
  assert.equal(indet.indeterminate, true);
  assert.equal(indet.stage, "Tokenizing");

  assert.equal(renderMlTqdmProgress({ inProgress: false }, ["plain line"]), "");
  const liveHtml = renderMlTqdmProgress({ inProgress: true, activeRunId: "run-9" }, []);
  assert.match(liveHtml, /RUNNING LIVE/);
  assert.match(liveHtml, /Initializing retraining pipeline/);
  assert.match(liveHtml, /run-9/);
  const mono = parseLatestTqdm([
    "Training candidate: 45%|#########| Training on 300,000 rows",
    "TF-IDF + Logistic Regression — validation: 18%|##| 2/11 [00:12<00:55]",
  ]);
  assert.equal(mono.percent, 50);
  const pctHtml = renderMlTqdmProgress({ inProgress: false }, ["Training: 85%|########| 17/20"]);
  assert.match(pctHtml, /LAST STAGE/);
  assert.match(pctHtml, /width:85%/);
  const elapsedHtml = renderMlTqdmProgress({ inProgress: true, activeRunId: "run-10", activeRunStartedAt: new Date(Date.now() - 5000).toISOString() }, []);
  assert.match(elapsedHtml, /Elapsed \d+s/);
});

test("admin-resilience-panel: loads telemetry/logs, preserves active filter, and handles HF sync buttons", async () => {
  let clickedFilter = false;
  let clickHandler = null;
  const el = {
    innerHTML: "",
    querySelector(sel) {
      if (sel.includes(".slicer-pill.active")) return { dataset: { lvl: "lvl-error" } };
      if (sel.includes('data-lvl="lvl-error"')) return { click() { clickedFilter = true; } };
      return null;
    },
    addEventListener(evt, fn) { if (evt === "click") clickHandler = fn; },
  };
  const origDoc = globalThis.document;
  globalThis.document = { getElementById(id) { return id === "resilienceBody" ? el : null; } };
  const toasts = [];
  const toast = { show(m) { toasts.push(["ok", m]); }, error(m) { toasts.push(["err", m]); } };
  let failPull = false;
  const admin = {
    resilienceStatus: async () => ({ status: "Healthy", activeDatabase: "Postgres" }),
    telemetry: async () => ({
      liveThreadCount: 24, jvmVersion: "Java 27", virtualThreadsEnabled: true,
      heapUsedMb: 120, heapMaxMb: 512, processCpuPercent: 12.34,
      hikariActiveConnections: 2, hikariTotalConnections: 10, cacheSize: 5,
    }),
    systemLogs: async () => ({ content: [{ level: "ERROR", timestamp: "2026-12-29T10:00:00Z", logger: "a.b.Svc", message: "oops" }] }),
    syncHfStatus: async () => ({ status: "Synced" }),
    syncPushHf: async () => ({}),
    syncPullHf: async () => { if (failPull) throw new Error("pull failed"); return {}; },
  };
  const panel = createAdminResiliencePanel({ admin, toast });
  await panel.loadResilience();
  assert.match(el.innerHTML, /24 live/);
  assert.match(el.innerHTML, /12\.3%/);
  assert.match(el.innerHTML, /Spring Boot System Logs \(1\)/);
  assert.equal(clickedFilter, true);

  panel.bindEvents();
  clickHandler({ target: { closest: (s) => (s === "#syncPushHfBtn" ? { textContent: "Push" } : null) } });
  await new Promise((r) => setTimeout(r, 10));
  clickHandler({ target: { closest: (s) => (s === "#syncPullHfBtn" ? { textContent: "Pull" } : null) } });
  await new Promise((r) => setTimeout(r, 10));
  failPull = true;
  clickHandler({ target: { closest: (s) => (s === "#syncPullHfBtn" ? { textContent: "Pull" } : null) } });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(toasts, [
    ["ok", "Pushing database to HF…"],
    ["ok", "Pushed database to HF"],
    ["ok", "Pulling database from HF…"],
    ["ok", "Pulled database from HF"],
    ["ok", "Pulling database from HF…"],
    ["err", "pull failed"],
  ]);

  globalThis.document = { getElementById: () => null };
  await panel.loadResilience();
  panel.bindEvents();
  globalThis.document = origDoc;
});
