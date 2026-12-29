/**
 * @module tests/frontend.batch9-inputs-admin-pulse.unit
 * @description Unit tests for custom-number steppers, admin-tabs/RBAC matrix,
 * SmartPulseBar, and not-found-audio.
 * Run with: node --test frontend/tests/frontend.batch9-inputs-admin-pulse.unit.test.mjs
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

const { initCustomNumberSteppers } = await loadBrowserEsm("ui/inputs/custom-number.js");
const { createAdminTabRegistry, applyRbacMatrix } = await loadBrowserEsm("pages/admin/admin-tabs.js");
const { SmartPulseBar } = await loadBrowserEsm("components/ledger/smart-pulse.js");
const { createNotFoundAudio } = await loadBrowserEsm("pages/not-found/not-found-audio.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", className: "", value: "", textContent: "", innerHTML: "", hidden: false, disabled: false,
    step: "", min: "", max: "", style: {}, dataset: {}, children: [],
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c) { this.children.unshift(c); },
    replaceChildren() { this.children = []; },
    addEventListener(e, fn) { listeners.set(e, fn); },
    emit(e, ev) { return listeners.get(e)?.(ev); },
    dispatchEvent(ev) { (this._events ||= []).push(ev.type); },
    focus() { this._focused = true; },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
  };
}

test("custom-number: wraps numeric inputs once and handles click, shift-click, clamping, and pointer hold", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origTO = globalThis.setTimeout, origSI = globalThis.setInterval, origCT = globalThis.clearTimeout, origCI = globalThis.clearInterval;
  const head = makeEl("head");
  const parent = makeEl("div");
  const inp = makeEl("input"); inp.value = "10"; inp.min = "0"; inp.max = "100"; inp.parentNode = parent;
  const skip = makeEl("input"); skip.id = "minAmtFilter";
  let styleEl = null, stepsEl = null;
  const winListeners = new Map();
  globalThis.setTimeout = (fn) => { fn(); return 1; };
  globalThis.setInterval = () => 2;
  globalThis.clearTimeout = () => {};
  globalThis.clearInterval = () => {};
  globalThis.window = { addEventListener: (e, fn) => winListeners.set(e, fn) };
  globalThis.document = {
    head,
    getElementById: (id) => (id === "customNumberStyles" ? styleEl : null),
    createElement(tag) {
      const el = makeEl(tag);
      if (tag === "style") styleEl = el;
      if (tag === "div" && !stepsEl) { /* wrapper */ }
      if (tag === "div") stepsEl = el;
      return el;
    },
    querySelectorAll: () => [inp, skip],
  };

  initCustomNumberSteppers();
  assert.equal(inp.dataset.cnumInit, "1");
  assert.equal(skip.dataset.cnumInit, undefined);
  stepsEl.emit("pointerdown", { target: { closest: () => ({ dataset: { step: "1" } }) }, shiftKey: false, preventDefault() {} });
  assert.equal(inp.value, "20");
  stepsEl.emit("pointerdown", { target: { closest: () => ({ dataset: { step: "1" } }) }, shiftKey: true, preventDefault() {} });
  assert.equal(inp.value, "100");
  stepsEl.emit("pointerdown", { target: { closest: () => ({ dataset: { step: "-1" } }) }, shiftKey: true, preventDefault() {} });
  assert.equal(inp.value, "0");
  winListeners.get("pointerup")?.();
  initCustomNumberSteppers();
  assert.equal(head.children.length, 1);

  globalThis.document = origDoc; globalThis.window = origWin;
  globalThis.setTimeout = origTO; globalThis.setInterval = origSI; globalThis.clearTimeout = origCT; globalThis.clearInterval = origCI;
});

test("admin-tabs: switches tabs, supports keyboard navigation, and applies RBAC matrix", () => {
  const origDoc = globalThis.document, origRaf = globalThis.requestAnimationFrame;
  const host = makeEl("div");
  const t1 = makeEl("button"); t1.dataset.admTab = "users";
  const t2 = makeEl("button"); t2.dataset.admTab = "audit";
  const p1 = makeEl("div"); p1.dataset.admPanel = "users";
  const p2 = makeEl("div"); p2.dataset.admPanel = "audit";
  host._qa = () => [t1, t2];
  const rb = makeEl("span"), pb = makeEl("span"), restricted = makeEl("button");
  globalThis.requestAnimationFrame = (fn) => fn();
  globalThis.document = {
    activeElement: t1,
    getElementById: (id) => (id === "adminTabs" ? host : (id === "admRoleBadge" ? rb : (id === "admPermBadge" ? pb : null))),
    querySelector: (s) => (s === "#purgeCacheBtn" ? restricted : null),
    querySelectorAll: (s) => (s.includes("adm-panel") ? [p1, p2] : [t1, t2]),
  };

  let loaded = null;
  const reg = createAdminTabRegistry("adminTabs");
  reg.register("audit", () => { loaded = "audit"; }).bind();
  host.emit("click", { target: { closest: () => t2 } });
  assert.equal(reg.getActiveTab(), "audit");
  assert.equal(loaded, "audit");
  assert.equal(p1.hidden, true);
  assert.equal(p2.hidden, false);

  let prevented = 0;
  host.emit("keydown", { key: "ArrowRight", preventDefault() { prevented++; } });
  assert.equal(prevented, 1);
  assert.equal(t2._focused, true);

  applyRbacMatrix({ role: "ROLE_AUDITOR", canViewAuditLogs: true, canClearCache: false });
  assert.equal(rb.textContent, "AUDITOR");
  assert.equal(pb.textContent, "1 active clearances");
  assert.equal(restricted.hidden, true);
  assert.equal(restricted.disabled, true);
  applyRbacMatrix(null, "GUEST");
  assert.equal(pb.textContent, "GUEST");

  globalThis.document = origDoc; globalThis.requestAnimationFrame = origRaf;
});

test("SmartPulseBar: mounts, previews natural language input, saves, detects spikes, and toggles spatial pill", async () => {
  const origDoc = globalThis.document;
  const anchor = makeEl("section");
  const burnEl = makeEl("span"), projEl = makeEl("span"), spikeBtn = makeEl("button"), pill = makeEl("button");
  const input = makeEl("input"), preview = makeEl("div"), form = makeEl("form"), submit = makeEl("button");
  const nodes = { "#spBurnRate": burnEl, "#spProjection": projEl, "#spSpikeBtn": spikeBtn, "#spSpatialPill": pill, "#spNlInput": input, "#spNlPreview": preview, "#spNlSubmit": submit, "#spNlForm": form };
  anchor.after = () => {};
  globalThis.document = {
    querySelector: (s) => (s.includes("kpi-4") ? anchor : null),
    createElement(tag) {
      const el = makeEl(tag);
      el._q = (s) => nodes[s] || null;
      return el;
    },
  };

  let saved = null, spikesClicked = 0, spatialCleared = 0;
  const bar = new SmartPulseBar(null, {
    onQuickSave: async (p) => { saved = p; },
    onFilterSpikes: () => { spikesClicked++; },
    onClearSpatial: () => { spatialCleared++; },
  });
  bar.update({
    expenses: [{ amount: 100 }, { amount: 120 }, { amount: 110 }, { amount: 9000 }],
    categories: [{ id: 1, name: "Food" }],
    currency: "INR",
  });
  assert.match(burnEl.textContent, /Daily Burn:/);
  assert.match(spikeBtn.textContent, /1 High-Spend Spike/);
  spikeBtn.emit("click");
  assert.equal(spikesClicked, 1);

  bar.setSpatialFilter("Food");
  assert.equal(pill.textContent, "3D Focus: Food ×");
  pill.emit("click");
  assert.equal(spatialCleared, 1);
  assert.equal(pill.style.display, "none");

  input.value = "Swiggy 640 yesterday via UPI";
  input.emit("input");
  assert.equal(preview.style.display, "flex");
  assert.match(preview.innerHTML, /640/);
  await form.emit("submit", { preventDefault() {} });
  assert.equal(saved.amount, 640);
  assert.equal(input.value, "");
  globalThis.document = origDoc;
});

test("not-found-audio: initializes ambient noise, toggles mute state, plays splash, and closes context", () => {
  const origWin = globalThis.window;
  let started = 0, closed = 0, resumed = 0;
  class FakeAudioContext {
    constructor() { this.sampleRate = 100; this.currentTime = 0; this.destination = {}; }
    createBuffer() { return { getChannelData: () => new Float32Array(200) }; }
    createBufferSource() { return { connect(n) { return n; }, start() { started++; } }; }
    createBiquadFilter() { return { frequency: { value: 0 }, connect(n) { return n; } }; }
    createGain() { return { gain: { value: 0, setTargetAtTime() {}, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(n) { return n; } }; }
    createOscillator() { return { type: "", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(n) { return n; }, start() { started++; }, stop() {} }; }
    resume() { resumed++; return Promise.resolve(); }
    close() { closed++; }
  }
  globalThis.window = { AudioContext: FakeAudioContext };
  const btn = makeEl("button");
  const audio = createNotFoundAudio(btn);
  audio.playSplash(0.6);
  assert.equal(started, 0);
  btn.emit("click");
  assert.equal(btn.getAttribute("aria-pressed"), "true");
  assert.equal(started, 1);
  audio.playSplash(0.8);
  assert.equal(started, 2);
  btn.emit("click");
  assert.equal(btn.getAttribute("aria-pressed"), "false");
  btn.emit("click");
  assert.equal(resumed, 1);
  audio.close();
  assert.equal(closed, 1);
  globalThis.window = origWin;
});
