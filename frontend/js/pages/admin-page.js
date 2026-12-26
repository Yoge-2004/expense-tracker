/**
 * @module pages/admin-page
 * @description Multi-tab administrative console orchestrator connecting to Spring Boot /api/admin/* endpoints
 * for users, audit logs, ML governance, resilience, telemetry utilities, and broadcasts.
 */
import { EventBus } from "../core/event-bus.js";
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { esc } from "../core/formatters.js";
import { AdminService } from "../services/admin-service.js";
import { unwrapList, renderLogEntry } from "./admin/admin-logs.js";
import { createAdminTabRegistry } from "./admin/admin-tabs.js";
import { createAdminMlPanel } from "./admin/admin-ml-panel.js";
import { createAdminResiliencePanel } from "./admin/admin-resilience-panel.js";
import { createAdminUtilitiesPanel } from "./admin/admin-utilities-panel.js";
import { createAdminUserModals } from "./admin/admin-user-modals.js";
import { ThemeEngine } from "../services/theme-engine.js";
import { ToastService } from "../ui/toast.js";
import { uiPrompt } from "../ui/dialog.js";
import { initTooltips } from "../ui/tooltip.js";
import { DashboardSpatialScene } from "../spatial/dashboard-scene.js";
import { initAmbientBackdrop } from "../spatial/ambient-backdrop.js";
import { initSpatialMotion } from "../spatial/tilt-3d.js";
import { initLuxuryCursor } from "../ui/cursor.js";
import { initCustomSelects } from "../ui/custom-select.js";

const bus = new EventBus();
const session = new SessionStore();
if (!session.isAuthed) window.location.replace("index.html");

const admin = new AdminService(new HttpClient(session));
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

mlPanel.bindEvents();
resiliencePanel.bindEvents();
utilitiesPanel.bindEvents();
userModals.bindEvents();

let activeRole = "ALL";

function applyUserFilter() {
  const q = (document.getElementById("adminUserSearch")?.value || "").trim().toLowerCase();
  document.querySelectorAll("#adminUsersBody tr").forEach((tr) => {
    const txt = tr.textContent.toLowerCase();
    const roleTxt = (tr.children[3]?.textContent || "").trim().toUpperCase();
    const statusTxt = (tr.children[4]?.querySelector(".badge")?.textContent || "").trim().toUpperCase();
    const isAdm = roleTxt.includes("ADMIN");
    const isDis = statusTxt === "DISABLED" || statusTxt === "LOCKED";
    const matchQ = !q || txt.includes(q);
    const matchR = activeRole === "ALL"
      || (activeRole === "ADMIN" && isAdm)
      || (activeRole === "USER" && !isAdm)
      || (activeRole === "DISABLED" && isDis);
    tr.style.display = (matchQ && matchR) ? "" : "none";
  });
}

document.getElementById("adminUserSearch")?.addEventListener("input", applyUserFilter);
document.getElementById("adminRoleFilters")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-rfilter]");
  if (!b) return;
  activeRole = b.dataset.rfilter;
  document.querySelectorAll("#adminRoleFilters .slicer-pill").forEach(x => x.classList.toggle("active", x === b));
  applyUserFilter();
  return true;
});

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
    [summary, usersRaw] = await Promise.all([
      admin.summary(),
      admin.users(),
    ]);
  } catch (err) {
    if (err?.status === 403) {
      forbidden = true;
      toast.error("Admin privileges required to inspect governance telemetry");
    } else {
      toast.error(err?.message || "Failed to load admin console");
    }
  }
  const users = unwrapList(usersRaw);
  if (forbidden) {
    const pb = document.getElementById("admPermBadge");
    if (pb) pb.textContent = "Restricted (USER)";
    const meta = document.getElementById("admTrendsMeta");
    if (meta) meta.textContent = "Admin role required";
    const tbody = document.getElementById("adminUsersBody");
    if (tbody) tbody.innerHTML = `<tr><td colspan="5" class="plan-sub">Access restricted — sign in with an ADMIN or SUPER_ADMIN account to view governance data. <a href="dashboard.html" class="badge badge-sec" style="margin-left:8px;">Return to Cockpit &rarr;</a></td></tr>`;
    return false;
  }
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  set("admUsers", String(summary.totalUsers ?? usersRaw?.totalElements ?? users.length ?? 0));
  set("admExpenses", String(summary.totalExpensesCount ?? summary.totalExpenses ?? 0));
  set("admIncomes", String(summary.activeUsers ?? users.filter(u => u.enabled !== false).length ?? 0));
  set("admHealth", summary.dbStatus ? `${summary.dbType || "DB"} · ${summary.dbStatus}` : "Online");

  const tbody = document.getElementById("adminUsersBody");
  if (!tbody) return;
  tbody.innerHTML = users.length ? users.map(u => {
    const active = u.enabled !== false && u.accountLocked !== true;
    const isAdmin = String(u.role || "USER").toUpperCase().includes("ADMIN");
    return `
      <tr>
        <td class="mono">${esc(u.id)}</td>
        <td><strong>${esc(u.name || u.username || "User")}</strong><div style="font-size:0.72rem;color:var(--muted);">@${esc(u.username || "")} · ${esc(u.currency || "INR")} · ${esc(u.expenseCount ?? 0)} exp</div></td>
        <td>${esc(u.email || "")}</td>
        <td><span class="badge">${esc(u.role || "USER")}</span></td>
        <td>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:nowrap;">
            <span class="badge ${active ? "badge-inflow" : "badge-outflow"}">${u.accountLocked ? "Locked" : (active ? "Active" : "Disabled")}</span>
            <button type="button" class="btn btn-xs" data-inspect-uid="${esc(u.id)}" title="Inspect account forensics" aria-label="Inspect ${esc(u.name || u.username || `user ${u.id}`)}">Inspect</button>
            <div class="adm-act-wrap" style="position:relative;">
              <button type="button" class="btn btn-xs" data-adm-menu-btn="${esc(u.id)}" aria-haspopup="menu" aria-expanded="false" aria-label="Actions for ${esc(u.name || u.username || `user ${u.id}`)}">Actions &#9662;</button>
              <div class="adm-act-menu" hidden style="display:none;position:absolute;right:0;top:calc(100% + 6px);z-index:60;min-width:180px;padding:6px;border-radius:12px;background:var(--surface,#121a1e);border:1px solid rgba(212,174,109,0.32);box-shadow:0 18px 40px -10px rgba(0,0,0,0.75);gap:4px;">
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-toggle-user="${esc(u.id)}" data-next="${!active}">${active ? "Disable Account" : "Enable Account"}</button>
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-role-user="${esc(u.id)}" data-next-role="${isAdmin ? "ROLE_USER" : "ROLE_ADMIN"}">${isAdmin ? "Demote to User" : "Promote to Admin"}</button>
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-reset-pin="${esc(u.id)}">Reset PIN Lockout</button>
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-revoke-sess="${esc(u.id)}">Revoke Sessions</button>
                <div style="height:1px;background:var(--border);margin:2px 4px;"></div>
                <button type="button" class="btn btn-xs btn-danger" style="justify-content:flex-start;display:inline-flex;align-items:center;gap:6px;" data-del-user="${esc(u.id)}" title="Permanently delete user"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg><span>Delete User</span></button>
              </div>
            </div>
          </div>
        </td>
      </tr>`;
  }).join("") : `<tr><td colspan="5" class="plan-sub">No users returned (verify your account has ADMIN role).</td></tr>`;
  applyUserFilter();
  return true;
}

document.getElementById("adminRefreshBtn")?.addEventListener("click", async () => { await void initAdminConsole(); toast.show("Admin telemetry refreshed"); });
document.getElementById("purgeCacheBtn")?.addEventListener("click", async () => { try { await admin.purgeCache(); toast.show("Backend cache purged"); } catch (err) { toast.error(err.message); } });
document.getElementById("exportAuditBtn")?.addEventListener("click", async () => { try { const b = await admin.exportAuditLogs(); triggerBlobDownload(b, "audit-logs.csv"); toast.show("Audit logs exported"); } catch (err) { toast.error(err.message); } });

document.getElementById("triggerRetrainBtn")?.addEventListener("click", async () => {
  try {
    const pin = await askStepUpPin("trigger ML retraining");
    if (pin === null) return;
    const res = await admin.mlRetrain(pin);
    toast.show(res?.status === "RUNNING" ? "ML retraining started — streaming live progress" : "ML retraining triggered");
    await mlPanel.loadMlStats();
  } catch (err) {
    toast.error(err.message);
  }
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
  } catch (err) {
    toast.error(err.message);
  }
});

document.getElementById("adminUsersBody")?.addEventListener("click", async (e) => {
  const tog = e.target.closest("[data-toggle-user]");
  if (tog) { try { await admin.setUserStatus(tog.dataset.toggleUser, tog.dataset.next === "true"); toast.show("Status updated"); await loadAdmin(); } catch (err) { toast.error(err.message); } return; }
  const role = e.target.closest("[data-role-user]");
  if (role) { try { const pin = await askStepUpPin("update this user's role"); if (pin === null) return; await admin.setRole(role.dataset.roleUser, role.dataset.nextRole, pin.trim()); toast.show("Role updated"); await loadAdmin(); } catch (err) { toast.error(err.message); } return; }
  const rst = e.target.closest("[data-reset-pin]");
  if (rst) { try { await admin.resetPinLockout(rst.dataset.resetPin); toast.show("PIN lockout cleared"); } catch (err) { toast.error(err.message); } return; }
  const rev = e.target.closest("[data-revoke-sess]");
  if (rev) { try { await admin.revokeSessions(rev.dataset.revokeSess); toast.show("User sessions revoked"); } catch (err) { toast.error(err.message); } return; }
  const del = e.target.closest("[data-del-user]");
  if (del) { try { const pin = await askStepUpPin("permanently delete this user", true); if (pin === null) return; await admin.deleteUser(del.dataset.delUser, pin); toast.show("User deleted"); await loadAdmin(); } catch (err) { toast.error(err.message); } }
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
    if (!ok) {
      _adminHasAccess = false;
      return;
    }
    await utilitiesPanel.loadExtendedAdminUtilities();

    if (activeTab === "audit") {
      await loadAudit();
    } else if (activeTab === "resilience") {
      await resiliencePanel.loadResilience();
    } else if (activeTab === "ml" && !mlPanel.isRetrainPolling() && !isTypingInPanel) {
      await mlPanel.loadMlStats();
    }

    const now = new Date();
    updateLiveBadgeUi(now.toTimeString().slice(0, 8));
  } catch {
    // Keep live polling quiet on transient network hiccups
  } finally {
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
  if (_adminLiveEnabled) {
    toast.show("Live auto-refresh enabled (every 8s)");
    void runAdminLiveTick();
  } else {
    toast.show("Live auto-refresh paused");
  }
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && _adminLiveEnabled && _adminHasAccess) {
    void runAdminLiveTick();
  }
});

window.addEventListener("pagehide", () => {
  if (_adminLiveTimer) { clearInterval(_adminLiveTimer); _adminLiveTimer = null; }
  mlPanel.dispose();
});
