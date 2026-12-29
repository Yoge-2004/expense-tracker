/**
 * @module tests/frontend.batch15-smart-auth-plugins-ai.unit
 * @description Unit tests for initSmartModals, auth-ui-polish,
 * initDashboardPlugins, and initExpenseAutoCategory.
 * Run with: node --test frontend/tests/frontend.batch15-smart-auth-plugins-ai.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const STUBS = {
  "smart-modal-parser.js": `
    export function isoOffset(d) { return "offset:" + d; }
    export function mountProgressiveDisclosure() { globalThis.__SM_DISC = true; }
    export function mountSmartExpenseParser() { globalThis.__SM_PARSE = true; }
    export function setInputVal(el, v) { if (el) { el.value = String(v); el.dispatchEvent({ type: "change" }); } }
  `,
  "ai-insights-plugin.js": `export function initAiInsightsEnricher(d) { (globalThis.__PLUGINS ||= []).push(["aiInsights", Boolean(d.finance)]); }`,
  "notifications-plugin.js": `export function initLiveNotifications() { (globalThis.__PLUGINS ||= []).push(["notifs"]); return { tag: "notifs" }; }`,
  "expense-crud-plugin.js": `export function initExpenseCrud() { (globalThis.__PLUGINS ||= []).push(["expCrud"]); return { openNewExpense: () => "newExp" }; }`,
  "dashboard-chrome-plugin.js": `export function initDashboardChrome() { (globalThis.__PLUGINS ||= []).push(["chrome"]); return { toggleStealth: () => "stealth" }; }`,
  "import-template-plugin.js": `export function mountImportTemplateButton() { (globalThis.__PLUGINS ||= []).push(["importTpl"]); }`,
  "reports-plugin.js": `export function initReportsAndTransfers() { (globalThis.__PLUGINS ||= []).push(["reports"]); }`,
  "profile-security-plugin.js": `export function initProfileSecurity() { (globalThis.__PLUGINS ||= []).push(["profileSec"]); }`,
  "subscriptions-categories-plugin.js": `export function initSubscriptionsAndCategories() { (globalThis.__PLUGINS ||= []).push(["subsCats"]); return { tag: "subs" }; }`,
  "planning-crud-plugin.js": `export function initPlanningCrud() { (globalThis.__PLUGINS ||= []).push(["planning"]); }`,
  "command-palette.js": `export class CommandPalette { constructor(modal, cmds) { this.modal = modal; this.cmds = cmds; } }`,
  "report-viewer.js": `export function openReportPreview() {}`,
  "dialog.js": `export function uiPrompt() {} export function uiConfirm() {}`,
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

const { initSmartModals } = await loadBrowserEsm("ui/smart-modals.js");
const authPolish = await loadBrowserEsm("pages/auth/auth-ui-polish.js");
const { initDashboardPlugins } = await loadBrowserEsm("pages/dashboard/dashboard-plugins-init.js");
const { initExpenseAutoCategory } = await loadBrowserEsm("features/ledger/expense-ai-plugin.js");

function makeEl(tag = "div") {
  const attrs = new Map(), listeners = new Map(), classes = new Set();
  return {
    tag, id: "", className: "", type: "", value: "", textContent: "", innerHTML: "", disabled: false,
    dataset: {}, style: {}, children: [], options: [],
    setAttribute(k, v) { attrs.set(k, String(v)); }, getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); }, appendChild(c) { this.children.push(c); return c; },
    append(...cs) { this.children.push(...cs); }, insertBefore(c) { c.parentNode = this; this.children.unshift(c); },
    replaceChildren() { this.children = []; this.innerHTML = ""; },
    closest(s) { return this._closest?.(s) || null; },
    querySelector(s) { return this._q?.(s) || null; },
    querySelectorAll(s) { return this._qa?.(s) || []; },
    addEventListener(e, fn) { (listeners.get(e) || (listeners.set(e, []), listeners.get(e))).push(fn); },
    emit(e, ev) { (listeners.get(e) || []).forEach((fn) => fn(ev)); },
    dispatchEvent(ev) { this.emit(ev.type, ev); },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      toggle(c, on) { const n = on === undefined ? !classes.has(c) : Boolean(on); if (n) classes.add(c); else classes.delete(c); return n; },
      contains(c) { return classes.has(c); },
    },
  };
}

test("initSmartModals: mounts amount/date/source chips and segmented toggles", () => {
  const origDoc = globalThis.document, origMO = globalThis.MutationObserver;
  const fields = {};
  const ids = {};
  const makeFieldEl = (id, tag = "input") => {
    const f = makeEl("div"); fields[id] = f;
    const el = makeEl(tag); el._closest = (s) => (s === ".field" ? f : null);
    ids[id] = el; return el;
  };
  ["expAmount", "expDate", "expCategory", "incSource", "incKind", "expRecurring"].forEach((id) => makeFieldEl(id));
  ids.expCategory.options = [{ value: "1", textContent: "Food" }];
  ids.expCategory.value = "1";
  ids.expRecurring.options = [{ value: "false", textContent: "No" }, { value: "true", textContent: "Yes" }];
  ids.expRecurring.value = "false";
  globalThis.MutationObserver = class { observe() {} };
  globalThis.document = { getElementById: (id) => ids[id] || null, createElement: (t) => makeEl(t) };

  initSmartModals();
  assert.equal(globalThis.__SM_PARSE, true);
  assert.equal(globalThis.__SM_DISC, true);
  // Click +500 chip on expAmount
  fields.expAmount.children[0].emit("click", { target: { closest: () => ({ dataset: { amt: "500" } }) } });
  assert.equal(ids.expAmount.value, "500");
  // Click clear chip
  fields.expAmount.children[0].emit("click", { target: { closest: () => ({ dataset: { amt: "clear" } }) } });
  assert.equal(ids.expAmount.value, "");
  // Click -1 day chip on expDate
  fields.expDate.children[0].emit("click", { target: { closest: () => ({ dataset: { days: "-1" } }) } });
  assert.equal(ids.expDate.value, "offset:-1");
  // Click Safekeeping source chip on incSource -> sets incKind=CUSTODY
  fields.incSource.children[0].emit("click", { target: { closest: () => ({ dataset: { src: "Safekeeping" } }) } });
  assert.equal(ids.incSource.value, "Safekeeping");
  assert.equal(ids.incKind.value, "CUSTODY");
  // Click segmented toggle true
  fields.expRecurring.children[0].emit("click", { target: { closest: () => ({ dataset: { val: "true" } }) } });
  assert.equal(ids.expRecurring.value, "true");
  globalThis.document = origDoc; globalThis.MutationObserver = origMO;
});

test("auth-ui-polish: manages spinner/busy buttons, password toggle & strength, email config, and username assist", async () => {
  const origDoc = globalThis.document, origWin = globalThis.window, origFetch = globalThis.fetch, origSI = globalThis.setInterval, origST = globalThis.setTimeout, origEv = globalThis.Event;
  const head = makeEl("head");
  const pwParent = makeEl("div");
  const pwInp = makeEl("input"); pwInp.type = "password"; pwInp.id = "regPass"; pwInp.parentNode = pwParent; pwParent.insertBefore = (c) => { c.parentNode = pwParent; pwParent.children.unshift(c); };
  const otpBtn = makeEl("button"); otpBtn.textContent = "Send OTP";
  const regOtpField = makeEl("div");
  const regOtp = makeEl("input"); regOtp._closest = () => regOtpField;
  const regName = makeEl("input"); const regUser = makeEl("input"); const userField = makeEl("div");
  regUser._closest = () => userField;
  const createdBtns = [];
  globalThis.window = { location: { origin: "http://localhost:8080", protocol: "http:", hostname: "localhost", port: "8080" } };
  globalThis.Event = class { constructor(t) { this.type = t; } };
  globalThis.setInterval = () => 1;
  globalThis.setTimeout = (fn) => { queueMicrotask(fn); return 1; };
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () => (String(url).includes("suggest-usernames") ? { suggestions: ["yoge_01"] } : { emailVerificationEnabled: false }),
  });
  globalThis.document = {
    head,
    getElementById: (id) => ({ registerForm: makeEl(), regOtp, regName, regUsername: regUser, sendOtpBtn: otpBtn }[id] || null),
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes("password") ? [pwInp] : s.includes("sendOtpBtn") ? [otpBtn] : []),
    createElement: (tag) => {
      const el = makeEl(tag);
      if (tag === "button") createdBtns.push(el);
      if (tag === "div") el._qa = () => [makeEl("span"), makeEl("span"), makeEl("span"), makeEl("span")];
      return el;
    },
  };

  authPolish.ensureSpinnerKeyframes();
  assert.equal(head.children.length, 1);
  const btn = makeEl("button"); btn.innerHTML = "Sign In";
  authPolish.setBtnBusy(btn, true, "Signing in");
  assert.equal(btn.disabled, true);
  assert.match(btn.innerHTML, /Signing in/);
  authPolish.setBtnBusy(btn, false);
  assert.equal(btn.innerHTML, "Sign In");

  authPolish.initAuthPolish();
  createdBtns[0].emit("click", {});
  assert.equal(pwInp.type, "text");
  pwInp.value = "Abcdef1!";
  pwInp.emit("input", {});
  assert.equal(pwParent.children[2].textContent, "Vault-Grade");
  otpBtn.emit("click", {});
  assert.equal(otpBtn.disabled, true);

  await authPolish.initAuthEmailConfig();
  assert.equal(globalThis.window.__EMAIL_OTP_ENABLED__, false);
  assert.equal(regOtpField.style.display, "none");

  authPolish.initUsernameAssist();
  regName.value = "Yoge";
  regName.emit("input", {});
  await new Promise((r) => origST(r, 0));
  assert.match(userField.children[0].innerHTML, /yoge_01/);
  globalThis.document = origDoc; globalThis.window = origWin; globalThis.fetch = origFetch; globalThis.setInterval = origSI; globalThis.setTimeout = origST; globalThis.Event = origEv;
});

test("initDashboardPlugins: registers all feature plugins and builds CommandPalette", () => {
  const origDoc = globalThis.document;
  globalThis.document = { getElementById: () => null };
  globalThis.__PLUGINS = [];
  const opened = [];
  const res = initDashboardPlugins({
    auth: {}, finance: {}, bus: {}, session: { currency: "USD" }, theme: { toggleMode() {} },
    modal: { open: (id) => opened.push(id) }, toast: {}, soundFx: {}, ring3D: {}, charts: {},
    mlSuite: { checkHealth() {}, isOnline: true },
    getSnapshot: () => ({}), setFieldValue() {}, resetIncomeModal() {},
    renderNotificationsListDom() {}, burstConfetti() {}, renderAll() {}, refreshData() {},
  });
  assert.equal(globalThis.__PLUGINS.length, 9);
  assert.equal(res.commandPalette.cmds.length, 11);
  res.commandPalette.cmds.find((c) => c.id === "new-inc").run();
  assert.deepEqual(opened, ["incomeModal"]);
  assert.equal(res.notificationsPlugin.tag, "notifs");
  assert.equal(res.subsCatsPlugin.tag, "subs");
  globalThis.document = origDoc;
});

test("initExpenseAutoCategory: applies keyword and ML predictions, shows duplicate badge, and resets", async () => {
  const origDoc = globalThis.document, origST = globalThis.setTimeout, origEv = globalThis.Event;
  const form = makeEl("form"), descInp = makeEl("input"), catSel = makeEl("select"), fieldWrap = makeEl("div");
  descInp._closest = () => fieldWrap;
  catSel.options = [{ value: "1", textContent: "Food" }, { value: "2", textContent: "Travel" }];
  catSel.value = "2";
  const badge = makeEl("div"), bar = makeEl("div");
  const origDocST = globalThis.clearTimeout; globalThis.clearTimeout = () => {};
  globalThis.Event = class { constructor(t) { this.type = t; } };
  globalThis.setTimeout = (fn) => { queueMicrotask(fn); return 1; };
  globalThis.document = {
    getElementById: (id) => ({ expenseForm: form, expDesc: descInp, expCategory: catSel, autoCatBadge: badge, expAiAssistBar: bar }[id] || null),
  };
  const busHandlers = {};
  const api = initExpenseAutoCategory({
    finance: {
      mlClassify: async () => ({ predictedCategory: "FOOD", confidence: 0.92 }),
      mlCheckDuplicates: async () => ({ matches: [{ similarity: 0.85 }] }),
    },
    bus: { on: (e, fn) => { busHandlers[e] = fn; } },
    toast: { show() {} },
    getSnapshot: () => ({ expenses: [{ description: "Swiggy lunch" }] }),
    esc: (s) => String(s),
  });
  descInp.value = "Swiggy lunch";
  descInp.emit("input", {});
  await new Promise((r) => origST(r, 0));
  assert.equal(catSel.value, "1");
  assert.match(badge.textContent, /Food/);
  assert.match(bar.innerHTML, /92%/);
  assert.match(bar.innerHTML, /Possible duplicate/);
  assert.equal(api.getLastPrediction().cat, "FOOD");

  busHandlers["expense:ai:reset"]();
  assert.equal(api.getLastPrediction(), null);
  assert.equal(badge.textContent, "");
  globalThis.document = origDoc; globalThis.setTimeout = origST; globalThis.clearTimeout = origDocST; globalThis.Event = origEv;
});
