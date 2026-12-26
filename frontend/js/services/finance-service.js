/**
 * @module services/finance-service
 * @description 100% Spring Boot /api/* Gateway (Strict SRP)
 * @exports canonicalCategoryKey
 * @exports FinanceService
 */
import { buildApiUrl } from "../core/api-config.js";
import { bytesToB64u, parseWebAuthnOptions, todayISO } from "../core/formatters.js";

const CATEGORY_ALIASES = {
  "food & dining": "food",
  "food and dining": "food",
  "food & drink": "food",
  dining: "food",
  restaurants: "food",
  meals: "food",
  "eating out": "food",
  transportation: "transport",
  "transport & transit": "transport",
  transit: "transport",
  commute: "transport",
  fuel: "transport",
  "utilities & services": "utilities",
  "bills & utilities": "utilities",
  "utilities & bills": "utilities",
  bills: "utilities",
  "entertainment & recreation": "entertainment",
  "entertainment & leisure": "entertainment",
  recreation: "entertainment",
  leisure: "entertainment",
  "healthcare & medical": "health",
  healthcare: "health",
  "health & medical": "health",
  "health & wellness": "health",
  medical: "health",
  "shopping & retail": "shopping",
  "shopping & apparel": "shopping",
  "online shopping": "shopping",
  retail: "shopping",
  "financial services": "finance",
  "finance & banking": "finance",
  banking: "finance",
  "fees & charges": "finance",
  other: "general",
  others: "general",
  misc: "general",
  miscellaneous: "general",
  uncategorized: "general",
  "housing & rent": "housing",
  rent: "housing",
  home: "housing",
  grocery: "groceries",
  supermarket: "groceries",
  loans: "loan",
  debt: "loan",
  emi: "loan",
  saving: "savings",
  investment: "investments",
  charity: "charity & donations",
  donations: "charity & donations",
  donation: "charity & donations",
  government: "government & legal",
  legal: "government & legal",
  taxes: "government & legal",
  tax: "government & legal",
  personal: "personal care",
  "self care": "personal care",
};

/**
 * Produces a lowercase, trimmed canonical lookup key for deduplicating category names.
 *
 * @param {string} name - Raw category display name.
 * @returns {string} Normalized category key.
 */
export function canonicalCategoryKey(name) {
  const norm = String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  return CATEGORY_ALIASES[norm] || norm;
}

/**
 * High-level API façade orchestrating expenses, incomes, budgets, savings goals, loans,
 * recurring rules, ML classification, and async export/import transfer jobs.
 */
export class FinanceService {
  constructor(http, session) { this._http = http; this._session = session; }
  get uid() { return this._session.userId; }

  async loadAll() {
    const u = this.uid;
    const [expenses, incomes, budgets, goals, loans, recurring, categories, notifications, loanMetrics] = await Promise.all([
      this._http.get(`/api/expenses/user/${u}`).catch(() => []),
      this._http.get(`/api/incomes/user/${u}`).catch(() => []),
      this._http.get(`/api/expenses/budget/status/user/${u}`).catch(() => []),
      this._http.get(`/api/savings/goals/user/${u}`).catch(() => []),
      this._http.get(`/api/loans/user/${u}`).catch(() => []),
      this._http.get(`/api/expenses/recurring/user/${u}`).catch(() => []),
      Promise.all([this._http.get(`/api/categories/user/${u}`).catch(() => []), this._http.get("/api/categories/global").catch(() => [])]).then(([uC, gC]) => {
        const merged = [...(Array.isArray(gC) ? gC : []), ...(Array.isArray(uC) ? uC : [])].sort((a, b) => {
          const na = String(a?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
          const nb = String(b?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
          return (CATEGORY_ALIASES[na] ? 1 : 0) - (CATEGORY_ALIASES[nb] ? 1 : 0);
        });
        const m = new Map();
        merged.forEach(c => {
          if (c?.id == null || !c?.name) return;
          const key = canonicalCategoryKey(c.name);
          if (!m.has(key)) m.set(key, { ...c, name: String(c.name).trim() });
        });
        return [...m.values()];
      }),
      this._http.get(`/api/notifications/user/${u}`).catch(() => []),
      this._http.get(`/api/loans/metrics/user/${u}`).catch(() => null),
    ]);
    return {
      expenses: Array.isArray(expenses) ? expenses : [],
      incomes: Array.isArray(incomes) ? incomes : [],
      budgets: Array.isArray(budgets) ? budgets : [],
      goals: Array.isArray(goals) ? goals : [],
      loans: Array.isArray(loans) ? loans : [],
      recurring: Array.isArray(recurring) ? recurring : [],
      categories: Array.isArray(categories) ? categories : [],
      notifications: Array.isArray(notifications) ? notifications : [],
      loanMetrics: loanMetrics || null,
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

  // Asynchronous, Resumable Background Transfer Jobs (survive browser tab closes)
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
  listTransferJobs() { return this._http.get(`/api/transfers/user/${this.uid}/jobs`); }
  getTransferJob(jobId) { return this._http.get(`/api/transfers/user/${this.uid}/jobs/${encodeURIComponent(jobId)}`); }
  downloadTransferJob(jobId) { return this._http.download(`/api/transfers/user/${this.uid}/jobs/${encodeURIComponent(jobId)}/download`); }
  cancelTransferJob(jobId) { return this._http.del(`/api/transfers/user/${this.uid}/jobs/${encodeURIComponent(jobId)}`); }
  async waitForTransferJob(jobId, { pollMs = 1200, maxWaitMs = 180_000, onProgress = null, signal = null } = {}) {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      if (signal?.aborted) throw new DOMException("Polling aborted", "AbortError");
      const job = await this.getTransferJob(jobId);
      if (typeof onProgress === "function") onProgress(job);
      if (job?.status === "COMPLETED" || job?.status === "FAILED" || job?.status === "CANCELLED") {
        return job;
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    return this.getTransferJob(jobId);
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
  canonicalMlCategory(name = "") {
    const k = String(name || "").trim().toLowerCase();
    const map = {
      food: "food_dining", food_dining: "food_dining", dining: "food_dining", groceries: "food_dining",
      transport: "transportation", transportation: "transportation", travel: "transportation", fuel: "transportation", commute: "transportation",
      shopping: "shopping_retail", shopping_retail: "shopping_retail", retail: "shopping_retail",
      entertainment: "entertainment_recreation", entertainment_recreation: "entertainment_recreation", leisure: "entertainment_recreation",
      health: "healthcare_medical", healthcare: "healthcare_medical", healthcare_medical: "healthcare_medical", medical: "healthcare_medical",
      utilities: "utilities_services", utilities_services: "utilities_services", bills: "utilities_services", housing: "utilities_services", rent: "utilities_services",
      general: "financial_services", other: "financial_services", finance: "financial_services", financial: "financial_services", financial_services: "financial_services",
      income: "income", salary: "income",
      government: "government_legal", tax: "government_legal", legal: "government_legal", government_legal: "government_legal",
      charity: "charity_donations", donations: "charity_donations", charity_donations: "charity_donations"
    };
    return map[k] || "financial_services";
  }
  mlSubmitFeedback(text, predictedCategory, correctedCategory, confidence = 0.85, modelVersion = "v1", transactionId = "") {
    const txId = String(transactionId || "").trim();
    if (!/^\d+$/.test(txId)) return Promise.resolve(null);
    const confNum = Number(confidence);
    return this._http.post("/api/ml/feedback", {
      transactionId: txId,
      text: String(text || "").trim(),
      predictedCategory: this.canonicalMlCategory(predictedCategory),
      correctedCategory: this.canonicalMlCategory(correctedCategory),
      confidence: Number.isFinite(confNum) ? Math.max(0, Math.min(1, confNum)) : 0.85,
      modelVersion: String(modelVersion || "v1")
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
  /**
   * Sets or changes the security PIN. Changing an existing PIN requires proof of identity:
   * `current.currentPin`, or `current.currentPassword` when the PIN was forgotten.
   */
  updateSecurityPin(pin, current = {}) {
    return this._http.put(`/api/users/${this.uid}/security-pin`, { pin, ...current });
  }
  verifySecurityPin(pin) { return this._http.post(`/api/users/${this.uid}/verify-security-pin`, { pin }); }
  uploadAvatar(file) { const fd = new FormData(); fd.append("file", file); return this._http.upload(`/api/users/${this.uid}/avatar`, fd); }
  deleteAvatar() { return this._http.del(`/api/users/${this.uid}/avatar`); }
  avatarUrl() { return buildApiUrl(`/api/users/${this.uid}/avatar`); }
  webauthnStatus() { return this._http.get("/api/webauthn/status"); }
  _defaultPasskeyLabel() {
    const ua = navigator.userAgent || "";
    const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "Apple Device"
      : /Mac OS/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows PC" : "Linux";
    const browser = /Edg/i.test(ua) ? "Edge" : /Chrome/i.test(ua) ? "Chrome"
      : /Firefox/i.test(ua) ? "Firefox" : /Safari/i.test(ua) ? "Safari" : "Browser";
    return `${os} (${browser})`;
  }
  async registerPasskey(label = "") {
    if (!window.PublicKeyCredential || !navigator.credentials?.create) {
      throw new Error("Passkeys are not supported on this browser");
    }
    const opts = await this._http.post("/api/webauthn/register/options", {});
    const pub = parseWebAuthnOptions(opts);
    const cred = await navigator.credentials.create({ publicKey: pub });
    if (!cred) throw new Error("Passkey registration was cancelled");
    const credentialJson = JSON.stringify({
      id: cred.id,
      rawId: bytesToB64u(cred.rawId),
      type: cred.type,
      response: {
        clientDataJSON: bytesToB64u(cred.response.clientDataJSON),
        attestationObject: bytesToB64u(cred.response.attestationObject),
        ...(typeof cred.response.getTransports === "function" ? { transports: cred.response.getTransports() } : {})
      },
      clientExtensionResults: typeof cred.getClientExtensionResults === "function" ? cred.getClientExtensionResults() : {}
    });
    const cleanLabel = String(label || "").trim() || this._defaultPasskeyLabel();
    return this._http.post("/api/webauthn/register/finish", {
      transactionId: opts?.transactionId || "",
      credential: credentialJson,
      label: cleanLabel
    });
  }
  webauthnDelete() { return this._http.del("/api/webauthn/credentials"); }
  webauthnDeleteOne(id) { return this._http.del(`/api/webauthn/credentials/${encodeURIComponent(id)}`); }
  deleteAccount(creds = {}) { return this._http.del(`/api/users/${this.uid}`, creds); }

}
