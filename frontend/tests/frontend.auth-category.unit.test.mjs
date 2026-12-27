/**
 * @module tests/frontend.auth-category.unit
 * @description Unit tests for auth form validation, category matching/deduplication utilities, and smart-pulse relative-date parsing regressions.
 * Run with: node --test frontend/tests/frontend.auth-category.unit.test.mjs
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
    const depUrl = await toDataUrl(path.resolve(dir, m[2]));
    src = src.replace(m[0], `${m[1]}${depUrl}${m[3]}`);
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}

async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const { initStrictAuthValidation } = await loadBrowserEsm("pages/auth/auth-validation.js");
const {
  dedupeCategories,
  normCatLabel,
  expandCategoryCandidates,
  matchCategoryOption
} = await loadBrowserEsm("core/category-utils.js");
const { parseNaturalExpense } = await loadBrowserEsm("components/ledger/smart-pulse-parser.js");

function localIso(daysOffset = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function makeClassList() {
  const set = new Set();
  return {
    toggle(name, force) {
      if (force === undefined) set.has(name) ? set.delete(name) : set.add(name);
      else if (force) set.add(name);
      else set.delete(name);
    },
    contains: (name) => set.has(name)
  };
}

function makeInput(id, value = "") {
  const attrs = new Map();
  const listeners = new Map();
  const hints = [];
  const field = {
    querySelector: (sel) => (sel === ".auth-hint" ? hints[0] || null : null),
    appendChild: (node) => hints.push(node)
  };
  const el = {
    id,
    value,
    dataset: {},
    style: {},
    focused: false,
    classList: makeClassList(),
    closest: (sel) => (sel === ".field" ? field : null),
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) || null,
    removeAttribute: (k) => attrs.delete(k),
    focus() { el.focused = true; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, evt = {}) {
      for (const fn of listeners.get(type) || []) fn(evt);
    },
    getHint: () => hints[0] || null
  };
  return el;
}

function makeForm(id, elementsById) {
  const listeners = new Map();
  const attrs = new Map();
  const btn = { disabled: true };
  return {
    id,
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) || null,
    querySelector: (sel) => (sel === 'button[type="submit"]' ? btn : null),
    querySelectorAll: () => [],
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    submit() {
      const evt = { defaultPrevented: false, stopped: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
      for (const fn of listeners.get("submit") || []) fn(evt);
      return evt;
    },
    btn,
    elementsById
  };
}

function withMockDocument(byId, fn) {
  const prevDoc = globalThis.document;
  globalThis.document = {
    getElementById: (id) => byId[id] || null,
    querySelector: () => null,
    createElement: () => ({ id: "", className: "", textContent: "", style: { cssText: "" } })
  };
  try {
    return fn();
  } finally {
    globalThis.document = prevDoc;
  }
}

test("auth-validation blocks invalid login submit and passes valid credentials", () => {
  const errors = [];
  const email = makeInput("loginEmail", "ab");
  const pw = makeInput("loginPassword", "short");
  const form = makeForm("loginForm", { loginEmail: email, loginPassword: pw });
  withMockDocument({ loginForm: form, loginEmail: email, loginPassword: pw }, () => {
    initStrictAuthValidation({ toast: { error: (m) => errors.push(m) } });
    assert.equal(form.getAttribute("novalidate"), "novalidate");
    assert.equal(form.btn.disabled, false);

    const bad = form.submit();
    assert.equal(bad.defaultPrevented, true);
    assert.equal(bad.stopped, true);
    assert.equal(email.getAttribute("aria-invalid"), "true");
    assert.equal(email.focused, true);
    assert.match(errors[0], /email or username/i);

    email.value = "dev@example.com";
    pw.value = "strongpass1";
    const ok = form.submit();
    assert.equal(ok.defaultPrevented, false);
    assert.equal(email.getAttribute("aria-invalid"), "false");
    assert.equal(pw.classList.contains("is-valid"), true);
  });
});

test("auth-validation enforces register constraints and OTP email check", () => {
  const errors = [];
  const name = makeInput("regName", "Yogesh");
  const user = makeInput("regUsername", "yoge.dev");
  const email = makeInput("regEmail", "bad email@example.com");
  const pw = makeInput("regPassword", "secure1234");
  const pin = makeInput("regPin", "12345");
  const cur = makeInput("regCurrency", "INR");
  const otpBtn = makeInput("sendOtpBtn");
  const form = makeForm("registerForm", {});
  const byId = {
    registerForm: form, regName: name, regUsername: user, regEmail: email,
    regPassword: pw, regPin: pin, regCurrency: cur, sendOtpBtn: otpBtn
  };
  withMockDocument(byId, () => {
    initStrictAuthValidation({ toast: { error: (m) => errors.push(m) } });
    let prevented = false;
    otpBtn.dispatch("click", { preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
    assert.equal(prevented, true);
    assert.match(errors[0], /valid email/i);

    email.value = "yoge@example.com";
    const badPin = form.submit();
    assert.equal(badPin.defaultPrevented, true);
    assert.match(errors[1], /6 digits/i);

    pin.value = "";
    assert.equal(form.submit().defaultPrevented, false);
  });
});

test("auth-validation checks reset form OTP/PIN and new password length", () => {
  const errors = [];
  const email = makeInput("fpEmail", "yoge@example.com");
  const otp = makeInput("fpOtp", "");
  const pin = makeInput("fpPin", "");
  const newPw = makeInput("fpNewPassword", "1234567");
  const form = makeForm("resetForm", {});
  const byId = {
    resetForm: form, stepReq: {}, fpEmail: email, fpOtp: otp, fpPin: pin, fpNewPassword: newPw
  };
  withMockDocument(byId, () => {
    initStrictAuthValidation({ toast: { error: (m) => errors.push(m) } });
    assert.equal(form.submit().defaultPrevented, true);
    assert.match(errors[0], /PIN or email OTP/i);

    otp.value = "4829";
    assert.equal(form.submit().defaultPrevented, true);
    assert.match(errors[1], /at least 8 characters/i);

    newPw.value = "newstrongpass";
    assert.equal(form.submit().defaultPrevented, false);
  });
});

test("category-utils normalizes labels, expands aliases, dedupes, and matches options", () => {
  assert.equal(normCatLabel("food_dining & snacks-1"), "FOOD DINING SNACKS 1");
  const expanded = expandCategoryCandidates(["", "food_dining", "custom"]);
  assert.equal(expanded.includes("FOOD & DINING"), true);
  assert.equal(expanded.includes("GROCERIES"), true);
  assert.equal(expanded.includes("custom"), true);

  const deduped = dedupeCategories([
    { id: 1, name: "FOOD" },
    { id: 2, name: "Food & Dining" },
    { id: 3, name: "" }
  ]);
  assert.equal(deduped.length, 1);

  const options = [
    { value: "1", textContent: "Food & Dining", dataset: { name: "food_dining" } },
    { value: "2", textContent: "Transportation", dataset: { name: "transportation" } },
    { value: "3", textContent: "Other Misc", dataset: { name: "other" } }
  ];
  assert.equal(matchCategoryOption([], ["food"]), null);
  assert.equal(matchCategoryOption(options, ["food_dining"]).value, "1");
  assert.equal(matchCategoryOption(options, ["misc"]).value, "3");
  assert.equal(matchCategoryOption(options, ["nonexistent"]), null);
});

test("parseNaturalExpense skips relative N days ago tokens when finding amounts", () => {
  const categories = [{ id: 2, name: "Transport" }];
  assert.equal(parseNaturalExpense("Uber 2 days ago", categories), null);
  const ride = parseNaturalExpense("Uber 2 days ago ₹250", categories);
  assert.equal(ride.amount, 250);
  assert.equal(ride.expenseDate, localIso(-2));
  assert.equal(ride.categoryId, 2);
});
