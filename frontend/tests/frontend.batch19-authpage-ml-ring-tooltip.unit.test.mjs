/**
 * @module tests/frontend.batch19-authpage-ml-ring-tooltip.unit
 * @description Unit tests for MlSuite, AllocationRing3D, initTooltips,
 * and auth-page boot/event orchestration.
 * Run with: node --test frontend/tests/frontend.batch19-authpage-ml-ring-tooltip.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "three.module.min.js": `
    class Vec3 { set(x, y, z) { this.x = x; this.y = y; this.z = z; } }
    class Obj { constructor() { this.position = { x: 0, y: 0, z: 0, set(a,b,c){this.x=a;this.y=b;this.z=c;} }; this.rotation = { x: 0, y: 0, z: 0 }; this.children = []; } add(...xs) { this.children.push(...xs); } lookAt() {} }
    export class WebGLRenderer { constructor() { this.disposed = false; } setPixelRatio() {} setSize() {} render() {} dispose() { this.disposed = true; } forceContextLoss() { this.lost = true; } }
    export class Scene extends Obj {}
    export class PerspectiveCamera extends Obj { updateProjectionMatrix() {} }
    export class AmbientLight extends Obj {}
    export class DirectionalLight extends Obj {}
    export class Group extends Obj {}
    export class TorusGeometry { dispose() {} }
    export class MeshStandardMaterial { dispose() {} }
    export class Mesh extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
    export class Clock { getElapsedTime() { return 1.0; } }
  `,
  "currencies.js": `export function populateCurrencySelect() {}`,
  "ambient-backdrop.js": `export function initAmbientBackdrop() {}`,
  "custom-select.js": `export function initCustomSelects() {}`,
  "session-store.js": `export class SessionStore { constructor() { this.isAuthed = false; } }`,
  "http-client.js": `export class HttpClient { constructor() {} async post() {} }`,
  "api-config.js": `export function setApiBase() {}`,
  "auth-service.js": `export class AuthService { async login() { globalThis.__AP_LOGIN = true; } async register() {} async forgotPassword() {} async resetPassword() {} async passkeyLogin() {} async checkUsername() { return { available: true }; } }`,
  "theme-engine.js": `export class ThemeEngine { toggleMode() {} }`,
  "toast.js": `export class ToastService { show(m) { (globalThis.__AP_TOASTS ||= []).push(m); } error(m) { (globalThis.__AP_TOASTS ||= []).push("ERR:" + m); } }`,
  "cursor.js": `export function initLuxuryCursor() {}`,
  "auth-scene.js": `export function mountAuthSpatialScene() {}`,
  "tilt-3d.js": `export function initSpatialMotion() {}`,
  "auth-google.js": `export function initGoogleAuth() { globalThis.__AP_GOOGLE = true; }`,
  "auth-validation.js": `export function initStrictAuthValidation() { globalThis.__AP_VALID = true; }`,
  "auth-ui-polish.js": `export function ensureSpinnerKeyframes() {} export function initAuthEmailConfig() {} export function initAuthPolish() {} export function initUsernameAssist() {} export function setBtnBusy() {}`,
};
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath); if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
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

const { MlSuite } = await loadBrowserEsm("components/analytics/ml-suite.js");
const { AllocationRing3D } = await loadBrowserEsm("spatial/ring-3d.js");
const { initTooltips } = await loadBrowserEsm("ui/chrome/tooltip.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tagName: tag.toUpperCase(), id: "", className: "", value: "", type: "", textContent: "", innerHTML: "",
    dataset: {}, style: {}, children: [], options: [], selectedIndex: 0, checked: false,
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    hasAttribute(k) { return attrs.has(k); }, removeAttribute(k) { attrs.delete(k); },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }, after() {},
    focus() { this.focused = true; }, matches() { return false; },
    getBoundingClientRect() { return { left: 40, top: 60, bottom: 90, width: 100, height: 30 }; },
    closest(s) { return this._closest?.(s) || null; }, querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev = {}) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); }, remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("MlSuite: checks health and runs classify, merchant, duplicates, anomalies, and forecast modes", async () => {
  const origDoc = globalThis.document, origLS = globalThis.localStorage;
  const badge = makeEl("span"), out = makeEl("div"), inp = Object.assign(makeEl("input"), { value: "Swiggy lunch" });
  const tabs = makeEl("div"), fbSel = Object.assign(makeEl("select"), { value: "FOOD" });
  globalThis.localStorage = { getItem: () => "INR" };
  globalThis.document = {
    getElementById: (id) => ({ mlHealthBadge: badge, mlOutput: out, mlQueryInput: inp, mlTabs: tabs, mlCorrectCat: fbSel }[id] || null),
    querySelectorAll: () => [],
  };
  const toasts = [], calls = [];
  const exps = [{ id: 1, description: "Swiggy lunch", amount: 350, category: "FOOD", expenseDate: "2026-12-01" }];
  const suite = new MlSuite({
    mlHealth: async () => ({ status: "ok" }),
    mlClassify: async () => ({ predictedCategory: "FOOD", confidence: 0.91 }),
    mlMatchMerchant: async () => ({ canonical_merchant: "Swiggy", confidence: 0.95 }),
    mlCheckDuplicates: async () => ({ matches: [{ similarity: 0.88 }] }),
    mlScoreAnomalies: async () => ({ results: [{ is_anomaly: true }] }),
    mlForecastSpending: async () => ({ forecast: [{ predicted_amount: 100 }, { predicted_amount: 200 }], trend: "rising" }),
    mlSubmitFeedback: async (...a) => calls.push(a),
  }, { show: (m) => toasts.push(m), error: (m) => toasts.push("ERR:" + m) }, () => exps);
  assert.equal(await suite.checkHealth(), true); assert.equal(badge.textContent, "ML Engine Online");
  await suite.run(exps); assert.match(out.innerHTML, /FOOD/); assert.match(out.innerHTML, /91\.0%/);
  out.emit("click", { target: { closest: (s) => (s === "#mlSendFeedbackBtn" ? {} : null) } });
  await Promise.resolve(); assert.equal(calls.length, 1);
  suite._mode = "merchant"; await suite.run(exps); assert.match(out.innerHTML, /Swiggy/);
  suite._mode = "duplicates"; await suite.run(exps); assert.match(out.innerHTML, /1 potential duplicate/);
  suite._mode = "anomalies"; await suite.run(exps); assert.match(out.innerHTML, /1 unusual spend spike/);
  suite._mode = "forecast"; await suite.run(exps); assert.match(out.innerHTML, /2-Day Forecast/); assert.match(out.innerHTML, /rising/);
  globalThis.document = origDoc; globalThis.localStorage = origLS;
});

test("AllocationRing3D: computes largest-remainder 100% segments, updates HUD/legend, and disposes", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRAF = globalThis.requestAnimationFrame, origCAF = globalThis.cancelAnimationFrame, origGCS = globalThis.getComputedStyle;
  const canvas = Object.assign(makeEl("canvas"), { clientWidth: 400, clientHeight: 200 });
  const legend = makeEl("div"), hudV = makeEl("div"), hudS = makeEl("div");
  const emitted = [];
  globalThis.requestAnimationFrame = () => 1; globalThis.cancelAnimationFrame = () => {};
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "#4b9aab" });
  globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
  globalThis.document = {
    hidden: false, documentElement: makeEl("html"), addEventListener() {},
    getElementById: (id) => ({ ringCanvas: canvas, ringLegend: legend, ringHudVal: hudV, ringHudSub: hudS }[id] || null),
  };
  const hadToSorted = Boolean(Array.prototype.toSorted);
  if (!hadToSorted) Array.prototype.toSorted = function (fn) { return [...this].sort(fn); };
  const ring = new AllocationRing3D({ emit: (e, p) => emitted.push([e, p]), on() {} });
  ring.render([
    { categoryName: "Food", amount: 1 }, { categoryName: "Rent", amount: 1 }, { categoryName: "Travel", amount: 1 },
  ], "USD");
  const pctSum = ring._segs.reduce((s, x) => s + x.pct, 0);
  assert.equal(pctSum, 100); assert.equal(ring._segs.length, 3);
  assert.match(hudV.textContent, /3/); assert.match(legend.innerHTML, /FOOD/);
  legend.emit("click", { target: { closest: (s) => (s === "[data-ring-cat]" ? { dataset: { ringCat: "FOOD" } } : null) } });
  assert.deepEqual(emitted, [["ring:filter", "FOOD"]]);
  const renderer = ring._renderer;
  ring.dispose(); assert.equal(ring._disposed, true); assert.equal(renderer.lost, true);
  if (!hadToSorted) delete Array.prototype.toSorted;
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRAF; globalThis.cancelAnimationFrame = origCAF; globalThis.getComputedStyle = origGCS;
});

test("initTooltips: upgrades title to glass tooltip, clamps position, and handles invalid/input events", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRAF = globalThis.requestAnimationFrame, origST = globalThis.setTimeout, origCT = globalThis.clearTimeout;
  const head = makeEl("head"), body = makeEl("body"), docListeners = new Map();
  let tip = null;
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.setTimeout = () => 1; globalThis.clearTimeout = () => {};
  globalThis.window = { innerWidth: 800, innerHeight: 600, addEventListener() {} };
  globalThis.document = {
    head, body,
    getElementById: (id) => (id === "etGlassTooltip" ? tip : null),
    createElement: (t) => { const el = makeEl(t); if (t === "div") tip = el; return el; },
    addEventListener: (e, fn) => (docListeners.get(e) || (docListeners.set(e, []), docListeners.get(e))).push(fn),
  };
  initTooltips();
  assert.equal(head.children.length, 1); assert.equal(tip.id, "etGlassTooltip");
  const target = makeEl("button"); target.setAttribute("title", "Save item");
  target._closest = () => target;
  (docListeners.get("pointerover") || []).forEach((fn) => fn({ pointerType: "mouse", target }));
  assert.equal(target.hasAttribute("title"), false); assert.equal(tip.textContent, "Save item");
  assert.equal(tip.classList.contains("show"), true);
  const inp = makeEl("input"); inp.validity = { valueMissing: true };
  (docListeners.get("invalid") || []).forEach((fn) => fn({ target: inp, preventDefault() {} }));
  assert.equal(inp.classList.contains("et-field-invalid"), true);
  assert.equal(tip.textContent, "This field is required"); assert.equal(tip.classList.contains("is-error"), true);
  (docListeners.get("input") || []).forEach((fn) => fn({ target: inp }));
  assert.equal(inp.classList.contains("et-field-invalid"), false);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRAF; globalThis.setTimeout = origST; globalThis.clearTimeout = origCT;
});

test("auth-page: boots cleanly, mounts expired banner, wires login submit, and initializes Google/validation", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origLoc = globalThis.location, origLS = globalThis.localStorage;
  const sub = makeEl("p"), loginForm = makeEl("form"), email = Object.assign(makeEl("input"), { value: "a@b.com" }), pw = Object.assign(makeEl("input"), { value: "secret123" });
  const submitBtn = makeEl("button"); loginForm._q = () => submitBtn;
  globalThis.__AP_LOGIN = false; globalThis.__AP_GOOGLE = false; globalThis.__AP_VALID = false; globalThis.__AP_TOASTS = [];
  globalThis.localStorage = { getItem: () => null };
  globalThis.location = { search: "?expired=1" };
  globalThis.window = { location: { href: "" }, addEventListener() {} };
  globalThis.document = {
    head: makeEl("head"), body: makeEl("body"), addEventListener() {},
    getElementById: (id) => ({ loginForm, loginEmail: email, loginPassword: pw }[id] || null),
    querySelector: (s) => (s === ".auth-card .auth-sub" ? sub : null),
    querySelectorAll: () => [],
    createElement: (t) => makeEl(t),
  };
  await loadBrowserEsm("pages/auth-page.js");
  assert.equal(globalThis.__AP_GOOGLE, true); assert.equal(globalThis.__AP_VALID, true);
  assert.ok(globalThis.__AP_TOASTS.some((t) => /Session expired/.test(t)));
  loginForm.emit("submit", { preventDefault() {}, target: loginForm });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(globalThis.__AP_LOGIN, true);
  assert.equal(globalThis.window.location.href, "dashboard.html");
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.location = origLoc; globalThis.localStorage = origLS;
});
