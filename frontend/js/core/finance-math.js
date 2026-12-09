/* ==========================================================================
   core/finance-math.js — Shared Cashflow & Recurring Normalization Math
   Mirrors backend IncomeRules.java and mobile utils/moneyFlow.ts + subscriptionPlan.ts
   so Web KPIs, Monthly Cash Flow, Insights, Slicers & 3D Charts always agree.
   ========================================================================== */

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function amountOf(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function toMonthlyRate(amount, frequency, intervalDays) {
  const safeAmt = amountOf(amount);
  const freq = String(frequency || "MONTHLY").toUpperCase();
  if (freq === "DAILY") return safeAmt * 30;
  if (freq === "WEEKLY") return safeAmt * 4.33;
  if (freq === "BI_WEEKLY" || freq === "BIWEEKLY") return safeAmt * 2.16;
  if (freq === "YEARLY") return safeAmt / 12;
  if (freq === "CUSTOM" && Number(intervalDays) > 0) return (safeAmt / Number(intervalDays)) * 30;
  return safeAmt;
}

export function kindOfIncome(income) {
  const raw = String(income?.kind || "").toUpperCase();
  if (raw === "SALARY" || raw === "OTHER" || raw === "REIMBURSEMENT" || raw === "BORROWED" || raw === "SETTLEMENT") {
    return raw;
  }
  return /salary/i.test(income?.source || "") ? "SALARY" : "OTHER";
}

export function effectiveMonth(income) {
  const stored = String(income?.countsTowardMonth || "").trim();
  if (MONTH_RE.test(stored)) return stored;
  const iso = String(income?.incomeDate || income?.date || "").slice(0, 7);
  return MONTH_RE.test(iso) ? iso : "";
}

export function isEarnedIncome(income) {
  const k = kindOfIncome(income);
  return k !== "REIMBURSEMENT" && k !== "BORROWED" && k !== "SETTLEMENT";
}

export function earnedTotal(incomes = []) {
  return incomes.filter(isEarnedIncome).reduce((s, x) => s + amountOf(x.amount), 0);
}

export function reimbursedTotal(incomes = []) {
  return incomes.filter(x => kindOfIncome(x) === "REIMBURSEMENT").reduce((s, x) => s + amountOf(x.amount), 0);
}

export function netSpent(expenses = [], incomes = []) {
  const gross = expenses.reduce((s, x) => s + amountOf(x.amount), 0);
  return Math.max(0, gross - reimbursedTotal(incomes));
}

export function isRecurringFlag(item) {
  return Boolean(item && (item.recurring || item.isRecurring));
}

export function resolveRecurringList(recurring = [], expenses = []) {
  return recurring.length ? recurring : expenses.filter(isRecurringFlag);
}

export function recurringMonthlyTotal(recurring = [], expenses = []) {
  return resolveRecurringList(recurring, expenses)
    .reduce((s, x) => s + toMonthlyRate(x.amount, x.frequency, x.intervalDays), 0);
}
