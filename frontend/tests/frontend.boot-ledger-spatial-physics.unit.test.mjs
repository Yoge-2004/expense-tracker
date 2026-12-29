/**
 * @module tests/frontend.boot-ledger-spatial-physics.unit
 * @description Unit tests for core/theme-boot.js, ledger row template builders,
 * 3D cashflow aggregation/pillar builders, and 404 shallow-water physics simulation.
 * Run with: node --test frontend/tests/frontend.boot-ledger-spatial-physics.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const THREE_STUB_SRC = `
  export class MeshStandardMaterial { constructor(opts) { this.opts = opts; } }
  export class BoxGeometry { constructor(w, h, d) { this.w = w; this.h = h; this.d = d; } }
  export class Mesh {
    constructor(geom, mat) {
      this.geometry = geom;
      this.material = mat;
      this.userData = {};
      this.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    }
  }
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
const themeBootSrc = fs.readFileSync(path.resolve(FE_JS, "core/theme-boot.js"), "utf8");
const { renderExpenseRowsHtml, renderIncomeRowsHtml } = await loadBrowserEsm("components/ledger/ledger-row-templates.js");
const { buildCashflowCardMarkup, aggregateLastSixMonths, buildCashflowPillars } = await loadBrowserEsm("spatial/viz/cashflow-bars-data.js");
const {
  COLS, createTankState, waterHeightAt, splashAt, resetTankEntities, stirTank, stepTankSimulation,
} = await loadBrowserEsm("pages/not-found/not-found-physics.js");

function runThemeBoot({ stored = null, prefersLight = false, hasMetas = true, storageThrows = false } = {}) {
  const attrs = new Map();
  const schemeMeta = hasMetas ? { content: "", setAttribute(k, v) { this[k] = v; } } : null;
  const themeMeta = hasMetas ? { content: "", setAttribute(k, v) { this[k] = v; } } : null;
  const ctx = {
    localStorage: {
      getItem() { if (storageThrows) throw new Error("blocked"); return stored; },
    },
    window: { matchMedia() { return { matches: prefersLight }; } },
    document: {
      documentElement: {
        style: { colorScheme: "" },
        setAttribute(k, v) { attrs.set(k, v); },
        getAttribute(k) { return attrs.get(k) || null; },
      },
      querySelector(sel) {
        if (sel.includes("color-scheme")) return schemeMeta;
        if (sel.includes("theme-color")) return themeMeta;
        return null;
      },
    },
  };
  vm.runInNewContext(themeBootSrc, ctx);
  return { attrs, style: ctx.document.documentElement.style, schemeMeta, themeMeta };
}

test("theme-boot: applies saved mode/palette, handles OS fallback, invalid JSON, and missing metas", () => {
  const saved = runThemeBoot({ stored: JSON.stringify({ mode: "light", presetId: "kyoto" }) });
  assert.equal(saved.attrs.get("data-theme"), "light");
  assert.equal(saved.attrs.get("data-palette"), "kyoto");
  assert.equal(saved.style.colorScheme, "light");
  assert.equal(saved.schemeMeta.content, "light");
  assert.equal(saved.themeMeta.content, "#f3f1ea");

  const fallbackLight = runThemeBoot({ stored: "{bad", prefersLight: true });
  assert.equal(fallbackLight.attrs.get("data-theme"), "light");
  assert.equal(fallbackLight.attrs.get("data-palette"), undefined);
  assert.equal(fallbackLight.schemeMeta.content, "light dark");
  assert.equal(fallbackLight.themeMeta.content, "#f3efe6");

  const fallbackDark = runThemeBoot({ storageThrows: true, prefersLight: false, hasMetas: false });
  assert.equal(fallbackDark.attrs.get("data-theme"), "dark");
  assert.equal(fallbackDark.schemeMeta, null);
  assert.equal(fallbackDark.themeMeta, null);

  const badPreset = runThemeBoot({ stored: JSON.stringify({ mode: "dark", presetId: "unknown" }) });
  assert.equal(badPreset.attrs.get("data-theme"), "dark");
  assert.equal(badPreset.attrs.get("data-palette"), undefined);
  assert.equal(badPreset.themeMeta.content, "#0f1619");
});

test("ledger-row-templates: renders escaped expense/income rows, custody/reimbursement badges, and pagination", () => {
  const expHtml = renderExpenseRowsHtml(
    [
      { id: 1, description: "<Coffee>", categoryName: "Food", expenseDate: "2026-12-10", paymentMethod: "UPI", isRecurring: true, amount: 250 },
      { id: 2, description: "", amount: 100 },
    ],
    12, "INR", 5
  );
  assert.match(expHtml, /&lt;Coffee&gt;/);
  assert.match(expHtml, /UPI/);
  assert.match(expHtml, /RECURRING/);
  assert.match(expHtml, /Show 5 more \(12 remaining\)/);
  assert.match(expHtml, /data-load-more-exp="1"/);

  const expNoMore = renderExpenseRowsHtml([{ id: 3, amount: 10 }], 0, "USD", 5);
  assert.doesNotMatch(expNoMore, /data-load-more-exp/);

  const incHtml = renderIncomeRowsHtml(
    [
      { id: 10, source: "Salary", kind: "SALARY", incomeDate: "2026-12-01", countsTowardMonth: "2026-12", recurring: true, frequency: "MONTHLY", amount: 50000 },
      { id: 11, source: "Mom Hold", kind: "CUSTODY", incomeDate: "2026-12-02", amount: 4000 },
      { id: 12, source: "Trip Split", kind: "REIMBURSEMENT", incomeDate: "2026-12-03", recurring: true, amount: 1200 },
    ],
    2, "INR", 10
  );
  assert.match(incHtml, /MONTHLY/);
  assert.match(incHtml, /Counts 2026-12/);
  assert.match(incHtml, /tx-row-custody/);
  assert.match(incHtml, /SAFEKEEPING · EXCLUDED/);
  assert.match(incHtml, /REIMBURSEMENT/);
  assert.match(incHtml, /Show 2 more \(2 remaining\)/);
  assert.match(incHtml, /data-load-more-inc="1"/);
});

test("cashflow-bars-data: builds card markup, aggregates 6 months netting reimbursements, and creates pillars", () => {
  const markup = buildCashflowCardMarkup();
  assert.match(markup, /id="cashflow3dCanvas"/);
  assert.match(markup, /id="cf3dHud"/);
  assert.match(markup, /id="cf3dResetBtn"/);

  const now = new Date();
  const curYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const months = aggregateLastSixMonths({
    incomes: [
      { kind: "SALARY", incomeDate: `${curYm}-05`, amount: 1000 },
      { kind: "REIMBURSEMENT", incomeDate: `${curYm}-06`, amount: 150 },
      { kind: "CUSTODY", incomeDate: `${curYm}-07`, amount: 900 },
      { kind: "SALARY", incomeDate: "2000-01-01", amount: 5000 },
    ],
    expenses: [
      { expenseDate: `${curYm}-08`, amount: 400 },
      { expenseDate: "2000-01-02", amount: 200 },
    ],
  });
  assert.equal(months.length, 6);
  const current = months[months.length - 1];
  assert.equal(current.inc, 1000);
  assert.equal(current.exp, 250);
  assert.equal(aggregateLastSixMonths().length, 6);

  const children = [];
  const pillars = buildCashflowPillars(months, { add(m) { children.push(m); } });
  assert.equal(pillars.length, 12);
  assert.equal(children.length, 12);
  assert.equal(pillars[pillars.length - 2].userData.kind, "inflow");
  assert.equal(pillars[pillars.length - 1].userData.kind, "outflow");
});

test("not-found-physics: initializes tank, splashes, stirs, handles buoyancy, collisions, and particle cleanup", () => {
  const audioCalls = [];
  const audio = { playSplash(v) { audioCalls.push(v); } };
  const state = createTankState(800, 600);
  assert.equal(state.COLS, COLS);
  assert.equal(state.WATER_LINE, 300);
  resetTankEntities(state);
  assert.equal(state.cols.length, COLS + 1);
  assert.equal(state.digits.length, 3);
  assert.equal(state.fish.length, 16);
  assert.equal(state.kelp.length, 7);
  assert.equal(state.bubbles.length, 28);
  assert.equal(waterHeightAt(state, 400), 300);

  const preDrop = state.droplets.length;
  splashAt(state, audio, 400, 20, 3);
  assert.ok(state.droplets.length > preDrop);
  assert.equal(audioCalls.length, 1);
  stirTank(state, audio, 0);
  assert.equal(audioCalls.length, 2);

  state.digits[0].x = 5;
  state.digits[0].y = 10;
  state.digits[0].wasInWater = false;
  state.digits[0].vy = 10;
  state.digits[1].x = 12;
  state.digits[1].y = 12;
  state.digits[2].grabbed = true;
  state.fish[0].x = -35;
  state.fish[0].y = 10;
  state.fish[1].x = 840;
  state.fish[1].y = 900;
  state.bubbles[0].y = 10;
  state.droplets.push({ x: 100, y: 100, vx: 0, vy: 0, r: 2, alpha: 0.01 });

  const homeFloat = { style: {} };
  stepTankSimulation(state, { x: state.fish[0].x + 10, y: state.fish[0].y + 10 }, homeFloat, audio);
  assert.ok(state.time > 0);
  assert.match(homeFloat.style.left, /px$/);
  assert.match(homeFloat.style.top, /px$/);
  assert.match(homeFloat.style.transform, /^rotate\(/);
  assert.ok(state.digits[0].x >= state.digits[0].r);
});
