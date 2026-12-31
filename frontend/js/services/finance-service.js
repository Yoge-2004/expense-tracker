/**
 * @module services/finance-service
 * @description 100% Spring Boot /api/* Gateway (Strict SRP)
 * @exports canonicalCategoryKey
 * @exports FinanceService
 */
import { buildApiUrl } from "../core/api-config.js";
import { parseWebAuthnOptions, todayISO } from "../core/formatters.js";
import {
  canonicalCategoryKey,
  canonicalMlCategory,
  defaultPasskeyLabel,
  mergeAndDedupeCategories,
  serializePasskeyCredential,
} from "./finance-category-map.js";

export { canonicalCategoryKey };

export function createLatestRequestGuard() {
  let latest = 0;
  return {
    next() { return ++latest; },
    isCurrent(sequence) { return sequence === latest; },
  };
}

const RESOURCE_EFFECTS = Object.freeze({
  expense: ["expenses", "budgets", "notifications"],
  expenses: ["expenses", "budgets", "notifications"],
  "recurring-expense": ["expenses", "recurring", "budgets", "notifications"],
  recurringexpense: ["expenses", "recurring", "budgets", "notifications"],
  recurring: ["expenses", "recurring", "budgets", "notifications"],
  income: ["incomes"],
  incomes: ["incomes"],
  statement: ["expenses", "incomes", "budgets", "notifications"],
  bank: ["expenses", "incomes", "budgets", "notifications"],
  "bank-statement": ["expenses", "incomes", "budgets", "notifications"],
  loan: ["loans", "loanMetrics", "notifications"],
  loans: ["loans", "loanMetrics", "notifications"],
  budgets: ["budgets"],
  goals: ["goals"],
  categories: ["categories"],
  notifications: ["notifications"],
  loanmetrics: ["loanMetrics"],
});

export function resourcesAffectedBy(kind) {
  const key = String(kind ?? "").trim().toLowerCase();
  return RESOURCE_EFFECTS[key] ? [...RESOURCE_EFFECTS[key]] : null;
}

/**
 * High-level API façade orchestrating expenses, incomes, budgets, savings goals, loans,
 * recurring rules, ML classification, and async export/import transfer jobs.
 */
export class FinanceService {
  constructor(http, session) { this._http = http; this._session = session; }
  get uid() { return this._session.userId; }

  async loadAll(resources = null) {
    const u = this.uid;
    const list = (value) => {
      if (!Array.isArray(value)) throw new TypeError("The server returned an invalid list.");
      return value;
    };
    const sources = {
      expenses: () => this._http.get(`/api/expenses/user/${u}`),
      incomes: () => this._http.get(`/api/incomes/user/${u}`),
      budgets: () => this._http.get(`/api/expenses/budget/status/user/${u}`),
      goals: () => this._http.get(`/api/savings/goals/user/${u}`),
      loans: () => this._http.get(`/api/loans/user/${u}`),
      recurring: () => this._http.get(`/api/expenses/recurring/user/${u}`),
      categories: async () => {
        const [userResult, globalResult] = await Promise.allSettled([
          this._http.get(`/api/categories/user/${u}`),
          this._http.get("/api/categories/global"),
        ]);
        if (userResult.status === "rejected" && globalResult.status === "rejected") {
          throw userResult.reason || globalResult.reason;
        }
        const userCategories = userResult.status === "fulfilled" ? list(userResult.value) : [];
        const globalCategories = globalResult.status === "fulfilled" ? list(globalResult.value) : [];
        if (userResult.status === "rejected" || globalResult.status === "rejected") {
          const failed = [userResult, globalResult].filter((result) => result.status === "rejected");
          const error = new Error(failed.map((result) => result.reason?.message || "A category source failed.").join("; "));
          error.partialValue = mergeAndDedupeCategories(userCategories, globalCategories);
          throw error;
        }
        return mergeAndDedupeCategories(userCategories, globalCategories);
      },
      notifications: () => this._http.get(`/api/notifications/user/${u}`),
      loanMetrics: () => this._http.get(`/api/loans/metrics/user/${u}`),
    };
    const selected = resources == null ? Object.keys(sources) : [...new Set(resources)].filter((name) => sources[name]);
    const entries = await Promise.all(selected.map(async (name) => {
      try {
        const value = await sources[name]();
        return [name, { value: name === "loanMetrics" ? value : list(value), status: "success", error: null }];
      } catch (error) {
        return [name, {
          value: error?.partialValue ?? (name === "loanMetrics" ? null : []),
          status: "error",
          error: error?.message || "Unable to load this resource.",
        }];
      }
    }));
    return {
      ...Object.fromEntries(entries.map(([name, result]) => [name, result.value])),
      loadState: Object.fromEntries(entries.map(([name, result]) => [name, { status: result.status, error: result.error }])),
    };
  }

  // Expenses & OCR
  createExpense(data) { return this._http.post(`/api/expenses/user/${this.uid}`, data); }
  updateExpense(id, data) { return this._http.put(`/api/expenses/${id}/user/${this.uid}`, data); }
  deleteExpense(id) { return this._http.del(`/api/expenses/${id}/user/${this.uid}`); }
  scanReceiptImage(file) { const fd = new FormData(); fd.append("file", file); return this._http.upload("/api/expenses/ocr", fd); }
  parseBankSms(text) { return this._http.post("/api/expenses/ocr/parse-text", { text }); }

  // Incomes (Full CRUD)
  createIncome(data) { return this._http.post(`/api/incomes/user/${this.uid}`, data); }
  updateIncome(id, data) { return this._http.put(`/api/incomes/${id}/user/${this.uid}`, data); }
  deleteIncome(id) { return this._http.del(`/api/incomes/${id}/user/${this.uid}`); }

  // Budgets & Categories
  saveBudget(data) { return this._http.post(`/api/expenses/budget/user/${this.uid}`, data); }
  deleteBudget(id) { return this._http.del(`/api/expenses/budget/${id}`); }
  createCategory(name, type = "EXPENSE") { return this._http.post(`/api/categories/user/${this.uid}`, { name, type }); }
  deleteCategory(id) { return this._http.del(`/api/categories/${id}/user/${this.uid}`); }

  // Recurring Subscriptions (Full CRUD)
  createRecurring(data) { return this._http.post(`/api/expenses/recurring/user/${this.uid}`, data); }
  updateRecurring(id, data) { return this._http.put(`/api/expenses/recurring/${id}/user/${this.uid}`, data); }
  deleteRecurring(id) { return this._http.del(`/api/expenses/recurring/${id}/user/${this.uid}`); }

  // Savings Goals (Full CRUD + Deposit)
  createGoal(data) { return this._http.post(`/api/savings/goals/user/${this.uid}`, data); }
  updateGoal(id, data) { return this._http.put(`/api/savings/goals/${id}/user/${this.uid}`, data); }
  depositGoal(id, amount) { return this._http.post(`/api/savings/goals/${id}/deposit/user/${this.uid}`, { amount }); }
  deleteGoal(id) { return this._http.del(`/api/savings/goals/${id}/user/${this.uid}`); }

  // Loans (Full CRUD + Settle + Metrics)
  createLoan(data) { return this._http.post(`/api/loans/user/${this.uid}`, data); }
  updateLoan(id, data) { return this._http.put(`/api/loans/${id}/user/${this.uid}`, data); }
  settleLoan(id) { return this._http.put(`/api/loans/${id}/settle/user/${this.uid}`, {}); }
  deleteLoan(id) { return this._http.del(`/api/loans/${id}/user/${this.uid}`); }

  // Import / Reconcile / Export & Custom Range Reports
  importFile(kind, file) {
    const fd = new FormData(); fd.append("file", file);
    const ext = (String(file?.name || "").split(".").pop() || "csv").toLowerCase();
    if (kind === "statement") return this._http.upload(`/api/expenses/user/${this.uid}/import/statement`, fd);
    const base = kind === "incomes" ? "incomes" : "expenses";
    const fmt = ext === "xlsx" || ext === "xls" ? "xlsx" : (ext === "json" ? "json" : "csv");
    return this._http.upload(`/api/${base}/user/${this.uid}/import/${fmt}`, fd);
  }
  exportBlob(scope, fmt) {
    if (scope === "report" && (fmt === "excel" || fmt === "pdf")) {
      const to = todayISO();
      const from = `${to.slice(0, 4)}-01-01`;
      return this.exportRangeBlob(from, to, fmt);
    }
    const url = scope === "report"
      ? `/api/reports/user/${this.uid}/export/${fmt}`
      : `/api/${scope}/user/${this.uid}/export/${fmt}`;
    return this._http.download(url);
  }
  exportRangeBlob(from, to, fmt = "excel") {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (this._session?.currency) params.set("currency", this._session.currency);
    return this._http.download(`/api/reports/user/${this.uid}/export/range/${fmt}?${params.toString()}`);
  }

  // Asynchronous, Resumable Background Transfer Jobs
  startExportJob({ scope = "statement", format = "excel", from = "", to = "", currency = "" } = {}) {
    const params = new URLSearchParams({ scope, format });
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const curr = currency || this._session?.currency || "";
    if (curr) params.set("currency", curr);
    return this._http.post(`/api/transfers/user/${this.uid}/exports?${params.toString()}`, {});
  }
  startImportJob(kind, file) {
    const fd = new FormData();
    fd.append("file", file);
    const ext = (String(file?.name || "").split(".").pop() || "csv").toLowerCase();
    const fmt = kind === "statement" ? "statement" : (ext === "xlsx" || ext === "xls" ? "excel" : (ext === "json" ? "json" : "csv"));
    const params = new URLSearchParams({ kind, format: fmt });
    return this._http.upload(`/api/transfers/user/${this.uid}/imports?${params.toString()}`, fd);
  }
  listTransferJobs(options = {}) { return this._http.get(`/api/transfers/user/${this.uid}/jobs`, options); }
  getTransferJob(jobId, options = {}) { return this._http.get(`/api/transfers/user/${this.uid}/jobs/${encodeURIComponent(jobId)}`, options); }
  downloadTransferJob(jobId) { return this._http.download(`/api/transfers/user/${this.uid}/jobs/${encodeURIComponent(jobId)}/download`); }
  async downloadTransferJobToFile(jobId, filename) {
    const url = `/api/transfers/user/${this.uid}/jobs/${encodeURIComponent(jobId)}/download`;
    return this._http.downloadToFile
      ? this._http.downloadToFile(url, filename)
      : { saved: false, blob: await this._http.download(url) };
  }
  cancelTransferJob(jobId) { return this._http.del(`/api/transfers/user/${this.uid}/jobs/${encodeURIComponent(jobId)}`); }
  async waitForTransferJob(jobId, { pollMs = 1200, maxWaitMs = 180_000, onProgress = null, signal = null } = {}) {
    const abortError = () => typeof DOMException === "function"
      ? new DOMException("Polling aborted", "AbortError")
      : Object.assign(new Error("Polling aborted"), { name: "AbortError" });
    const wait = (ms) => new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        reject(abortError());
      };
      signal?.addEventListener("abort", onAbort, { once: true });
    });
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      if (signal?.aborted) throw abortError();
      const job = await this.getTransferJob(jobId, signal ? { signal } : {});
      if (signal?.aborted) throw abortError();
      if (typeof onProgress === "function") onProgress(job);
      if (job?.status === "COMPLETED" || job?.status === "FAILED" || job?.status === "CANCELLED") return job;
      await wait(pollMs);
    }
    if (signal?.aborted) throw abortError();
    return this.getTransferJob(jobId, signal ? { signal } : {});
  }

  // Monthly Reports
  _ymQuery(ym) {
    const [y, m] = String(ym || "").split("-");
    const now = new Date();
    const yr = Number(y) || now.getFullYear();
    const mo = Number(m) || (now.getMonth() + 1);
    return `year=${yr}&month=${mo}`;
  }
  getMonthlyReport(ym) { return this._http.get(`/api/reports/monthly/user/${this.uid}?${this._ymQuery(ym)}`); }
  getMonthlyReportHtml(ym) { return this._http.download(`/api/reports/monthly/user/${this.uid}/html?${this._ymQuery(ym)}`); }
  emailMonthlyReport(ym) { return this._http.post(`/api/reports/monthly/user/${this.uid}/send-email?${this._ymQuery(ym)}`, {}); }

  // Full 5-Mode Python ML Intelligence Suite + Feedback
  mlHealth() { return this._http.get("/api/ml/health"); }
  mlClassify(description) { return this._http.post("/api/ml/classify", { description, topN: 3 }); }
  mlMatchMerchant(description) { return this._http.post("/api/ml/merchants/match", { query: description, raw_merchant: description, top_k: 5 }); }
  mlCheckDuplicates(payload) { return this._http.post("/api/ml/duplicates/check", payload); }
  mlScoreAnomalies(payload) { return this._http.post("/api/ml/anomalies/score", payload); }
  mlForecastSpending(payload) { return this._http.post("/api/ml/forecast/spending", payload); }
  canonicalMlCategory(name = "") { return canonicalMlCategory(name); }
  mlSubmitFeedback(text, predictedCategory, correctedCategory, confidence = 0.85, modelVersion = "v1", transactionId = "") {
    const txId = String(transactionId || "").trim();
    if (!/^\d+$/.test(txId)) return Promise.resolve(null);
    const confNum = Number(confidence);
    return this._http.post("/api/ml/feedback", {
      transactionId: txId,
      text: String(text || "").trim(),
      predictedCategory: canonicalMlCategory(predictedCategory),
      correctedCategory: canonicalMlCategory(correctedCategory),
      confidence: Number.isFinite(confNum) ? Math.max(0, Math.min(1, confNum)) : 0.85,
      modelVersion: String(modelVersion || "v1"),
    });
  }

  // Notifications Inbox & Preferences
  getNotifications() { return this._http.get(`/api/notifications/user/${this.uid}`); }
  deleteNotification(id) { return this._http.del(`/api/notifications/user/${this.uid}/${id}`); }
  scanReceiptOcr(file) { const fd = new FormData(); fd.append("file", file); return this._http.upload("/api/receipts/ocr", fd); }
  parseReceiptText(text) { return this._http.post("/api/receipts/parse-text", { text }); }
  markNotificationsRead() { return this._http.post(`/api/notifications/user/${this.uid}/read`, {}); }
  clearNotifications() { return this._http.del(`/api/notifications/user/${this.uid}`); }
  getNotifPrefs() { return this._http.get(`/api/notifications/user/${this.uid}/preferences`); }
  saveNotifPrefs(prefs) { return this._http.put(`/api/notifications/user/${this.uid}/preferences`, prefs); }
  testNotification() { return this._http.post(`/api/notifications/user/${this.uid}/test`, {}); }

  // Profile, Avatar, Appearance Sync, Security PIN, WebAuthn Passkeys
  updateProfile(data) { return this._http.put(`/api/users/${this.uid}`, data); }
  updateCurrency(currency) { return this._http.put(`/api/users/${this.uid}/currency`, { currency }); }
  getAppearance() { return this._http.get(`/api/users/${this.uid}/appearance`); }
  saveAppearance(data) { return this._http.put(`/api/users/${this.uid}/appearance`, data); }
  updateSecurityPin(pin, current = {}) { return this._http.put(`/api/users/${this.uid}/security-pin`, { pin, ...current }); }
  verifySecurityPin(pin) { return this._http.post(`/api/users/${this.uid}/verify-security-pin`, { pin }); }
  uploadAvatar(file) { const fd = new FormData(); fd.append("file", file); return this._http.upload(`/api/users/${this.uid}/avatar`, fd); }
  deleteAvatar() { return this._http.del(`/api/users/${this.uid}/avatar`); }
  avatarUrl() { return buildApiUrl(`/api/users/${this.uid}/avatar`); }
  webauthnStatus() { return this._http.get("/api/webauthn/status"); }
  async registerPasskey(label = "") {
    if (!window.PublicKeyCredential || !navigator.credentials?.create) {
      throw new Error("Passkeys are not supported on this browser");
    }
    const opts = await this._http.post("/api/webauthn/register/options", {});
    const pub = parseWebAuthnOptions(opts);
    const cred = await navigator.credentials.create({ publicKey: pub });
    if (!cred) throw new Error("Passkey registration was cancelled");
    const cleanLabel = String(label || "").trim() || defaultPasskeyLabel();
    return this._http.post("/api/webauthn/register/finish", {
      transactionId: opts?.transactionId || "",
      credential: serializePasskeyCredential(cred),
      label: cleanLabel,
    });
  }
  webauthnDelete() { return this._http.del("/api/webauthn/credentials"); }
  webauthnDeleteOne(id) { return this._http.del(`/api/webauthn/credentials/${encodeURIComponent(id)}`); }
  deleteAccount(creds = {}) { return this._http.del(`/api/users/${this.uid}`, creds); }
}
