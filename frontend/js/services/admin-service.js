/**
 * @module services/admin-service
 * @description Strict SRP gateway for Spring Boot /api/admin/* and /api/sync/* governance endpoints.
 * @exports AdminService
 */
export class AdminService {
  constructor(http) {
    this._http = http;
  }

  // Metrics & RBAC Permissions
  summary() { return this._http.get("/api/admin/metrics/summary"); }
  mePermissions() { return this._http.get("/api/admin/me/permissions"); }
  trends() { return this._http.get("/api/admin/metrics/trends"); }
  purgeCache() { return this._http.post("/api/admin/metrics/purge-cache", {}); }

  // User Directory & Moderation
  users() { return this._http.get("/api/admin/users"); }
  userDetails(userId) { return this._http.get(`/api/admin/users/${userId}/details`); }
  createUser(payload) { return this._http.post("/api/admin/users", payload); }
  setUserStatus(userId, enabled) {
    const active = Boolean(enabled);
    return this._http.patch(`/api/admin/users/${userId}/status`, {
      enabled: active,
      accountLocked: !active,
      reason: active ? "Account reinstated by administrator" : "Account disabled by administrator",
    });
  }
  setRole(userId, role, stepUpPin = "") {
    const raw = String(role || "ROLE_USER").trim().toUpperCase();
    const normRole = raw.startsWith("ROLE_") ? raw : `ROLE_${raw}`;
    return this._http.post(`/api/admin/users/${userId}/role`, {
      role: normRole,
      stepUpPin: stepUpPin || undefined,
    });
  }
  resetPinLockout(userId) { return this._http.post(`/api/admin/users/${userId}/reset-pin-lockout`, {}); }
  revokeSessions(userId) { return this._http.post(`/api/admin/users/${userId}/revoke-sessions`, {}); }
  deleteUser(userId, stepUpPin = "") {
    return this._http.del(`/api/admin/users/${userId}`, undefined, stepUpPin ? { "X-Step-Up-Pin": stepUpPin } : {});
  }

  // Platform Ledger & Bulk Exports
  expenses() { return this._http.get("/api/admin/expenses"); }
  incomes() { return this._http.get("/api/admin/incomes"); }
  exportJson(stepUpPin = "") { return this._http.post("/api/admin/database/export/json", stepUpPin ? { stepUpPin } : {}); }
  triggerSnapshot(stepUpPin = "") { return this._http.post("/api/admin/database/snapshot/trigger", stepUpPin ? { stepUpPin } : {}); }
  dbSnapshot(stepUpPin = "") { return this._http.downloadPost("/api/admin/database/snapshot/download", stepUpPin ? { stepUpPin } : {}); }

  // Compliance Audit Trail
  auditLogs() { return this._http.get("/api/admin/audit-logs"); }
  exportAuditLogs() { return this._http.download("/api/admin/audit-logs/export"); }

  // ML Governance
  mlStats() { return this._http.get("/api/admin/ml/stats"); }
  pendingFeedback() { return this._http.get("/api/admin/ml/feedback/pending"); }
  mlRetrain(stepUpPin = "") { return this._http.post("/api/admin/ml/retrain/trigger", stepUpPin ? { stepUpPin } : {}); }
  reviewFeedback(id, approved) {
    const decision = typeof approved === "string"
      ? (["approved", "accept", "accepted"].includes(approved.trim().toLowerCase()) ? "approved" : "dismissed")
      : (approved ? "approved" : "dismissed");
    return this._http.post(`/api/admin/ml/feedback/${id}/review`, { decision });
  }
  testPrediction(description) { return this._http.post("/api/admin/ml/test-prediction", { description, topN: 3 }); }
  retrainLogs() { return this._http.get("/api/admin/ml/retrain/logs"); }

  // Telemetry, Broadcasts & Resilience
  systemLogs() { return this._http.get("/api/admin/system/logs"); }
  telemetry() { return this._http.get("/api/admin/system/telemetry"); }
  resilienceStatus() { return this._http.get("/api/admin/resilience/status"); }
  dbState() { return this._http.get("/api/admin/resilience/database-state"); }
  hfBackup(stepUpPin = "") { return this._http.post("/api/admin/resilience/hf-backup", stepUpPin ? { stepUpPin } : {}); }
  broadcast(title, message, stepUpPin = "", targetAudience = "ALL", route = "/dashboard") {
    return this._http.post("/api/admin/notifications/broadcast", {
      title,
      message,
      targetAudience: targetAudience || "ALL",
      route: route || "/dashboard",
      stepUpPin: stepUpPin || undefined,
    });
  }

  // Hugging Face Cloud Sync
  syncHfStatus() { return this._http.get("/api/sync/hf-status"); }
  syncPushHf() { return this._http.post("/api/sync/push-to-hf", {}); }
  syncPullHf() { return this._http.post("/api/sync/pull-from-hf", {}); }
}

