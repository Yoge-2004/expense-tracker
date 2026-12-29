/**
 * @module tests/frontend.batch17-notifs-profile-google-worlds.unit
 * @description Unit tests for initLiveNotifications, initProfileSecurity,
 * initGoogleAuth, and error-scene-worlds builders.
 * Run with: node --test frontend/tests/frontend.batch17-notifs-profile-google-worlds.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "profile-passkeys-panel.js": `export function initPasskeysPanel() { return { loadPasskeysList: () => { globalThis.__PK_LOADED = true; } }; }`,
  "three.module.min.js": `
    class Vec3 {
      constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
      set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
      copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
      clone() { return new Vec3(this.x, this.y, this.z); }
      multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
      add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
      lerpVectors(a, b, f) { this.x = a.x + (b.x - a.x) * f; this.y = a.y + (b.y - a.y) * f; this.z = a.z + (b.z - a.z) * f; return this; }
    }
    class Obj {
      constructor() { this.position = new Vec3(); this.rotation = new Vec3(); this.children = []; }
      add(...xs) { this.children.push(...xs); }
    }
    export const Vector3 = Vec3;
    export class Shape { moveTo() {} lineTo() {} closePath() {} constructor() { this.holes = []; } }
    export class Path { absarc() {} }
    export class ExtrudeGeometry {}
    export class BoxGeometry {}
    export class CylinderGeometry {}
    export class BufferGeometry { constructor() { this.attributes = {}; } setAttribute(k, v) { this.attributes[k] = v; } }
    export class BufferAttribute { constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; } }
    export class PointsMaterial { constructor(o) { Object.assign(this, o); } }
    export class Points extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
    export class Mesh extends Obj { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
    export class Group extends Obj {}
  `,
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

const { initLiveNotifications } = await loadBrowserEsm("features/workspace/notifications-plugin.js");
const { initProfileSecurity } = await loadBrowserEsm("features/workspace/profile-security-plugin.js");
const { initGoogleAuth } = await loadBrowserEsm("pages/auth/auth-google.js");
const worlds = await loadBrowserEsm("spatial/scenes/error-scene-worlds.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", value: "", checked: false, hidden: false, textContent: "", innerHTML: "", dataset: {}, style: {}, children: [],
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; }, prepend(c) { this.children.unshift(c); },
    after(c) { this.afterEl = c; }, remove() { this.removed = true; }, replaceChildren() { this.children = []; },
    focus() { this.focused = true; }, getBoundingClientRect() { return { width: 320 }; },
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

test("initLiveNotifications: badge cap, incoming alert diffing, permission bar, delete, and destroy", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origNotif = globalThis.Notification, origLS = globalThis.localStorage, origSI = globalThis.setInterval, origCI = globalThis.clearInterval;
  const bell = makeEl("button"), shell = makeEl("main"), notifList = makeEl("div"), enableBtn = makeEl("button");
  let badge = null, cleared = false, bar = null;
  const toasts = [], sounds = [];
  const snap = { notifications: [{ id: 1, title: "Old", read: false }] };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  globalThis.setInterval = () => 77; globalThis.clearInterval = (id) => { cleared = id === 77; };
  globalThis.Notification = class { static permission = "default"; static requestPermission = async () => "granted"; };
  globalThis.window = { addEventListener() {} };
  globalThis.document = {
    hidden: false,
    getElementById: (id) => ({ notifBellBtn: bell, notifBellBadge: badge, notifEnableBrowserBtn: enableBtn, notifList, notifPermBar: bar }[id] || null),
    querySelector: (s) => (s === "main.shell" ? shell : null),
    createElement: (t) => { const el = makeEl(t); if (t === "span") badge = el; if (t === "div") bar = el; return el; },
  };
  const api = initLiveNotifications({
    finance: { deleteNotification: async () => {} }, session: { isAuthed: true },
    soundFx: { enabled: true, notify: () => sounds.push(1) }, toast: { show: (m) => toasts.push(m), error: (m) => toasts.push("ERR:" + m) },
    getSnapshot: () => snap, renderList() {},
  });
  assert.equal(bar.id, "notifPermBar"); assert.equal(enableBtn.hidden, false);
  api.handleIncoming(snap.notifications);
  assert.equal(badge.textContent, "1"); assert.equal(sounds.length, 0);
  api.handleIncoming([...snap.notifications, { id: 2, title: "Budget", message: "Exceeded", read: false }]);
  assert.equal(sounds.length, 1); assert.match(toasts[0], /Budget: Exceeded/);
  const many = Array.from({ length: 105 }, (_, i) => ({ id: i + 1, read: false }));
  api.handleIncoming(many); assert.equal(badge.textContent, "99+");
  notifList.emit("click", { target: { closest: (s) => (s === "[data-del-notif]" ? { dataset: { delNotif: "1" } } : null) } });
  await Promise.resolve();
  assert.equal(snap.notifications.length, 0);
  api.destroy(); assert.equal(cleared, true);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.Notification = origNotif; globalThis.localStorage = origLS; globalThis.setInterval = origSI; globalThis.clearInterval = origCI;
});

test("initProfileSecurity: saves profile/PIN/prefs, deletes account, logs out, and switches tabs", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window;
  const els = {
    welcomeLine: makeEl("span"), saveProfBtn: makeEl("button"), profName: Object.assign(makeEl("input"), { value: " Yoge " }),
    profCurrency: Object.assign(makeEl("select"), { value: "USD" }), savePinBtn: makeEl("button"), secPinInput: Object.assign(makeEl("input"), { value: "123" }),
    verifyPinBtn: makeEl("button"), deleteAccBtn: makeEl("button"), saveNotifPrefsBtn: makeEl("button"),
    prefEmailAlerts: Object.assign(makeEl("input"), { checked: true }), prefWeeklyDigest: makeEl("input"), profileTabs: makeEl("div"),
  };
  const t0 = Object.assign(makeEl("button"), { dataset: { profTab: "general" } });
  const t1 = Object.assign(makeEl("button"), { dataset: { profTab: "security" } });
  const p0 = Object.assign(makeEl("div"), { dataset: { profPanel: "general" } });
  const p1 = Object.assign(makeEl("div"), { dataset: { profPanel: "security" } });
  const logoutBtn = makeEl("button");
  els.profileTabs._qa = () => [t0, t1];
  const calls = [], toasts = [];
  let replaced = "";
  globalThis.__PK_LOADED = false;
  globalThis.window = { location: { replace: (u) => { replaced = u; } } };
  globalThis.document = {
    activeElement: t0, getElementById: (id) => els[id] || null,
    querySelectorAll: (s) => (s === "[data-logout]" ? [logoutBtn] : s.includes("data-prof-tab") ? [t0, t1] : s.includes("data-prof-panel") ? [p0, p1] : []),
  };
  initProfileSecurity({
    auth: { logout: async () => calls.push("logout") },
    finance: {
      updateProfile: async (p) => calls.push(["prof", p.name]), updateCurrency: async (c) => calls.push(["cur", c]),
      updateSecurityPin: async (p) => calls.push(["pin", p]), verifySecurityPin: async (p) => calls.push(["vpin", p]),
      deleteAccount: async (b) => calls.push(["delAcc", b.securityPin]), saveNotifPrefs: async (p) => calls.push(["prefs", p.emailAlerts]),
    },
    session: { save: (s) => calls.push(["saveSess", s.currency]), clear: () => calls.push("clearSess") },
    toast: { show: (m) => toasts.push(m), error: (m) => toasts.push("ERR:" + m) },
    soundFx: { notify() {} }, notificationsPlugin: { showBrowserNotification: async () => {} },
    uiConfirm: async () => true, uiPrompt: async () => "654321", esc: (s) => String(s), renderAll() {}, refreshData() {},
  });
  els.saveProfBtn.emit("click"); await new Promise((r) => setTimeout(r, 0));
  assert.equal(els.welcomeLine.textContent, "Yoge"); assert.deepEqual(calls.find((c) => c[0] === "cur"), ["cur", "USD"]);
  els.savePinBtn.emit("click"); assert.match(toasts.at(-1), /ERR:Enter exactly 6/);
  els.secPinInput.value = "123456"; els.savePinBtn.emit("click"); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls.find((c) => c[0] === "pin"), ["pin", "123456"]);
  els.secPinInput.value = "123456"; els.verifyPinBtn.emit("click"); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls.find((c) => c[0] === "vpin"), ["vpin", "123456"]);
  els.saveNotifPrefsBtn.emit("click"); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls.find((c) => c[0] === "prefs"), ["prefs", true]);
  els.profileTabs.emit("keydown", { key: "ArrowRight", currentTarget: els.profileTabs, preventDefault() {} });
  assert.equal(globalThis.__PK_LOADED, true); assert.equal(p0.hidden, true); assert.equal(p1.hidden, false);
  els.deleteAccBtn.emit("click"); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(calls.find((c) => c[0] === "delAcc"), ["delAcc", "654321"]); assert.equal(replaced, "index.html");
  globalThis.document = origDoc; globalThis.window = origWin;
});

test("initGoogleAuth: warms up GSI, handles credential callback, and renders fallback button", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRIC = globalThis.requestIdleCallback, origRAF = globalThis.requestAnimationFrame;
  const gBtn = makeEl("button"), grid = makeEl("div");
  gBtn._closest = () => grid;
  let fallback = null, renderedOpts = null, initCfg = null, busyStates = [], toasts = [];
  const docListeners = new Map();
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  globalThis.requestIdleCallback = () => 1;
  globalThis.window = {
    location: { href: "" }, addEventListener() {},
    google: {
      accounts: {
        id: {
          initialize: (c) => { initCfg = c; },
          prompt: (cb) => cb({ isNotDisplayed: () => true }),
          renderButton: (_, opts) => { renderedOpts = opts; },
        },
      },
    },
  };
  globalThis.document = {
    documentElement: { getAttribute: () => "light" },
    getElementById: (id) => ({ googleLoginBtn: gBtn, googleGsiFallback: fallback }[id] || null),
    createElement: (t) => { const el = makeEl(t); if (t === "div" && !fallback) fallback = el; return el; },
    addEventListener: (e, fn) => (docListeners.get(e) || (docListeners.set(e, []), docListeners.get(e))).push(fn),
  };
  initGoogleAuth({
    auth: { getConfig: async () => ({ googleClientId: "cid-123" }), googleOAuth: async () => ({ ok: true }) },
    toast: { show: (m) => toasts.push(m), error: (m) => toasts.push("ERR:" + m) },
    shouldRememberLogin: () => true, setBtnBusy: (_, b, l) => busyStates.push([b, l]),
  });
  gBtn.emit("click", { currentTarget: gBtn });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(initCfg.client_id, "cid-123");
  assert.equal(renderedOpts.theme, "outline");
  assert.equal(grid.classList.contains("has-gsi-fallback"), true);
  initCfg.callback({ credential: "jwt-abc" });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(globalThis.window.location.href, "dashboard.html");
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestIdleCallback = origRIC; globalThis.requestAnimationFrame = origRAF;
});

test("error-scene-worlds: builds gears, bridge, scales, and payload cube worlds and toggles states", () => {
  const updaters = [];
  const engine = { onUpdate: (fn) => updaters.push(fn) };
  const mats = { matPrimary: {}, matSec: {}, matAccent: {}, matDark: {}, matGlass: {} };
  const makeRoot = () => ({ items: [], add(...xs) { this.items.push(...xs); } });
  const r1 = makeRoot(), t1 = worlds.buildGearsWorld(engine, r1, mats, { accent: 0xff0000 });
  const r2 = makeRoot(), t2 = worlds.buildBridgeWorld(engine, r2, mats);
  const r3 = makeRoot(), t3 = worlds.buildScalesWorld(engine, r3, mats);
  const r4 = makeRoot(), t4 = worlds.buildPayloadCubeWorld(engine, r4, mats);
  assert.equal(r1.items.length, 5); assert.equal(r2.items.length, 22);
  assert.equal(r3.items.length, 3); assert.equal(r4.items.length, 27);
  updaters.forEach((fn) => fn(1.0, 0.016));
  t1(); t2(); t3(); t4();
  updaters.forEach((fn) => fn(1.5, 0.016));
  assert.equal(updaters.length, 4);
});
