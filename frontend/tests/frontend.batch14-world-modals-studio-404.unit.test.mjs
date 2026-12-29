/**
 * @module tests/frontend.batch14-world-modals-studio-404.unit
 * @description Unit tests for living-world-renderer, createAdminUserModals,
 * ThemeStudio, and not-found-page.
 * Run with: node --test frontend/tests/frontend.batch14-world-modals-studio-404.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "not-found-audio.js": `export function createNotFoundAudio() { return { close() { globalThis.__NF_CLOSED = true; }, splash() {} }; }`,
  "not-found-renderer.js": `export function drawTankScene() { globalThis.__NF_DRAWS = (globalThis.__NF_DRAWS || 0) + 1; }`,
  "not-found-physics.js": `
    export const COLS = 10;
    export function createTankState(w, h) { return { W: w, H: h, WATER_LINE: h * 0.5, FLOOR_Y: h - 46, cols: Array.from({ length: 11 }, () => ({ y: h * 0.5, vy: 0 })), digits: [{ x: 100, y: 100, r: 40, vx: 0, vy: 0 }], fish: [{ x: 120, y: 120, vx: 0, vy: 0 }] }; }
    export function resetTankEntities() {}
    export function splashAt() { globalThis.__NF_SPLASH = true; }
    export function stepTankSimulation() {}
    export function stirTank() {}
    export function waterHeightAt(s) { return s.WATER_LINE; }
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

const world = await loadBrowserEsm("spatial/viz/living-world-renderer.js");
const { createAdminUserModals } = await loadBrowserEsm("pages/admin/admin-user-modals.js");
const { ThemeStudio } = await loadBrowserEsm("components/tools/theme-studio.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", className: "", value: "", textContent: "", innerHTML: "", open: false, hidden: false,
    dataset: {}, style: {}, children: [], offsetHeight: 160,
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    appendChild(c) { this.children.push(c); return c; }, after(c) { this._after = c; },
    remove() { this._removed = true; }, focus() { this._focused = true; }, click() { this._clicked = true; this.emit("click", { target: this }); },
    showModal() { this.open = true; }, close() { this.open = false; this.emit("close", {}); },
    contains(x) { return x === this || this.children.includes(x); },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    getBoundingClientRect() { return { left: 100, right: 200, top: 100, bottom: 140 }; },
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

test("living-world-renderer: steps water columns and renders caustics, buoys, fish, water body, and bubbles", () => {
  const grad = { addColorStop() {} };
  let ops = 0;
  const ctx = {
    save() { ops++; }, restore() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, arc() {}, ellipse() {}, fill() { ops++; }, stroke() { ops++; },
    translate() {}, rotate() {}, scale() {}, fillText() { ops++; },
    createLinearGradient: () => grad, createRadialGradient: () => grad,
  };
  const N = 6;
  const cols = Array.from({ length: N + 1 }, () => ({ y: 200, vy: 0 }));
  const waterAt = () => 200;
  world.stepWaterColumns(cols, N, 200, 1.0);
  assert.ok(cols.some((c) => c.y !== 200));

  world.renderCaustics(ctx, 800, 600, 200, 1.0, "100,120,140", false);
  const buoys = [{ x: 10, y: 210, r: 20, vx: -5, vy: 0, angle: 0, vAngle: 0, phase: 0, sym: "₹" }];
  world.stepAndRenderBuoys(ctx, buoys, 800, 1.0, waterAt, "50,60,70", "100,120,140", true);
  assert.equal(buoys[0].x, 44);
  const fish = [{ x: -40, y: 180, vx: 0.1, vy: 0, phase: 0, size: 12 }];
  world.stepAndRenderFish(ctx, fish, 800, 600, waterAt, "80,90,100", false);
  assert.equal(fish[0].x, 830);
  world.renderWaterBody(ctx, cols, N, 800, 600, 200, "50,60,70", "100,120,140", false);
  const bubbles = [{ x: 100, y: 200, speed: 5, wobble: 0, r: 3 }];
  world.stepAndRenderBubbles(ctx, bubbles, 800, 600, waterAt, "50,60,70", false);
  assert.equal(bubbles[0].y, 596);
  assert.ok(ops > 10);
});

test("createAdminUserModals: opens/closes modals, creates user, inspects forensics, and portals row menu", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origDlg = globalThis.HTMLDialogElement;
  const ids = {};
  ["createUserModal", "inspectUserModal", "openCreateUserBtn", "createUserForm", "cuName", "cuUsername", "cuEmail", "cuPassword", "cuRole", "cuInitialPin", "cuStepUpPin", "adminRefreshBtn", "adminUsersBody", "inspectUserTitle", "inspectUserBody"].forEach((id) => { ids[id] = makeEl(); });
  ids.cuName.value = " Alice "; ids.cuUsername.value = "alice"; ids.cuEmail.value = "a@x.com"; ids.cuPassword.value = "secret"; ids.cuRole.value = "ROLE_USER";
  const body = makeEl("body");
  const docListeners = {}, winListeners = {};
  globalThis.HTMLDialogElement = class {};
  globalThis.window = { innerWidth: 1024, innerHeight: 768, addEventListener: (e, fn) => { winListeners[e] = fn; } };
  globalThis.document = {
    body,
    getElementById: (id) => ids[id] || null,
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes("#createUserModal") ? [ids.createUserModal, ids.inspectUserModal] : []),
    addEventListener: (e, fn) => { (docListeners[e] ||= []).push(fn); },
  };
  let created = null;
  const ctrl = createAdminUserModals({
    admin: { createUser: async (p) => { created = p; }, userDetails: async () => ({ role: "USER", name: "<A>" }) },
    toast: { show() {}, error() {} },
  });
  ctrl.bindEvents();
  ids.openCreateUserBtn.emit("click", {});
  assert.equal(ids.createUserModal.open, true);
  let resetDone = false;
  ids.createUserForm.emit("submit", { preventDefault() {}, target: { reset() { resetDone = true; } } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(created.name, "Alice");
  assert.equal(resetDone, true);
  assert.equal(ids.adminRefreshBtn._clicked, true);

  ids.adminUsersBody.emit("click", { target: { closest: (s) => (s === "[data-inspect-uid]" ? { dataset: { inspectUid: "7" } } : null) } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(ids.inspectUserTitle.textContent, "User #7 Forensics");
  assert.match(ids.inspectUserBody.innerHTML, /&lt;A&gt;/);

  const menu = makeEl("div");
  const menuBtn = makeEl("button");
  const wrap = makeEl("div"); wrap._q = () => menu;
  menuBtn.closest = (s) => (s === "[data-adm-menu-btn]" ? menuBtn : s === ".adm-act-wrap" ? wrap : null);
  docListeners.click[0]({ target: menuBtn });
  assert.equal(ctrl.isActionMenuOpen(), true);
  assert.equal(menu.style.position, "fixed");
  winListeners.scroll();
  assert.equal(ctrl.isActionMenuOpen(), false);
  ctrl.closeAdmModals();
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.HTMLDialogElement = origDlg;
});

test("ThemeStudio: renders presets, applies palette/controls, and saves/applies/deletes themes", async () => {
  const origDoc = globalThis.document;
  const ids = {};
  ["presetGrid", "wallpaperFile", "applyWallpaperUrlBtn", "wallpaperUrlInput", "clearWallpaperBtn", "wpOpacitySlider", "wpBlurSlider", "fontChoiceSelect", "applyGoogleFontBtn", "googleFontInput", "customFontFile"].forEach((id) => { ids[id] = makeEl(); });
  let savedThemes = [];
  const saveBtn = makeEl("button"), saveInp = makeEl("input"), savedGrid = makeEl("div");
  const sec = makeEl("div");
  sec._q = (s) => (s === "#saveCurrentThemeBtn" ? saveBtn : s === "#saveThemeNameInput" ? saveInp : s === "#savedThemesGrid" ? savedGrid : null);
  globalThis.document = {
    getElementById: (id) => (id === "savedThemesGrid" ? savedGrid : ids[id] || null),
    createElement: () => sec,
  };
  const calls = [], toasts = [];
  const engine = {
    currentPreset: "kyoto", state: { activeSavedThemeId: null },
    presets: [{ id: "kyoto", name: "Kyoto", desc: "Moss", colors: ["#112233"] }],
    applyPreset: (id) => calls.push(["preset", id]),
    clearWallpaper: () => calls.push(["clearWp"]),
    setWallpaperControls: (o) => calls.push(["wp", o]),
    setFontChoice: (v) => calls.push(["font", v]),
    setGoogleFont: (v) => calls.push(["gfont", v]),
    getSavedThemes: () => savedThemes,
    saveCurrentTheme: (name) => { const t = { id: "t1", name: name || "Custom", colors: ["#112233"], state: { mode: "dark", fontChoice: "mono" } }; savedThemes = [t]; return t; },
    applySavedTheme: (id) => savedThemes.find((t) => t.id === id) || null,
    deleteSavedTheme: (id) => { savedThemes = savedThemes.filter((t) => t.id !== id); },
  };
  new ThemeStudio(engine, { show: (m) => toasts.push(m), error: (m) => toasts.push("E:" + m) });
  assert.match(ids.presetGrid.innerHTML, /Kyoto/);
  ids.presetGrid.emit("click", { target: { closest: () => ({ dataset: { presetId: "nordic" } }) } });
  ids.clearWallpaperBtn.emit("click", {});
  ids.wpOpacitySlider.emit("input", { target: { value: "0.5" } });
  ids.fontChoiceSelect.emit("change", { target: { value: "mono" } });
  ids.googleFontInput.value = "Inter";
  ids.applyGoogleFontBtn.emit("click", {});
  saveInp.value = "Night";
  saveBtn.emit("click", {});
  assert.equal(savedThemes.length, 1);
  assert.match(savedGrid.innerHTML, /Night/);
  savedGrid.emit("click", { target: { closest: (s) => (s === "[data-apply-saved-theme]" ? { dataset: { applySavedTheme: "t1" } } : null) } });
  savedGrid.emit("click", { stopPropagation() {}, target: { closest: (s) => (s === "[data-del-saved-theme]" ? { dataset: { delSavedTheme: "t1" } } : null) } });
  assert.equal(savedThemes.length, 0);
  assert.ok(calls.some((c) => c[0] === "preset" && c[1] === "nordic"));
  assert.ok(calls.some((c) => c[0] === "gfont" && c[1] === "Inter"));
  globalThis.document = origDoc;
});

test("not-found-page: initializes aquarium loop, handles grab/toss/splash, and cleans up on pagehide", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origRaf = globalThis.requestAnimationFrame, origCaf = globalThis.cancelAnimationFrame, origSI = globalThis.setInterval, origCI = globalThis.clearInterval;
  const canvas = makeEl("canvas");
  canvas.getContext = () => ({ setTransform() {} });
  const winListeners = {}, docListeners = {};
  globalThis.requestAnimationFrame = (fn) => { if (!globalThis.__NF_DRAWS) fn(); return 1; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.setInterval = () => 99;
  globalThis.clearInterval = () => {};
  globalThis.window = {
    innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, screenX: 0, screenY: 0,
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    addEventListener: (e, fn) => { winListeners[e] = fn; },
  };
  globalThis.document = {
    hidden: false,
    getElementById: (id) => (id === "tank" ? canvas : makeEl()),
    addEventListener: (e, fn) => { docListeners[e] = fn; },
  };
  await loadBrowserEsm("pages/not-found-page.js");
  assert.equal(globalThis.__NF_DRAWS, 1);
  canvas.emit("pointerdown", { clientX: 100, clientY: 100 });
  assert.equal(canvas.classList.contains("grabbing"), true);
  winListeners.pointermove({ clientX: 140, clientY: 120 });
  winListeners.pointerup();
  assert.equal(canvas.classList.contains("grabbing"), false);
  canvas.emit("pointerdown", { clientX: 400, clientY: 310 });
  assert.equal(globalThis.__NF_SPLASH, true);
  winListeners.pagehide();
  assert.equal(globalThis.__NF_CLOSED, true);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.requestAnimationFrame = origRaf; globalThis.cancelAnimationFrame = origCaf; globalThis.setInterval = origSI; globalThis.clearInterval = origCI;
});
