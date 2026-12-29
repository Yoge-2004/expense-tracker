/**
 * @module tests/frontend.batch10-planning-viewer-wallpaper.unit
 * @description Unit tests for PlanningView, report-viewer, theme-wallpaper-loader,
 * and auth-scene.
 * Run with: node --test frontend/tests/frontend.batch10-planning-viewer-wallpaper.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "theme-media-store.js": `
    export const calls = [];
    export async function saveWallpaperBlob(f, k) { calls.push(["save", k]); }
    export async function clearWallpaperBlob() { calls.push(["clear"]); }
  `,
  "theme-dom-applier.js": `
    export const domCalls = [];
    export function clearCustomColorVars() { domCalls.push("clearColors"); }
    export function applyExtractedColors(c, l) { domCalls.push(["applyColors", l, c.length]); }
    export function applyFontTokens() { domCalls.push("fonts"); }
    export function syncStudioControls() { domCalls.push("controls"); }
    export function mountVideoWallpaper(u) { domCalls.push(["video", u]); }
    export function clearVideoWallpaper() { domCalls.push("clearVideo"); }
    export function syncThemeIconsAndBrowserChrome() { domCalls.push("icons"); }
    export async function extractPaletteFromImage() { return ["#112233", "#445566"]; }
    export async function extractPaletteFromVideo() { return ["#778899", "#aabbcc"]; }
    export async function compressImageForCloud() { return "data:image/jpeg;base64,AA=="; }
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

const { PlanningView } = await loadBrowserEsm("components/tools/planning-view.js");
const { registerPreviewRenderer, openReportPreview } = await loadBrowserEsm("ui/reports/report-viewer.js");
const { hydrateLocalThemeState, applyThemeStateToDom, loadWallpaperFilePayload, loadWallpaperUrlPayload } = await loadBrowserEsm("services/theme/theme-wallpaper-loader.js");
const { mountAuthSpatialScene } = await loadBrowserEsm("spatial/scenes/auth-scene.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", textContent: "", innerHTML: "", hidden: false, open: false, dataset: {}, children: [],
    style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(c) { this.children.push(c); return c; },
    replaceChildren() { this.children = []; },
    addEventListener(e, fn) { listeners.set(e, fn); },
    emit(e, ev) { return listeners.get(e)?.(ev); },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    showModal() { this.open = true; },
    close() { this.open = false; this.emit("close"); },
    getBoundingClientRect() { return { left: 100, right: 400, top: 100, bottom: 400 }; },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); },
      contains(c) { return classes.has(c); },
    },
  };
}

test("PlanningView: renders budgets, goals, loan metrics, filters loans, and emits CRUD events", () => {
  const origDoc = globalThis.document;
  const bg = makeEl("div"), gg = makeEl("div"), lm = makeEl("div"), lg = makeEl("div"), tabs = makeEl("div");
  const nodes = { budgetsGrid: bg, goalsGrid: gg, loanMetricsBar: lm, loansGrid: lg, loanFilterTabs: tabs };
  globalThis.document = { getElementById: (id) => nodes[id] || null, querySelectorAll: () => [] };

  const events = [];
  const pv = new PlanningView({ emit: (e, id) => events.push([e, id]) });
  pv.render({
    budgets: [{ id: 1, categoryName: "Food", limit: 1000, spent: 1200 }],
    goals: [{ id: 2, name: "Trip", currentAmount: 500, targetAmount: 1000, targetDate: "2026-12-31" }],
    loans: [
      { id: 3, counterparty: "Alex", type: "LENT", amount: 500, isSettled: false },
      { id: 4, counterparty: "Sam", type: "BORROWED", amount: 200, status: "SETTLED" },
    ],
  }, "INR");
  assert.match(bg.innerHTML, /FOOD/);
  assert.match(bg.innerHTML, /progress-fill over/);
  assert.match(gg.innerHTML, /Trip/);
  assert.match(lm.innerHTML, /500/);
  assert.match(lg.innerHTML, /Alex/);
  assert.match(lg.innerHTML, /Sam/);

  bg.emit("click", { target: { closest: (s) => (s.includes("del-budget") ? { dataset: { delBudget: "1" } } : null) } });
  gg.emit("click", { target: { closest: (s) => (s.includes("deposit-goal") ? { dataset: { depositGoal: "2" } } : null) } });
  lg.emit("click", { target: { closest: (s) => (s.includes("settle-loan") ? { dataset: { settleLoan: "3" } } : null) } });
  tabs.emit("click", { target: { closest: (s) => (s.includes("loan-filter") ? { dataset: { loanFilter: "PENDING" } } : null) } });
  assert.match(lg.innerHTML, /Alex/);
  assert.doesNotMatch(lg.innerHTML, /Sam/);
  assert.deepEqual(events, [["budget:delete", 1], ["goal:deposit-open", 2], ["loan:settle", 3]]);
  globalThis.document = origDoc;
});

test("report-viewer: registers custom renderers, opens overlay, triggers print/newTab/download, and cleans up", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origUrl = globalThis.URL, origDlg = globalThis.HTMLDialogElement;
  class FakeDialog {}
  globalThis.HTMLDialogElement = FakeDialog;
  const head = makeEl("head"), body = makeEl("body");
  let overlay = null, lastAnchor = null, opened = 0, revoked = 0;
  const qMap = {};
  ["#rpvBadge", "#rpvTitle", "#rpvFrame", "#rpvPdfFallback", "#rpvXlsxWrap", "#rpvXlsxTabs", "#rpvXlsxScroll", "#rpvVwPills", "#rpvPrintBtn", "#rpvNewTabBtn", "#rpvDownloadBtn", "#rpvCloseBtn", "#rpvStage"].forEach((s) => { qMap[s] = makeEl("div"); });
  qMap["#rpvFrame"].contentWindow = { focus() {}, print() { opened++; } };
  globalThis.document = {
    head, body,
    getElementById: (id) => (id === "reportPreviewOverlay" ? overlay : null),
    createElement(tag) {
      const el = makeEl(tag);
      if (tag === "dialog") { overlay = el; el._q = (s) => qMap[s] || null; }
      if (tag === "a") { lastAnchor = el; el.click = () => {}; }
      return el;
    },
  };
  globalThis.window = { open: () => { opened++; }, print: () => { opened++; } };
  globalThis.URL = { createObjectURL: () => "blob:rpv", revokeObjectURL: () => { revoked++; } };

  let customRan = false;
  registerPreviewRenderer("custom", async ({ setBlob }) => { customRan = true; setBlob(new Blob(["hi"])); });
  await openReportPreview({ title: "My Report", kind: "custom", content: "hi", filename: "r.txt" });
  assert.equal(customRan, true);
  assert.equal(overlay.open, true);
  assert.equal(qMap["#rpvBadge"].textContent, "CUSTOM");
  qMap["#rpvPrintBtn"].onclick();
  qMap["#rpvNewTabBtn"].onclick();
  qMap["#rpvDownloadBtn"].onclick();
  assert.equal(lastAnchor.download, "r.txt");
  assert.equal(opened, 2);
  qMap["#rpvCloseBtn"].emit("click");
  assert.equal(overlay.open, false);
  assert.ok(revoked >= 1);

  globalThis.document = origDoc; globalThis.window = origWin; globalThis.URL = origUrl; globalThis.HTMLDialogElement = origDlg;
});

test("theme-wallpaper-loader: hydrates state, applies DOM wallpaper modes, and loads file/url payloads", async () => {
  const origDoc = globalThis.document, origUrl = globalThis.URL, origFR = globalThis.FileReader;
  const attrs = new Map(), bodyClasses = new Set();
  const root = {
    setAttribute: (k, v) => attrs.set(k, v),
    style: { props: {}, setProperty(k, v) { this.props[k] = v; }, removeProperty(k) { delete this.props[k]; } },
  };
  globalThis.document = {
    documentElement: root,
    body: { classList: { add: (...cs) => cs.forEach((c) => bodyClasses.add(c)), remove: (...cs) => cs.forEach((c) => bodyClasses.delete(c)) } },
  };
  globalThis.URL = { createObjectURL: () => "blob:wp", revokeObjectURL: () => {} };
  globalThis.FileReader = class { readAsDataURL() { this.result = "data:image/png;base64,AA=="; this.onload(); } };

  const base = { mode: "dark", presetId: "siena", fontChoice: "editorial", customFontFamily: "", customFontData: "", wallpaperType: "NONE", wallpaperUri: "", cloudWallpaperUri: "", overlayOpacity: 0.34, blurIntensity: 2, extractedColors: null, activeSavedThemeId: null };
  const h = hydrateLocalThemeState({ mode: "light", presetId: "kyoto", overlayOpacity: 5, blurIntensity: -2, extractedColors: ["#112233", "bad", "#445566"] }, base);
  assert.equal(h.mode, "light");
  assert.equal(h.presetId, "kyoto");
  assert.equal(h.overlayOpacity, 1);
  assert.equal(h.blurIntensity, 0);
  assert.deepEqual(h.extractedColors, ["#112233", "#445566"]);

  applyThemeStateToDom({ ...h, wallpaperType: "VIDEO_URL", wallpaperUri: "https://cdn.example.com/bg.mp4" });
  assert.equal(attrs.get("data-theme"), "light");
  assert.equal(bodyClasses.has("has-video-wallpaper"), true);
  applyThemeStateToDom({ ...h, wallpaperType: "URL", wallpaperUri: "https://cdn.example.com/bg.png" });
  assert.equal(bodyClasses.has("has-wallpaper"), true);
  assert.equal(bodyClasses.has("has-video-wallpaper"), false);
  applyThemeStateToDom({ ...h, wallpaperType: "NONE", wallpaperUri: "" });
  assert.equal(bodyClasses.has("has-wallpaper"), false);

  const imgRes = await loadWallpaperFilePayload({ name: "a.png", type: "image/png", size: 500 }, () => true);
  assert.equal(imgRes.patch.wallpaperType, "UPLOAD");
  const vidRes = await loadWallpaperFilePayload({ name: "a.mp4", type: "video/mp4", size: 100 }, () => true);
  assert.equal(vidRes.patch.wallpaperType, "VIDEO_LOCAL");
  const stale = await loadWallpaperFilePayload({ name: "a.mp4", type: "video/mp4", size: 100 }, () => false);
  assert.equal(stale, null);
  const urlRes = await loadWallpaperUrlPayload("https://cdn.example.com/loop.mp4", () => true);
  assert.equal(urlRes.patch.wallpaperType, "VIDEO_URL");
  await assert.rejects(() => loadWallpaperUrlPayload("javascript:alert(1)", () => true));

  globalThis.document = origDoc; globalThis.URL = origUrl; globalThis.FileReader = origFR;
});

test("auth-scene: hides spatial canvas when present and returns null", () => {
  const origDoc = globalThis.document;
  const canvas = { style: { display: "block" } };
  globalThis.document = { getElementById: (id) => (id === "spatialCanvas" ? canvas : null) };
  assert.equal(mountAuthSpatialScene(), null);
  assert.equal(canvas.style.display, "none");
  globalThis.document = { getElementById: () => null };
  assert.equal(mountAuthSpatialScene(), null);
  globalThis.document = origDoc;
});
