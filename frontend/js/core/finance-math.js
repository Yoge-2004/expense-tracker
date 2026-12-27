/**
 * @module core/finance-math
 * @description Shared Cashflow & Recurring Normalization Math Mirrors backend IncomeRules.java and mobile utils/moneyFlow.ts + subscriptionPlan.ts so Web KPIs, Monthly Cash Flow, Insights, Slicers & 3D Charts always agree.
 * @exports amountOf
 * @exports toMonthlyRate
 * @exports kindOfIncome
 * @exports effectiveMonth
 * @exports isEarnedIncome
 * @exports isCustodyIncome
 * @exports custodyTotal
 * @exports earnedTotal
 * @exports reimbursedTotal
 * @exports netSpent
 * @exports isRecurringFlag
 * @exports resolveRecurringList
 * @exports recurringMonthlyTotal
 * @exports parseIsoDay
 * @exports computeDailyBurnRate
 */
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function amountOf(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * Normalizes a recurring transaction amount into its equivalent monthly cash-flow rate.
 *
 * @param {number|string} amount - Per-occurrence transaction amount.
 * @param {string} frequency - Recurrence cadence (`DAILY`, `WEEKLY`, `BIWEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`, or `CUSTOM`).
 * @param {number} [intervalDays] - Custom interval in days when `frequency` is `"CUSTOM"`.
 * @returns {number} Equivalent monthly amount.
 */
export function toMonthlyRate(amount, frequency, intervalDays) {
  const safeAmt = amountOf(amount);
  const freq = String(frequency || "MONTHLY").toUpperCase();
  if (freq === "DAILY") return safeAmt * 30;
  if (freq === "WEEKLY") return safeAmt * 4.33;
  if (freq === "BI_WEEKLY" || freq === "BIWEEKLY") return safeAmt * 2.16;
  if (freq === "QUARTERLY") return safeAmt / 3;
  if (freq === "SEMI_ANNUALLY" || freq === "SEMIANNUALLY") return safeAmt / 6;
  if (freq === "YEARLY") return safeAmt / 12;
  if (freq === "CUSTOM" && Number(intervalDays) > 0) return (safeAmt / Number(intervalDays)) * 30;
  return safeAmt;
}

/**
 * Resolves the normalized income kind (`EARNED`, `REIMBURSEMENT`, `CUSTODY`, etc.) for an income record.
 *
 * @param {object|null|undefined} income - Income DTO or plain object.
 * @returns {string} Uppercase canonical income kind string.
 */
export function kindOfIncome(income) {
  const raw = String(income?.kind || "").trim().toUpperCase();
  if (raw === "NON_ACCOUNTABLE" || raw === "NON-ACCOUNTABLE" || raw === "SAFEKEEPING") {
    return "CUSTODY";
  }
  if (raw === "SALARY" || raw === "OTHER" || raw === "REIMBURSEMENT" || raw === "CUSTODY" || raw === "BORROWED" || raw === "SETTLEMENT") {
    return raw;
  }
  return /salary/i.test(income?.source || "") ? "SALARY" : "OTHER";
}

/**
 * Extracts the `YYYY-MM` accounting month for an income record, honoring explicit salary/effective month overrides.
 *
 * @param {object|null|undefined} income - Income record containing `effectiveMonth`, `date`, or `receivedDate`.
 * @returns {string} Seven-character `YYYY-MM` month key, or an empty string if unavailable.
 */
export function effectiveMonth(income) {
  const stored = String(income?.countsTowardMonth || "").trim();
  if (MONTH_RE.test(stored)) return stored;
  const iso = parseIsoDay(income?.incomeDate || income?.date).slice(0, 7);
  return MONTH_RE.test(iso) ? iso : "";
}

/**
 * Returns `true` when an income entry represents true earned income (excluding reimbursements and custody transfers).
 *
 * @param {object|null|undefined} income - Income record to classify.
 * @returns {boolean} Whether the entry counts toward earned income.
 */
export function isEarnedIncome(income) {
  const k = kindOfIncome(income);
  return k === "SALARY" || k === "OTHER";
}

/**
 * Returns `true` when an income entry represents third-party custody/pass-through funds rather than personal earnings.
 *
 * @param {object|null|undefined} income - Income record to classify.
 * @returns {boolean} Whether the entry is classified as custody funds.
 */
export function isCustodyIncome(income) {
  return kindOfIncome(income) === "CUSTODY";
}

/**
 * Sums all custody/pass-through income entries in a list.
 *
 * @param {Array<object>} [incomes=[]] - Income records.
 * @returns {number} Total custody amount.
 */
export function custodyTotal(incomes = []) {
  return incomes.filter(isCustodyIncome).reduce((s, x) => s + amountOf(x.amount), 0);
}

/**
 * Sums all earned income entries, excluding reimbursements and custody funds.
 *
 * @param {Array<object>} [incomes=[]] - Income records.
 * @returns {number} Total earned income.
 */
export function earnedTotal(incomes = []) {
  return incomes.filter(isEarnedIncome).reduce((s, x) => s + amountOf(x.amount), 0);
}

/**
 * Sums all reimbursement income entries that offset gross expenses.
 *
 * @param {Array<object>} [incomes=[]] - Income records.
 * @returns {number} Total reimbursed amount.
 */
export function reimbursedTotal(incomes = []) {
  return incomes.filter(x => kindOfIncome(x) === "REIMBURSEMENT").reduce((s, x) => s + amountOf(x.amount), 0);
}

/**
 * Computes net personal spending as gross expenses minus matching reimbursement inflows (floored at zero).
 *
 * @param {Array<object>} [expenses=[]] - Expense records.
 * @param {Array<object>} [incomes=[]] - Income records (used to subtract reimbursements).
 * @returns {number} Net spend amount.
 */
export function netSpent(expenses = [], incomes = []) {
  const gross = expenses.reduce((s, x) => s + amountOf(x.amount), 0);
  return Math.max(0, gross - reimbursedTotal(incomes));
}

/**
 * Checks whether an expense or subscription record is flagged as recurring.
 *
 * @param {object|null|undefined} item - Transaction or recurring-rule record.
 * @returns {boolean} `true` if the item is recurring.
 */
export function isRecurringFlag(item) {
  return Boolean(item && (item.recurring || item.isRecurring));
}

/**
 * Resolves the canonical list of active recurring commitments, falling back to recurring-flagged expenses when needed.
 *
 * @param {Array<object>} [recurring=[]] - Explicit recurring expense rules from the API.
 * @param {Array<object>} [expenses=[]] - Raw expense records used as fallback.
 * @returns {Array<object>} Unified recurring commitment list.
 */
export function resolveRecurringList(recurring = [], expenses = []) {
  return recurring.length ? recurring : expenses.filter(isRecurringFlag);
}

/**
 * Calculates total normalized monthly spend across all active recurring commitments.
 *
 * @param {Array<object>} [recurring=[]] - Explicit recurring rules.
 * @param {Array<object>} [expenses=[]] - Fallback expense list.
 * @returns {number} Aggregate monthly recurring outlay.
 */
export function recurringMonthlyTotal(recurring = [], expenses = []) {
  return resolveRecurringList(recurring, expenses)
    .reduce((s, x) => s + toMonthlyRate(x.amount, x.frequency, x.intervalDays), 0);
}

/**
 * Normalizes an ISO-8601 date string or `[year, month, day]` tuple into a `YYYY-MM-DD` string.
 *
 * @param {string|number[]|null|undefined} raw - Date string or `[year, month, day]` array.
 * @returns {string} Normalized `YYYY-MM-DD` string, or `""` if invalid.
 */
export function parseIsoDay(raw) {
  if (Array.isArray(raw) && raw.length >= 3) {
    const [y, m, d] = raw;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  const s = String(raw || "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

/**
 * Computes average daily spend over the elapsed days of the active expense period.
 *
 * @param {Array<object>} [expenses=[]] - Filtered expense records.
 * @param {number} [totalOut=0] - Pre-summed total outflow for the period.
 * @param {Date} [today=new Date()] - Reference date used to bound elapsed days.
 * @returns {number} Average daily burn rate.
 */
export function computeDailyBurnRate(expenses = [], totalOut = 0, today = new Date()) {
  if (!(totalOut > 0) || !expenses.length) return 0;
  let minMs = Infinity;
  let maxMs = -Infinity;
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  for (const x of expenses) {
    const iso = parseIsoDay(x.expenseDate || x.date);
    if (!iso) continue;
    const ms = new Date(`${iso}T00:00:00`).getTime();
    if (Number.isNaN(ms)) continue;
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
  }
  if (!Number.isFinite(minMs)) {
    return totalOut / Math.max(1, today.getDate());
  }
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).getTime();
  const refEnd = Math.max(todayMidnight, maxMs);
  const spanDays = minMs >= monthStart
    ? Math.max(1, today.getDate())
    : Math.max(1, Math.min(730, Math.round((refEnd - minMs) / 86400000) + 1));
  return totalOut / spanDays;
}
