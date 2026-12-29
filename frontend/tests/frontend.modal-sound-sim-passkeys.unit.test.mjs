/**
 * @module tests/frontend.modal-sound-sim-passkeys.unit
 * @description Unit tests for ModalManager, SoundFx, WhatIfSimulator, and passkeys panel.
 * Run with: node --test frontend/tests/frontend.modal-sound-sim-passkeys.unit.test.mjs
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

const { ModalManager } = await loadBrowserEsm("ui/modal.js");
const { SoundFx } = await loadBrowserEsm("ui/chrome/sound-fx.js");
const { WhatIfSimulator } = await loadBrowserEsm("components/tools/what-if-simulator.js");
const { initPasskeysPanel } = await loadBrowserEsm("features/workspace/profile-passkeys-panel.js");

function makeEl(tag = "div") {
  const listeners = new Map();
  const classes = new Set();
  return {
    tag, id: "", value: "", textContent: "", innerHTML: "", hidden: false, style: {}, dataset: {}, children: [],
    addEventListener(e, fn) { listeners.set(e, fn); },
    emit(e, ev) { return listeners.get(e)?.(ev); },
    appendChild(c) { this.children.push(c); return c; },
    querySelector() { return null; },
    closest() { return null; },
    focus() { this._focused = true; },
    classList: { add(c) { classes.add(c); }, remove(c) { classes.delete(c); }, contains(c) { return classes.has(c); } },
  };
}

test("ModalManager: opens/closes dialog and non-dialog modals, delegates clicks, and handles backdrop fallback", () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origDlg = globalThis.HTMLDialogElement, origTimeout = globalThis.setTimeout;
  class FakeDialog {
    constructor(id) { Object.assign(this, makeEl("dialog")); this.id = id; this.open = false; this.returnValue = "ok"; }
    showModal() { this.open = true; }
    close() { this.open = false; this.emit("close"); }
    getBoundingClientRect() { return { left: 100, right: 300, top: 100, bottom: 300 }; }
  }
  globalThis.HTMLDialogElement = FakeDialog;
  globalThis.setTimeout = (fn) => { fn(); return 1; };
  globalThis.window = { matchMedia: () => ({ matches: false }) };

  const dlg = new FakeDialog("m1");
  const focusTarget = makeEl("input");
  dlg.querySelector = (s) => (s.includes("input") ? focusTarget : dlg);
  const plain = makeEl("div");
  const nodes = { m1: dlg, plain };
  let docClick = null;
  globalThis.document = {
    getElementById: (id) => nodes[id] || null,
    querySelectorAll: (sel) => (sel.includes("[open]") ? (dlg.open ? [dlg] : []) : [dlg]),
    addEventListener: (e, fn) => { if (e === "click") docClick = fn; },
  };
  const mm = new ModalManager();
  mm.open("m1");
  assert.equal(dlg.open, true);
  assert.equal(focusTarget._focused, true);
  dlg.emit("pointerdown", { clientX: 10, clientY: 10 });
  dlg.emit("pointerup", { clientX: 10, clientY: 10 });
  assert.equal(dlg.open, false);
  assert.equal(dlg.returnValue, "");
  mm.open("plain");
  assert.equal(plain.classList.contains("open"), true);
  mm.close("plain");
  assert.equal(plain.classList.contains("open"), false);
  docClick({ target: { closest: (s) => (s === "[data-open-modal]" ? { dataset: { openModal: "m1" } } : null) } });
  assert.equal(dlg.open, true);
  mm.closeAll();
  assert.equal(dlg.open, false);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.HTMLDialogElement = origDlg; globalThis.setTimeout = origTimeout;
});

test("SoundFx: persists enabled state, plays audio/chime fallback, and synthesizes Web Audio nodes", async () => {
  const origWin = globalThis.window, origLS = globalThis.localStorage, origAudio = globalThis.Audio;
  const store = new Map(), winListeners = new Map();
  let resumed = 0, started = 0, playFails = false;
  class FakeAudioContext {
    constructor() { this.state = "suspended"; this.currentTime = 0; this.destination = {}; }
    resume() { resumed++; this.state = "running"; return Promise.resolve(); }
    createOscillator() {
      return { type: "", frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(g) { return g; }, start() { started++; }, stop() {} };
    }
    createGain() {
      return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { return this; } };
    }
  }
  class FakeAudio {
    constructor() { this.currentTime = 0; this.volume = 0; }
    play() { return playFails ? Promise.reject(new Error("blocked")) : Promise.resolve(); }
  }
  globalThis.localStorage = { getItem: (k) => store.get(k) || null, setItem: (k, v) => store.set(k, v) };
  globalThis.Audio = FakeAudio;
  globalThis.window = { AudioContext: FakeAudioContext, addEventListener: (e, fn) => winListeners.set(e, fn), removeEventListener: (e) => winListeners.delete(e) };

  const sfx = new SoundFx();
  assert.equal(sfx.enabled, true);
  sfx.click();
  assert.equal(started, 1);
  assert.equal(resumed, 1);
  sfx.chime();
  assert.equal(started, 4);
  playFails = true;
  sfx.notify();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(started, 7);
  assert.equal(sfx.toggle(), false);
  assert.equal(store.get("et_sound_fx"), "off");
  sfx.notify(); sfx.click();
  assert.equal(started, 7);
  assert.equal(sfx.toggle(), true);
  assert.equal(started, 8);
  winListeners.get("pointerdown")?.();
  globalThis.window = origWin; globalThis.localStorage = origLS; globalThis.Audio = origAudio;
});

test("WhatIfSimulator: recalculates monthly/annual savings and renders 12-month SVG trajectory", () => {
  const origDoc = globalThis.document;
  const cutEl = makeEl("input"); cutEl.value = "20";
  const boostEl = makeEl("input"); boostEl.value = "10";
  const hostCard = makeEl("div");
  let trajBox = null;
  hostCard.querySelector = (s) => (s === "#whatIfTrajectory" ? trajBox : null);
  hostCard.appendChild = (el) => { trajBox = el; return el; };
  cutEl.closest = (s) => (s === ".card" ? hostCard : null);
  const nodes = {
    whatIfCutSlider: cutEl, whatIfBoostSlider: boostEl,
    whatIfCutVal: makeEl("span"), whatIfBoostVal: makeEl("span"),
    whatIfMonthlyGain: makeEl("span"), whatIfAnnualGain: makeEl("span"),
  };
  globalThis.document = { getElementById: (id) => nodes[id] || null, createElement: (tag) => makeEl(tag) };

  const sim = new WhatIfSimulator();
  sim.render({ incomes: [{ kind: "SALARY", amount: 1000 }], expenses: [{ amount: 500 }] }, "USD");
  assert.equal(nodes.whatIfCutVal.textContent, "20%");
  assert.equal(nodes.whatIfBoostVal.textContent, "+10%");
  assert.match(nodes.whatIfMonthlyGain.textContent, /200/);
  assert.match(nodes.whatIfAnnualGain.textContent, /2,400/);
  assert.match(trajBox.innerHTML, /<svg viewBox="0 0 380 74"/);
  cutEl.value = "0"; boostEl.value = "0"; cutEl.emit("input");
  assert.match(nodes.whatIfMonthlyGain.textContent, /0/);
  globalThis.document = origDoc;
});

test("profile-passkeys-panel: lists passkeys, registers, deletes single, clears all, and handles errors", async () => {
  const origDoc = globalThis.document;
  const listEl = makeEl("div"), summaryEl = makeEl("span"), clearBtn = makeEl("button"), regBtn = makeEl("button");
  const labelInput = makeEl("input"); labelInput.value = "MacBook";
  const nodes = { passkeyList: listEl, passkeySummaryText: summaryEl, delPasskeyBtn: clearBtn, regPasskeyBtn: regBtn, passkeyLabelInput: labelInput };
  globalThis.document = { getElementById: (id) => nodes[id] || null };

  const toasts = [];
  let statusResp = { enabled: true, count: 1, credentials: [{ id: "k1", label: "Phone", createdAt: "2026-12-01", lastUsedAt: "2026-12-10" }] };
  const finance = {
    webauthnStatus: async () => statusResp,
    registerPasskey: async () => {},
    webauthnDeleteOne: async () => {},
    webauthnDelete: async () => { throw new Error("delete failed"); },
  };
  const toast = { show: (m) => toasts.push(["ok", m]), error: (m) => toasts.push(["err", m]) };

  const { loadPasskeysList } = initPasskeysPanel({ finance, toast, esc: (s) => s });
  await loadPasskeysList();
  assert.match(summaryEl.textContent, /1 passkey active/);
  assert.match(listEl.innerHTML, /Phone/);
  assert.equal(clearBtn.hidden, false);
  await regBtn.emit("click");
  assert.equal(labelInput.value, "");
  await listEl.emit("click", { target: { closest: () => ({ dataset: { delPasskey: "k1" } }) } });
  await clearBtn.emit("click");
  assert.deepEqual(toasts, [["ok", "Biometric Passkey registered"], ["ok", "Passkey removed"], ["err", "delete failed"]]);
  statusResp = { enabled: false, count: 0, credentials: [] };
  await loadPasskeysList();
  assert.equal(clearBtn.hidden, true);
  assert.match(listEl.innerHTML, /No passkeys registered/);
  globalThis.document = origDoc;
});
