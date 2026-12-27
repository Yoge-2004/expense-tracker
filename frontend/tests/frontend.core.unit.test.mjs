/**
 * @module tests/frontend.core.unit
 * @description Deep unit tests for core web frontend math, formatting, WebAuthn, EventBus, and natural-language expense parsing modules.
 * Run with: node --test frontend/tests/frontend.core.unit.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");

async function loadBrowserEsm(relPath) {
  const src = fs.readFileSync(path.resolve(FE_JS, relPath), "utf8");
  return import(`data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`);
}

const {
  amountOf,
  toMonthlyRate,
  kindOfIncome,
  effectiveMonth,
  isEarnedIncome,
  isCustodyIncome,
  custodyTotal,
  earnedTotal,
  reimbursedTotal,
  netSpent,
  isRecurringFlag,
  resolveRecurringList,
  recurringMonthlyTotal,
  parseIsoDay,
  computeDailyBurnRate
} = await loadBrowserEsm("core/finance-math.js");
const {
  formatMoney,
  formatDate,
  esc,
  todayISO,
  b64uToBytes,
  bytesToB64u,
  parseWebAuthnOptions,
  serializeWebAuthnAssertion
} = await loadBrowserEsm("core/formatters.js");
const { EventBus } = await loadBrowserEsm("core/event-bus.js");
const { parseNaturalExpense } = await loadBrowserEsm("components/ledger/smart-pulse-parser.js");

function localIso(daysOffset = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + daysOffset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

test("amountOf clamps invalid and negative values to zero", () => {
  assert.equal(amountOf(42.5), 42.5);
  assert.equal(amountOf("199.99"), 199.99);
  assert.equal(amountOf(-50), 0);
  assert.equal(amountOf(NaN), 0);
  assert.equal(amountOf(Infinity), 0);
  assert.equal(amountOf("not-a-number"), 0);
});

test("toMonthlyRate normalizes every supported recurrence frequency", () => {
  assert.equal(toMonthlyRate(100, "DAILY"), 3000);
  assert.equal(toMonthlyRate(100, "WEEKLY"), 433);
  assert.equal(toMonthlyRate(100, "BI_WEEKLY"), 216);
  assert.equal(toMonthlyRate(100, "BIWEEKLY"), 216);
  assert.equal(toMonthlyRate(300, "QUARTERLY"), 100);
  assert.equal(toMonthlyRate(600, "SEMI_ANNUALLY"), 100);
  assert.equal(toMonthlyRate(600, "SEMIANNUALLY"), 100);
  assert.equal(toMonthlyRate(1200, "YEARLY"), 100);
  assert.equal(toMonthlyRate(150, "CUSTOM", 15), 300);
  assert.equal(toMonthlyRate(150, "CUSTOM", 0), 150);
  assert.equal(toMonthlyRate(500, "MONTHLY"), 500);
});

test("income classification, custody, reimbursement, and netSpent rules", () => {
  assert.equal(kindOfIncome({ kind: "NON_ACCOUNTABLE" }), "CUSTODY");
  assert.equal(kindOfIncome({ kind: "safekeeping" }), "CUSTODY");
  assert.equal(kindOfIncome({ kind: "NON-ACCOUNTABLE" }), "CUSTODY");
  assert.equal(kindOfIncome({ kind: "REIMBURSEMENT" }), "REIMBURSEMENT");
  assert.equal(kindOfIncome({ source: "Monthly Salary" }), "SALARY");
  assert.equal(kindOfIncome({ source: "Gift" }), "OTHER");

  const incomes = [
    { kind: "SALARY", amount: 50000 },
    { kind: "OTHER", amount: 2500 },
    { kind: "CUSTODY", amount: 10000 },
    { kind: "REIMBURSEMENT", amount: 1200 }
  ];
  assert.equal(isEarnedIncome(incomes[0]), true);
  assert.equal(isEarnedIncome(incomes[2]), false);
  assert.equal(isCustodyIncome(incomes[2]), true);
  assert.equal(earnedTotal(incomes), 52500);
  assert.equal(custodyTotal(incomes), 10000);
  assert.equal(reimbursedTotal(incomes), 1200);
  assert.equal(netSpent([{ amount: 3000 }, { amount: 500 }], incomes), 2300);
  assert.equal(netSpent([{ amount: 400 }], incomes), 0);
});

test("effectiveMonth and parseIsoDay handle arrays, strings, and overrides", () => {
  assert.equal(parseIsoDay([2026, 4, 7]), "2026-04-07");
  assert.equal(parseIsoDay("2026-12-27T18:30:00Z"), "2026-12-27");
  assert.equal(parseIsoDay("bad-date"), "");
  assert.equal(effectiveMonth({ countsTowardMonth: "2026-11", incomeDate: "2026-10-31" }), "2026-11");
  assert.equal(effectiveMonth({ countsTowardMonth: "invalid", date: [2026, 9, 5] }), "2026-09");
  assert.equal(effectiveMonth({}), "");
});

test("recurring list resolution and monthly total fallback", () => {
  assert.equal(isRecurringFlag({ recurring: true }), true);
  assert.equal(isRecurringFlag({ isRecurring: true }), true);
  assert.equal(isRecurringFlag(null), false);

  const expenses = [
    { amount: 100, frequency: "MONTHLY", recurring: true },
    { amount: 50, isRecurring: false }
  ];
  assert.equal(resolveRecurringList([], expenses).length, 1);
  assert.equal(recurringMonthlyTotal([], expenses), 100);
  assert.equal(recurringMonthlyTotal([{ amount: 1200, frequency: "YEARLY" }], expenses), 100);
});

test("computeDailyBurnRate handles empty, current-month, multi-month, and 730-day cap", () => {
  const today = new Date(2026, 11, 20);
  assert.equal(computeDailyBurnRate([], 500, today), 0);
  assert.equal(computeDailyBurnRate([{ expenseDate: "2026-12-05" }], 0, today), 0);
  assert.equal(computeDailyBurnRate([{ expenseDate: "invalid" }], 200, today), 10);
  assert.equal(computeDailyBurnRate([{ expenseDate: "2026-12-10" }], 2000, today), 100);
  assert.equal(computeDailyBurnRate([{ expenseDate: "2026-11-21" }], 300, today), 10);
  assert.equal(computeDailyBurnRate([{ expenseDate: "2020-01-01" }], 730, today), 1);
});

test("formatMoney formats INR, USD, negatives, unknown currencies, and NaN", () => {
  assert.equal(formatMoney(123456.78, "INR"), "₹1,23,456.78");
  assert.equal(formatMoney(-25000, "INR"), "-₹25,000.00");
  assert.equal(formatMoney(99.5, "USD"), "$99.50");
  assert.equal(formatMoney(10, "CHF"), "CHF 10.00");
  assert.equal(formatMoney(NaN, "INR"), "₹0.00");
});

test("formatDate, esc, and todayISO neutralize XSS and handle edge inputs", () => {
  assert.equal(formatDate(""), "");
  assert.equal(formatDate("not-a-date"), "not-a-date");
  assert.match(formatDate([2026, 12, 27]), /27 Dec 2026/);
  assert.equal(
    esc(`<script>alert("x&'y")</script>`),
    "&lt;script&gt;alert(&quot;x&amp;&#39;y&quot;)&lt;/script&gt;"
  );
  assert.equal(esc(null), "");
  assert.match(todayISO(), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(todayISO(), localIso(0));
});

test("WebAuthn Base64URL helpers, option parsing, and assertion serialization", () => {
  const sample = new Uint8Array([0xfb, 0xff, 0xfe, 0x00, 0x12, 0x34]);
  const encoded = bytesToB64u(sample);
  assert.equal(encoded.includes("+"), false);
  assert.equal(encoded.includes("/"), false);
  assert.equal(encoded.endsWith("="), false);
  assert.deepEqual(b64uToBytes(encoded), sample);

  assert.throws(
    () => parseWebAuthnOptions({ optionsJson: JSON.stringify({ publicKey: {} }) }),
    /challenge is missing/i
  );

  const opts = parseWebAuthnOptions({
    optionsJson: JSON.stringify({
      publicKey: {
        challenge: encoded,
        user: { id: encoded, name: "dev" },
        allowCredentials: [{ type: "public-key", id: encoded }],
        excludeCredentials: [{ type: "public-key", id: encoded }]
      }
    })
  });
  assert.deepEqual(opts.challenge, sample);
  assert.deepEqual(opts.user.id, sample);
  assert.deepEqual(opts.allowCredentials[0].id, sample);
  assert.deepEqual(opts.excludeCredentials[0].id, sample);

  const serialized = JSON.parse(serializeWebAuthnAssertion({
    id: "cred-1",
    rawId: sample.buffer,
    type: "public-key",
    response: {
      clientDataJSON: sample.buffer,
      authenticatorData: sample.buffer,
      signature: sample.buffer,
      userHandle: null
    },
    getClientExtensionResults: () => ({ appid: false })
  }));
  assert.equal(serialized.rawId, encoded);
  assert.equal(serialized.response.userHandle, null);
  assert.deepEqual(serialized.clientExtensionResults, { appid: false });
});

test("EventBus supports unsubscribe and isolates throwing listeners", () => {
  const bus = new EventBus();
  const seen = [];
  const origError = console.error;
  console.error = () => {};
  try {
    const offFirst = bus.on("ledger:updated", p => seen.push(`a:${p}`));
    bus.on("ledger:updated", () => { throw new Error("boom"); });
    bus.on("ledger:updated", p => seen.push(`c:${p}`));
    bus.emit("ledger:updated", 1);
    offFirst();
    bus.emit("ledger:updated", 2);
    bus.emit("missing:event", 3);
  } finally {
    console.error = origError;
  }
  assert.deepEqual(seen, ["a:1", "c:1", "c:2"]);
});

test("parseNaturalExpense parses amounts, dates, payment methods, recurrence, and categories", () => {
  const categories = [
    { id: 1, name: "Food & Dining" },
    { id: 2, name: "Transport" },
    { id: 9, name: "Other" }
  ];
  assert.equal(parseNaturalExpense("", categories), null);
  assert.equal(parseNaturalExpense("coffee with friends", categories), null);
  assert.equal(parseNaturalExpense("refund 0", categories), null);

  const swiggy = parseNaturalExpense("Swiggy ₹1,240.50 yesterday via gpay", categories);
  assert.equal(swiggy.amount, 1240.5);
  assert.equal(swiggy.expenseDate, localIso(-1));
  assert.equal(swiggy.paymentMethod, "UPI");
  assert.equal(swiggy.categoryId, 1);
  assert.equal(swiggy.recurring, false);
  assert.equal(swiggy.description, "Swiggy");

  const sub = parseNaturalExpense("Netflix Rs. 649 monthly card 3 days ago", categories);
  assert.equal(sub.amount, 649);
  assert.equal(sub.recurring, true);
  assert.equal(sub.paymentMethod, "CARD");
  assert.equal(sub.expenseDate, localIso(-3));
  assert.equal(sub.categoryId, 9);
  assert.equal(sub.categoryName, "ENTERTAINMENT");
});
