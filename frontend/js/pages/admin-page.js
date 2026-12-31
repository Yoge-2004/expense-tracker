/**
 * @module pages/admin-page
 * @description Multi-tab administrative console orchestrator connecting to Spring Boot /api/admin/* endpoints
 * for users, audit logs, ML governance, resilience, telemetry utilities, and broadcasts.
 */
import { EventBus } from "../core/event-bus.js";
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { AuthService } from "../services/auth-service.js";
import { AdminService } from "../services/admin-service.js";
import { unwrapList, renderLogEntry } from "./admin/admin-logs.js";
import { createAdminTabRegistry } from "./admin/admin-tabs.js";
import { createAdminMlPanel } from "./admin/admin-ml-panel.js";
import { createAdminResiliencePanel } from "./admin/admin-resilience-panel.js";
import { createAdminUtilitiesPanel } from "./admin/admin-utilities-panel.js";
import { createAdminUserModals } from "./admin/admin-user-modals.js";
import { createAdminUsersPanel } from "./admin/admin-users-panel.js";
import { ThemeEngine } from "../services/theme/theme-engine.js";
import { ToastService } from "../ui/toast.js";
import { uiPrompt } from "../ui/dialog.js";
import { initTooltips } from "../ui/chrome/tooltip.js";
import { DashboardSpatialScene } from "../spatial/scenes/dashboard-scene.js";
import { initAmbientBackdrop } from "../spatial/ambient-backdrop.js";
import { initSpatialMotion } from "../spatial/tilt-3d.js";
import { initLuxuryCursor } from "../ui/chrome/cursor.js";
import { initCustomSelects } from "../ui/inputs/custom-select.js";

const bus = new EventBus();
const session = new SessionStore();
if (!session.isAuthed) window.location.replace("index.html");

const http = new HttpClient(session);
// Exchange a legacy stored token for the HttpOnly cookie session in the background. Requests keep working with the
// stored token until the exchange succeeds, so the console does not wait on this round trip before loading.
void Promise.resolve()
  .then(() => new AuthService(http, session).migrateLegacySession())
  .catch(() => {});
const admin = new AdminService(http);
const theme = new ThemeEngine(bus);
const toast = new ToastService();

initAmbientBackdrop();
const spatialScene = new DashboardSpatialScene(bus);
window.addEventListener("pagehide", () => spatialScene.dispose(), { once: true });
initSpatialMotion();
initLuxuryCursor();
initCustomSelects();
initTooltips();
document.querySelectorAll("[data-toggle-theme]").forEach(b => b.addEventListener("click", () => theme.toggleMode()));

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function askStepUpPin(actionLabel, danger = false) {
  return uiPrompt({
    eyebrow: "SUPER_ADMIN Step-Up",
    title: "Verify Your Admin PIN",
    message: `Enter YOUR 6-digit Admin Security PIN (not the target user's PIN) to ${actionLabel}.`,
    placeholder: "6-digit Admin PIN",
    inputType: "password",
    maxLength: 6,
    confirmText: danger ? "Confirm & Execute" : "Verify PIN",
    danger,
  });
}

const mlPanel = createAdminMlPanel({ admin, toast });
const resiliencePanel = createAdminResiliencePanel({ admin, toast });
const utilitiesPanel = createAdminUtilitiesPanel({ admin, session, toast, askStepUpPin, triggerBlobDownload });
const userModals = createAdminUserModals({ admin, toast });
const usersPanel = createAdminUsersPanel({ admin, toast, askStepUpPin, onReload: loadAdmin });

mlPanel.bindEvents();
resiliencePanel.bindEvents();
utilitiesPanel.bindEvents();
userModals.bindEvents();
usersPanel.bindEvents();

async function loadAudit() {
  const el = document.getElementById("auditLogsBody");
  if (!el) return;
  const raw = await admin.auditLogs().catch(() => []);
  const list = unwrapList(raw);
  el.innerHTML = list.length
    ? `<div class="log-console">` + list.slice(0, 80).map(l => renderLogEntry({
        level: l.action || l.eventType || "AUDIT",
        ts: String(l.timestamp || l.createdAt || "").replace("T", " ").slice(0, 19),
        logger: l.actorUsername || l.actor || "system",
        msg: `${l.targetResource || ""} ${l.details ? "— " + l.details : ""} ${l.ipAddress ? "(" + l.ipAddress + ")" : ""}`.trim(),
      })).join("") + `</div>`
    : `<p class="plan-sub">No audit log entries found.</p>`;
}

const adminTabs = createAdminTabRegistry("adminTabs")
  .register("audit", loadAudit)
  .register("ml", mlPanel.loadMlStats)
  .register("resilience", resiliencePanel.loadResilience);
adminTabs.bind();

async function loadAdmin() {
  let summary = {};
  let usersRaw = [];
  let forbidden = false;
  try {
    [summary, usersRaw] = await Promise.all([admin.summary(), admin.users()]);
  } catch (err) {
    if (err?.status === 403) {
      forbidden = true;
      toast.error("Admin privileges required to inspect governance telemetry");
    } else {
      toast.error(err?.message || "Failed to load admin console");
    }
  }
  const users = unwrapList(usersRaw);
  if (forbidden) { usersPanel.renderRestricted(); return false; }
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set("admUsers", String(summary.totalUsers ?? usersRaw?.totalElements ?? users.length ?? 0));
  set("admExpenses", String(summary.totalExpensesCount ?? summary.totalExpenses ?? 0));
  set("admIncomes", String(summary.activeUsers ?? users.filter(u => u.enabled !== false).length ?? 0));
  set("admHealth", summary.dbStatus ? `${summary.dbType || "DB"} · ${summary.dbStatus}` : "Online");
  usersPanel.renderUsers(users);
  return true;
}

document.getElementById("adminRefreshBtn")?.addEventListener("click", async () => {
  try {
    await initAdminConsole();
    if (_adminHasAccess) toast.show("Admin telemetry refreshed");
  } catch (err) {
    toast.error(err?.message || "Failed to refresh admin console");
  }
});
document.getElementById("purgeCacheBtn")?.addEventListener("click", async () => { try { await admin.purgeCache(); toast.show("Backend cache purged"); } catch (err) { toast.error(err.message); } });
document.getElementById("exportAuditBtn")?.addEventListener("click", async () => { try { const b = await admin.exportAuditLogs(); triggerBlobDownload(b, "audit-logs.csv"); toast.show("Audit logs exported"); } catch (err) { toast.error(err.message); } });
document.getElementById("triggerRetrainBtn")?.addEventListener("click", async () => {
  try {
    const pin = await askStepUpPin("trigger ML retraining");
    if (pin === null) return;
    const res = await admin.mlRetrain(pin);
    toast.show(res?.status === "RUNNING" ? "ML retraining started — streaming live progress" : "ML retraining triggered");
    await mlPanel.loadMlStats();
  } catch (err) { toast.error(err.message); }
});
document.getElementById("hfBackupBtn")?.addEventListener("click", async () => { try { const pin = await askStepUpPin("trigger HF cloud backup"); if (pin === null) return; await admin.hfBackup(pin); toast.show("HF cloud backup triggered"); } catch (err) { toast.error(err.message); } });
document.getElementById("dbSnapshotBtn")?.addEventListener("click", async () => { try { const pin = await askStepUpPin("download DB snapshot"); if (pin === null) return; const b = await admin.dbSnapshot(pin); triggerBlobDownload(b, "expense_tracker_snapshot.sqlite"); toast.show("DB snapshot downloaded"); } catch (err) { toast.error(err.message); } });

document.getElementById("bcTemplates")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-bct]");
  if (!b) return;
  const [title, msg] = b.dataset.bct.split("|");
  if (document.getElementById("bcTitle")) document.getElementById("bcTitle").value = title;
  if (document.getElementById("bcMessage")) document.getElementById("bcMessage").value = msg;
});

document.getElementById("broadcastForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const pin = await askStepUpPin("dispatch broadcast alert");
    if (pin === null) return;
    await admin.broadcast(document.getElementById("bcTitle").value.trim(), document.getElementById("bcMessage").value.trim(), pin, document.getElementById("bcAudience")?.value || "ALL");
    e.target.reset();
    toast.show("Broadcast dispatched to all users");
  } catch (err) { toast.error(err.message); }
});

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-log-filter] [data-lvl]");
  if (!b) return;
  const wrap = b.closest("[data-log-filter]");
  const consoleEl = document.querySelector(wrap.dataset.logFilter);
  if (!consoleEl) return;
  wrap.querySelectorAll("[data-lvl]").forEach(x => x.classList.toggle("active", x === b));
  const want = b.dataset.lvl;
  consoleEl.querySelectorAll(".log-entry").forEach(row => {
    row.style.display = (want === "all" || row.dataset.logLvl === want) ? "" : "none";
  });
});

/* Live Auto-Refresh Engine (8s visible-tab polling, zero-flicker updates) */
const ADMIN_LIVE_INTERVAL_MS = 8000;
let _adminLiveEnabled = true;
let _adminLiveTimer = null;
let _adminLiveInFlight = false;
let _adminHasAccess = false;

function updateLiveBadgeUi(stamp) {
  const btn = document.getElementById("adminLiveToggle");
  const lbl = document.getElementById("adminLiveLabel");
  const dot = btn?.querySelector(".live-beacon");
  if (!btn) return;
  btn.setAttribute("aria-pressed", _adminLiveEnabled ? "true" : "false");
  if (lbl) lbl.textContent = _adminLiveEnabled ? "Live" : "Paused";
  if (dot) dot.style.opacity = _adminLiveEnabled ? "1" : "0.28";
  if (dot) dot.style.animationPlayState = _adminLiveEnabled ? "running" : "paused";
  btn.title = _adminLiveEnabled
    ? `Auto-refreshing every 8s${stamp ? ` · last updated ${stamp}` : ""}`
    : "Auto-refresh paused (click to resume)";
}

async function runAdminLiveTick() {
  if (!_adminLiveEnabled || !_adminHasAccess || document.hidden || _adminLiveInFlight) return;
  if (document.querySelector("dialog[open]") || userModals.isActionMenuOpen()) return;
  _adminLiveInFlight = true;
  try {
    const activeTab = adminTabs.getActiveTab();
    const activeEl = document.activeElement;
    const isTypingInPanel = activeEl && /^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName);
    const ok = await loadAdmin();
    if (!ok) { _adminHasAccess = false; return; }
    await utilitiesPanel.loadExtendedAdminUtilities();
    if (activeTab === "audit") await loadAudit();
    else if (activeTab === "resilience") await resiliencePanel.loadResilience();
    else if (activeTab === "ml" && !mlPanel.isRetrainPolling() && !isTypingInPanel) await mlPanel.loadMlStats();
    updateLiveBadgeUi(new Date().toTimeString().slice(0, 8));
  } catch { /* quiet on transient network hiccups */ } finally {
    _adminLiveInFlight = false;
  }
}

function startAdminLiveRefresh() {
  if (_adminLiveTimer) clearInterval(_adminLiveTimer);
  _adminLiveTimer = setInterval(() => { void runAdminLiveTick(); }, ADMIN_LIVE_INTERVAL_MS);
  updateLiveBadgeUi(new Date().toTimeString().slice(0, 8));
}

async function initAdminConsole() {
  const ok = await loadAdmin();
  _adminHasAccess = Boolean(ok);
  if (ok) {
    await utilitiesPanel.loadExtendedAdminUtilities();
    const activeTab = adminTabs.getActiveTab();
    if (activeTab === "audit") await loadAudit();
    else if (activeTab === "ml") await mlPanel.loadMlStats();
    else if (activeTab === "resilience") await resiliencePanel.loadResilience();
    startAdminLiveRefresh();
  }
}
void initAdminConsole();

document.getElementById("adminLiveToggle")?.addEventListener("click", () => {
  _adminLiveEnabled = !_adminLiveEnabled;
  updateLiveBadgeUi();
  if (_adminLiveEnabled) { toast.show("Live auto-refresh enabled (every 8s)"); void runAdminLiveTick(); }
  else { toast.show("Live auto-refresh paused"); }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && _adminLiveEnabled && _adminHasAccess) void runAdminLiveTick(); });
window.addEventListener("pagehide", () => { if (_adminLiveTimer) { clearInterval(_adminLiveTimer); _adminLiveTimer = null; } mlPanel.dispose(); });
// Restart live polling when the page is restored from the back/forward cache (pagehide stopped the timer).
window.addEventListener("pageshow", (event) => {
  if (event?.persisted && _adminHasAccess && !_adminLiveTimer) startAdminLiveRefresh();
});
