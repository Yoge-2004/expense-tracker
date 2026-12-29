/**
 * @module tests/frontend.batch13-scenes-admin-media.unit
 * @description Unit tests for DashboardSpatialScene, createAdminUsersPanel,
 * mountErrorSpatialScene, and theme-media-extract.
 * Run with: node --test frontend/tests/frontend.batch13-scenes-admin-media.unit.test.mjs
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
    class Obj { constructor() { this.position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; }, lerpVectors(a, b, t) { this.x = a.x + (b.x - a.x) * t; } }; this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.children = []; } add(...xs) { this.children.push(...xs); } }
    export class Group extends Obj {}
    export class Mesh extends Obj { constructor(g, m) { super(); this.g = g; this.m = m; } }
    export class Vector3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } }
    export class SphereGeometry {}
    export class TorusGeometry {}
    export class CylinderGeometry {}
    export class BoxGeometry {}
    export class MeshPhysicalMaterial { constructor(o) { Object.assign(this, o); this.color = { set() { return { multiplyScalar() {} }; } }; } }
    export class MeshStandardMaterial { constructor(o) { Object.assign(this, o); this.color = { set() {} }; } }
  `,
  "webgl-engine.js": `
    export class SpatialEngine {
      constructor(id, opts) {
        this.id = id; this.opts = opts; this.active = globalThis.__SPATIAL_ACTIVE !== false;
        this.scene = { children: [], add(x) { this.children.push(x); } };
        this.canvas = { listeners: {}, addEventListener(e, fn) { this.listeners[e] = fn; } };
        this.pointer = { x: 0.5, y: -0.2 }; this.drag = { rotX: 0.1, rotY: 0.2 };
        this.camera = { position: { x: 0, y: 0, z: 5 }, lookAt() {} };
        this.updates = [];
        globalThis.__LAST_ENGINE = this;
      }
      readThemeColors() { return { bg: "#111", primary: "#222", secondary: "#333", accent: "#444" }; }
      applyThemeColors() { this.themed = true; }
      onUpdate(fn) { this.updates.push(fn); }
    }
  `,
  "error-scene-worlds.js": `
    export function buildBridgeWorld() { return () => "bridge"; }
    export function buildGearsWorld() { return () => "gears"; }
    export function buildPayloadCubeWorld() { return () => "cube"; }
    export function buildScalesWorld() { return () => "scales"; }
  `,
  "theme-color-utils.js": `
    export function hexToRgb(h) { return h === "#112233" ? [17, 34, 51] : null; }
    export function rgbToHex(r, g, b) { return "#" + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join(""); }
    export function extractClustersFromCanvas() { return ["#112233", "#445566"]; }
  `,
};
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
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

const { DashboardSpatialScene } = await loadBrowserEsm("spatial/scenes/dashboard-scene.js");
const { createAdminUsersPanel } = await loadBrowserEsm("pages/admin/admin-users-panel.js");
const { mountErrorSpatialScene } = await loadBrowserEsm("spatial/scenes/error-scene.js");
const mediaExtract = await loadBrowserEsm("services/theme/theme-media-extract.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", className: "", value: "", textContent: "", innerHTML: "", content: "", dataset: {},
    style: {}, children: [],
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); }, appendChild(c) { this.children.push(c); return c; },
    prepend(c) { this.children.unshift(c); }, remove() { this._removed = true; },
    load() { this._loaded = true; }, play() { this._played = true; return Promise.resolve(); },
    pause() { this._paused = true; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("DashboardSpatialScene: mounts on inspect class, responds to bus events, and updates camera", () => {
  const origDoc = globalThis.document, origMO = globalThis.MutationObserver, origRaf = globalThis.requestAnimationFrame;
  const body = makeEl("body");
  let moCb = null;
  const busHandlers = {};
  globalThis.__SPATIAL_ACTIVE = true;
  globalThis.requestAnimationFrame = (fn) => fn();
  globalThis.MutationObserver = class { constructor(cb) { moCb = cb; } observe() {} };
  globalThis.document = { body };

  const scene = new DashboardSpatialScene({ on: (e, fn) => { busHandlers[e] = fn; } });
  assert.equal(scene._mounted, false);
  body.classList.add("spatial-inspect");
  moCb();
  assert.equal(scene._mounted, true);
  assert.ok(scene.core && scene.ring1 && scene.ring2);

  const prevY = scene.core.rotation.y;
  busHandlers["spatial:burst"]();
  assert.equal(scene.core.rotation.y, prevY + 0.35);
  busHandlers["theme:changed"]();
  assert.equal(scene.engine.themed, true);
  scene.engine.updates[0](1.2);
  assert.ok(scene.ring1.rotation.z > 0);

  globalThis.document = origDoc; globalThis.MutationObserver = origMO; globalThis.requestAnimationFrame = origRaf;
});

test("createAdminUsersPanel: renders rows/restricted state, filters, and dispatches governance actions", async () => {
  const origDoc = globalThis.document;
  const ids = {
    admPermBadge: makeEl(), admTrendsMeta: makeEl(), adminUsersBody: makeEl(),
    adminUserSearch: makeEl(), adminRoleFilters: makeEl(),
  };
  const rows = [
    { textContent: "alice ADMIN", style: {}, children: [{}, {}, {}, { textContent: "ROLE_ADMIN" }, { querySelector: () => ({ textContent: "Active" }) }] },
    { textContent: "bob USER", style: {}, children: [{}, {}, {}, { textContent: "ROLE_USER" }, { querySelector: () => ({ textContent: "Locked" }) }] },
  ];
  const pill = makeEl("button"); pill.dataset.rfilter = "DISABLED";
  globalThis.document = {
    getElementById: (id) => ids[id] || null,
    querySelectorAll: (s) => (s === "#adminUsersBody tr" ? rows : [pill]),
  };
  const calls = [], toasts = [];
  let reloaded = 0;
  const panel = createAdminUsersPanel({
    admin: {
      setUserStatus: async (id, next) => calls.push(["status", id, next]),
      setRole: async (id, role, pin) => calls.push(["role", id, role, pin]),
      resetPinLockout: async (id) => calls.push(["reset", id]),
      revokeSessions: async (id) => calls.push(["revoke", id]),
      deleteUser: async (id, pin) => calls.push(["del", id, pin]),
    },
    toast: { show: (m) => toasts.push(m), error: (m) => toasts.push("ERR:" + m) },
    askStepUpPin: async () => " 1234 ",
    onReload: async () => { reloaded++; },
  });
  panel.renderRestricted();
  assert.equal(ids.admPermBadge.textContent, "Restricted (USER)");
  panel.renderUsers([{ id: 1, name: "<Alice>", username: "alice", email: "a@x.com", role: "ROLE_ADMIN", enabled: true }]);
  assert.match(ids.adminUsersBody.innerHTML, /&lt;Alice&gt;/);
  panel.bindEvents();

  ids.adminRoleFilters.emit("click", { target: { closest: () => pill } });
  assert.equal(rows[0].style.display, "none");
  assert.equal(rows[1].style.display, "");

  const clickAction = async (sel, ds) => {
    ids.adminUsersBody.emit("click", { target: { closest: (s) => (s === sel ? { dataset: ds } : null) } });
    await new Promise((r) => setTimeout(r, 0));
  };
  await clickAction("[data-toggle-user]", { toggleUser: "1", next: "false" });
  await clickAction("[data-role-user]", { roleUser: "1", nextRole: "ROLE_USER" });
  await clickAction("[data-reset-pin]", { resetPin: "1" });
  await clickAction("[data-revoke-sess]", { revokeSess: "1" });
  await clickAction("[data-del-user]", { delUser: "1" });
  assert.equal(calls.length, 5);
  assert.deepEqual(calls[1], ["role", "1", "ROLE_USER", "1234"]);
  assert.equal(reloaded, 3);
  globalThis.document = origDoc;
});

test("mountErrorSpatialScene: builds worlds for 404/403/500/502/503/400 and returns null when inactive", () => {
  const origDoc = globalThis.document;
  const body = makeEl("body"), btn = makeEl("button");
  globalThis.document = { body, getElementById: (id) => (id === "errorActionBtn" ? btn : null) };
  globalThis.__SPATIAL_ACTIVE = false;
  assert.equal(mountErrorSpatialScene(404), null);
  globalThis.__SPATIAL_ACTIVE = true;
  for (const code of [404, 403, 500, 502, 503, 400]) {
    const eng = mountErrorSpatialScene(code);
    assert.ok(eng.active);
    eng.updates.forEach((fn) => fn(0.5, 0.016));
    eng.canvas.listeners.click();
  }
  assert.equal(body.classList.contains("spatial-interactive"), true);
  globalThis.document = origDoc;
});

test("theme-media-extract: mounts/clears video, syncs chrome metas, extracts palettes, and compresses images", async () => {
  const origDoc = globalThis.document, origImg = globalThis.Image;
  const body = makeEl("body"), head = makeEl("head"), docEl = makeEl("html");
  const themeBtn = makeEl("button");
  let vid = null;
  const canvasCtx = { drawImage() {} };
  globalThis.Image = class {
    constructor() { this.naturalWidth = 800; this.naturalHeight = 600; }
    set src(v) { this._src = v; queueMicrotask(() => this.onload?.()); }
  };
  globalThis.document = {
    body, head, documentElement: docEl,
    getElementById: (id) => (id === "wallpaperVideo" ? vid : null),
    createElement: (tag) => {
      const el = makeEl(tag);
      if (tag === "video") { vid = el; el.addEventListener("loadeddata", () => {}); }
      if (tag === "canvas") { el.getContext = () => canvasCtx; el.toDataURL = () => "data:image/jpeg;base64,AAA"; }
      return el;
    },
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes("data-toggle-theme") ? [themeBtn] : []),
  };

  mediaExtract.mountVideoWallpaper("blob:vid");
  assert.equal(vid.getAttribute("src"), "blob:vid");
  assert.equal(vid._loaded, true);
  assert.equal(vid._played, true);
  mediaExtract.clearVideoWallpaper();
  assert.equal(vid._paused, true);
  assert.equal(vid._removed, true);

  mediaExtract.syncThemeIconsAndBrowserChrome({ mode: "light", presetId: "kyoto", extractedColors: ["#112233"] });
  assert.equal(docEl.style.colorScheme, "light");
  assert.equal(head.children.length, 2);
  assert.match(themeBtn.getAttribute("aria-label"), /Dark Mode/);

  assert.deepEqual(await mediaExtract.extractPaletteFromImage("img.png"), ["#112233", "#445566"]);
  assert.equal(await mediaExtract.compressImageForCloud("img.png"), "data:image/jpeg;base64,AAA");
  globalThis.document = origDoc; globalThis.Image = origImg;
});
