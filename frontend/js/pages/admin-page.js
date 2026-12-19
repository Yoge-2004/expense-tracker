/**
 * @module pages/admin-page
 * @description Multi-tab administrative console connecting to Spring Boot /api/admin/* endpoints for users, metrics, ML governance, resilience, and broadcasts.
 */
import { EventBus } from "../core/event-bus.js";
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { esc, todayISO } from "../core/formatters.js";
import { FinanceService } from "../services/finance-service.js";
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

const finance = new FinanceService(new HttpClient(session), session);
const theme = new ThemeEngine(bus);
const toast = new ToastService();

initAmbientBackdrop();
new DashboardSpatialScene(bus);
initSpatialMotion();
initLuxuryCursor();
initCustomSelects();
initTooltips();

document.querySelectorAll("[data-toggle-theme]").forEach(b => b.addEventListener("click", () => theme.toggleMode()));

let activeRole = "ALL";

function classifyLogLevel(levelRaw = "", text = "") {
  const s = `${levelRaw} ${text}`.toUpperCase();
  if (/ERROR|FATAL|EXCEPTION|FAIL|DELETE|REVOKE|DENIED|5\d\d/.test(s)) return { cls: "lvl-error", label: levelRaw || "ERROR" };
  if (/WARN|LOCK|DISABLE|TIMEOUT|4\d\d|RETRY/.test(s)) return { cls: "lvl-warn", label: levelRaw || "WARN" };
  if (/SUCCESS|APPROVED|CREATE|READY|LOADED|STARTED|200|201|ONLINE/.test(s)) return { cls: "lvl-ok", label: levelRaw || "OK" };
  if (/DEBUG|TRACE/.test(s)) return { cls: "lvl-debug", label: levelRaw || "DEBUG" };
  return { cls: "lvl-info", label: levelRaw || "INFO" };
}

function renderLogEntry({ level = "", ts = "", logger = "", msg = "" }) {
  const meta = classifyLogLevel(level, msg);
  return `<div class="log-entry ${meta.cls}" data-log-lvl="${meta.cls}">
    <span class="log-badge">${esc(meta.label)}</span>
    <span class="log-ts">${esc(ts)}</span>
    <span class="log-msg">${logger ? `<span class="log-logger">${esc(logger)}</span>` : ""}${esc(msg)}</span>
  </div>`;
}

const unwrapList = (data) => Array.isArray(data) ? data : (Array.isArray(data?.content) ? data.content : (Array.isArray(data?.users) ? data.users : []));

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

document.getElementById("adminTabs")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-adm-tab]");
  if (!btn) return;
  const tab = btn.dataset.admTab;
  document.querySelectorAll("#adminTabs [data-adm-tab]").forEach(b => b.classList.toggle("active", b === btn));
  document.querySelectorAll("[data-adm-panel]").forEach(p => {
    const show = p.dataset.admPanel === tab;
    p.hidden = !show;
    if (show) { p.classList.remove("tab-panel-enter"); void p.offsetWidth; p.classList.add("tab-panel-enter"); }
  });
  if (tab === "audit") loadAudit();
  if (tab === "ml") loadMlStats();
  if (tab === "resilience") loadResilience();
});

async function loadAdmin() {
  let summary = {};
  let usersRaw = [];
  let forbidden = false;
  try {
    [summary, usersRaw] = await Promise.all([
      finance.adminSummary(),
      finance.adminUsers(),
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
            <button type="button" class="btn btn-xs" data-inspect-uid="${esc(u.id)}" title="Inspect account forensics">Inspect</button>
            <div class="adm-act-wrap" style="position:relative;">
              <button type="button" class="btn btn-xs" data-adm-menu-btn="${esc(u.id)}" aria-haspopup="menu" aria-expanded="false">Actions &#9662;</button>
              <div class="adm-act-menu" hidden style="display:none;position:absolute;right:0;top:calc(100% + 6px);z-index:60;min-width:180px;padding:6px;border-radius:12px;background:var(--surface,#121a1e);border:1px solid rgba(212,174,109,0.32);box-shadow:0 18px 40px -10px rgba(0,0,0,0.75);gap:4px;">
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-toggle-user="${esc(u.id)}" data-next="${!active}">${active ? "Disable Account" : "Enable Account"}</button>
                <button type="button" class="btn btn-xs" style="justify-content:flex-start;border:none;background:transparent;" data-role-user="${esc(u.id)}" data-next-role="${isAdmin ? "USER" : "ADMIN"}">${isAdmin ? "Demote to User" : "Promote to Admin"}</button>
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

async function loadAudit() {
  const el = document.getElementById("auditLogsBody"); if (!el) return;
  const raw = await finance.adminAuditLogs().catch(() => []);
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

async function loadMlStats() {
  const el = document.getElementById("adminMlStats"); if (!el) return;
  const [stats, pendingRaw, logsMap] = await Promise.all([
    finance.adminMlStats().catch(() => ({})),
    finance.adminPendingFeedback().catch(() => []),
    finance.adminRetrainLogs().catch(() => ({})),
  ]);
  const pending = unwrapList(pendingRaw);
  const conf = stats.averageConfidence != null ? `${(Number(stats.averageConfidence) * 100).toFixed(1)}%` : "--";
  const mlOnline = String(stats.status || "").toUpperCase() === "ONLINE" || String(logsMap?.automation?.status || "").includes("ACTIVE");

  // 1) Dynamic Model Fleet straight from Spring Boot's buildDynamicFleet() (logsMap.fleet)
  const fleet = Array.isArray(logsMap?.fleet) ? logsMap.fleet : (Array.isArray(logsMap?.models) ? logsMap.models : []);
  const fleetHtml = fleet.length ? fleet.map(fm => {
    const name = fm.name || fm.modelName || fm.id || fm.task || "ML Model";
    const statusStr = String(fm.status || (fm.online === false ? "OFFLINE" : "ONLINE")).toUpperCase();
    const isUp = statusStr.includes("ONLINE") || statusStr.includes("ACTIVE") || statusStr.includes("LOADED") || statusStr === "OK" || fm.online === true;
    const accRaw = fm.accuracy != null && fm.accuracy !== "" ? Number(String(fm.accuracy).replace("%", "").trim()) : NaN;
    const accLabel = Number.isFinite(accRaw) ? `Acc: ${(accRaw <= 1 ? accRaw * 100 : accRaw).toFixed(1)}%` : null;
    const meta = [fm.modelType || fm.type || fm.architecture, fm.version || fm.revision, accLabel].filter(Boolean).join(" · ");
    return `
      <div class="card" style="padding:14px 16px !important;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
          <strong style="font-size:0.78rem;letter-spacing:0.04em;">${esc(name)}</strong>
          <span class="badge ${isUp ? "badge-inflow" : "badge-outflow"}">${esc(statusStr)}</span>
        </div>
        <div class="plan-sub mono">${esc(meta || fm.description || "Registered in fleet")}</div>
      </div>`;
  }).join("") : `<p class="plan-sub">No models returned by /api/admin/ml/retrain/logs fleet.</p>`;

  // 2) Automation & Schedule Summary Strip
  const auto = logsMap?.automation || {};
  const autoHtml = Object.keys(auto).length ? `
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
      ${auto.schedule ? `<span class="badge">Cron: ${esc(auto.schedule)}</span>` : ""}
      ${auto.status ? `<span class="badge ${mlOnline ? "badge-inflow" : "badge-warn"}">${esc(auto.status)}</span>` : ""}
      ${auto.feedbackThreshold != null ? `<span class="badge">Threshold: ${esc(auto.currentEligibleFeedback ?? 0)} / ${esc(auto.feedbackThreshold)}</span>` : ""}
      ${auto.gateMinimumAccuracy != null ? `<span class="badge">Min Gate: ${(Number(auto.gateMinimumAccuracy) * 100).toFixed(0)}% Acc</span>` : ""}
    </div>` : "";

  // 3) Line-by-Line FastAPI / Python Terminal System Logs (logsMap.terminalLogs) — Zero Raw JSON!
  const termStr = typeof logsMap?.terminalLogs === "string" ? logsMap.terminalLogs.trim() : "";
  const termLines = termStr ? termStr.split(/\r?\n/).filter(Boolean).slice(-80) : [];
  const formatLogLine = (line) => {
    const lm = line.match(/^(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?)?\s*\[?(ERROR|WARN(?:ING)?|INFO|DEBUG|TRACE|SUCCESS|CRITICAL)\]?:?\s*(.*)$/i);
    if (lm) return renderLogEntry({ ts: (lm[1] || "").slice(0, 19), level: lm[2].toUpperCase(), msg: lm[3] || line });
    return renderLogEntry({ level: "", ts: "", msg: line });
  };
  const termHtml = termLines.length
    ? `<div class="log-console" id="mlLogConsole">` + termLines.map(formatLogLine).join("") + `</div>`
    : `<div class="plan-sub mono">No FastAPI terminal log lines available yet.</div>`;

  // 4) Structured Retrain Run History (logsMap.runs)
  const runs = Array.isArray(logsMap?.runs) ? logsMap.runs : [];
  const runsHtml = runs.length ? `
    <div style="margin-top:16px;">
      <div class="eyebrow" style="margin-bottom:6px;">Retraining Run History (${runs.length})</div>
      ${runs.slice(0, 10).map(r => `
        <div class="tx-row" style="min-height:48px;">
          <div>
            <strong>${esc(r.status || r.outcome || "RUN")}</strong>
            <div class="plan-sub mono">${esc(r.modelVersion || r.revision || "")} ${r.accuracy != null ? `· Acc: ${(Number(r.accuracy) <= 1 ? Number(r.accuracy) * 100 : Number(r.accuracy)).toFixed(1)}%` : ""} ${r.samplesUsed != null ? `· ${esc(r.samplesUsed)} samples` : ""}</div>
          </div>
          <span class="mono plan-sub">${esc(r.timestamp || r.completedAt || r.startedAt || "")}</span>
        </div>`).join("")}
    </div>` : "";

  el.innerHTML = `
    <div class="kpi-4" style="margin-bottom:14px;">
      <div class="card kpi-tile"><span class="eyebrow">Active Classifier</span><div class="kpi-val mono" style="font-size:1.15rem;">${esc(stats.activeModelVersion || "TF-IDF")}</div><div class="kpi-sub">FastAPI: ${mlOnline ? "ONLINE" : "OFFLINE"}</div></div>
      <div class="card kpi-tile"><span class="eyebrow">Total Feedback</span><div class="kpi-val mono" style="font-size:1.3rem;">${esc(stats.totalFeedbackCount ?? 0)}</div></div>
      <div class="card kpi-tile"><span class="eyebrow">Pending Review</span><div class="kpi-val mono" style="font-size:1.3rem;">${esc(stats.pendingFeedbackCount ?? pending.length)}</div></div>
      <div class="card kpi-tile"><span class="eyebrow">Avg Confidence</span><div class="kpi-val mono" style="font-size:1.3rem;">${esc(conf)}</div></div>
    </div>

    ${autoHtml}

    <div class="eyebrow" style="margin-bottom:8px;">Dynamic Model Fleet (${fleet.length} models)</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:16px;">
      ${fleetHtml}
    </div>

    ${pending.length ? `<div class="eyebrow" style="margin-bottom:6px;">Pending Correction Queue</div>` + pending.slice(0, 20).map(f => `
      <div class="tx-row">
        <div><strong>${esc(f.text || "Feedback")}</strong><div class="plan-sub">Predicted: ${esc(f.predictedCategory)} &rarr; Corrected: ${esc(f.correctedCategory)} &middot; ${esc(f.userEmail || "")}</div></div>
        <div style="display:flex;gap:6px;align-items:center;">
          <button type="button" class="btn btn-xs" data-fb-review="${esc(f.id || f.feedbackId)}" data-fb-ok="true">Approve</button>
          <button type="button" class="btn btn-xs btn-danger" data-fb-review="${esc(f.id || f.feedbackId)}" data-fb-ok="false">Reject</button>
        </div>
      </div>`).join("") : `<p class="plan-sub">No pending ML correction feedback in queue.</p>`}

    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line-soft);">
      <div class="eyebrow" style="margin-bottom:8px;">Live Model Test Prediction</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <input id="mlTestPredInput" class="input" style="flex:1;min-width:180px;" placeholder="Test description (e.g. Swiggy biryani 420)..." />
        <button type="button" id="mlTestPredBtn" class="btn btn-sm">Run Test</button>
      </div>
      <div id="mlTestPredOut" class="plan-sub" style="margin-top:8px;"></div>
    </div>

    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line-soft);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span class="eyebrow">FastAPI &amp; Python ML System Logs</span>
        <button type="button" id="refreshMlLogsBtn" class="btn btn-xs">Refresh Logs</button>
      </div>
      <div class="tx-scroll" style="max-height:280px;padding:12px 14px;border-radius:12px;background:var(--bg-input);border:1px solid rgba(var(--c4-rgb),0.18);">
        ${termHtml}
      </div>
    </div>
    ${runsHtml}`;
}

async function loadResilience() {
  const el = document.getElementById("resilienceBody"); if (!el) return;
  const [st, tel, sysLogsRaw, hfSt] = await Promise.all([
    finance.adminResilienceStatus().catch(() => ({})),
    finance.adminTelemetry().catch(() => ({})),
    finance.adminSystemLogs().catch(() => []),
    finance.syncHfStatus().catch(() => ({})),
  ]);
  const sysLogs = unwrapList(sysLogsRaw);
  el.innerHTML = `
    <div class="kpi-4" style="margin-bottom:14px;">
      <div class="card kpi-tile"><span class="eyebrow">JVM &amp; Threads</span><div class="kpi-val mono" style="font-size:1.25rem;">${esc(tel.liveThreadCount ?? "--")} live</div><div class="kpi-sub">${esc(tel.jvmVersion || "Java")} &middot; VT: ${tel.virtualThreadsEnabled ? "ON" : "OFF"}</div></div>
      <div class="card kpi-tile"><span class="eyebrow">Heap Memory</span><div class="kpi-val mono" style="font-size:1.25rem;">${esc(tel.heapUsedMb ?? "--")} / ${esc(tel.heapMaxMb ?? "--")} MB</div><div class="kpi-sub">CPU: ${tel.processCpuPercent != null ? Number(tel.processCpuPercent).toFixed(1) + "%" : "--"}</div></div>
      <div class="card kpi-tile"><span class="eyebrow">DB Pool (Hikari)</span><div class="kpi-val mono" style="font-size:1.25rem;">${esc(tel.hikariActiveConnections ?? 0)} / ${esc(tel.hikariTotalConnections ?? 0)}</div><div class="kpi-sub">${esc(tel.databaseProductName || st.activeDatabase || "Primary DB")}</div></div>
      <div class="card kpi-tile"><span class="eyebrow">Failover Status</span><div class="kpi-val mono" style="font-size:1.25rem;">${esc(st.status || st.mode || "Healthy")}</div><div class="kpi-sub">Cache: ${esc(tel.cacheSize ?? 0)} &middot; HF: ${esc(hfSt.status || "Ready")}</div></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      <button type="button" id="syncPushHfBtn" class="btn btn-xs">Push DB &rarr; HF Sync</button>
      <button type="button" id="syncPullHfBtn" class="btn btn-xs">Pull HF &rarr; DB Sync</button>
    </div>
    ${sysLogs.length ? `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
        <span class="eyebrow">Spring Boot System Logs (${sysLogs.length})</span>
        <div class="slicer-pills" data-log-filter="#springLogConsole">
          <button type="button" class="slicer-pill active" data-lvl="all">All</button>
          <button type="button" class="slicer-pill" data-lvl="lvl-error">Error</button>
          <button type="button" class="slicer-pill" data-lvl="lvl-warn">Warn</button>
          <button type="button" class="slicer-pill" data-lvl="lvl-ok">OK</button>
          <button type="button" class="slicer-pill" data-lvl="lvl-info">Info</button>
        </div>
      </div>
      <div class="log-console" id="springLogConsole">
        ${sysLogs.slice(0, 80).map(l => renderLogEntry({
          level: l.level || "INFO",
          ts: String(l.timestamp || "").replace("T", " ").slice(0, 19),
          logger: (l.logger || "").split(".").pop(),
          msg: l.message || "",
        })).join("")}
      </div>` : `<p class="plan-sub">No Spring Boot system logs available.</p>`}`;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.getElementById("adminRefreshBtn")?.addEventListener("click", async () => { await initAdminConsole(); toast.show("Admin telemetry refreshed"); });
document.getElementById("purgeCacheBtn")?.addEventListener("click", async () => { try { await finance.adminPurgeCache(); toast.show("Backend cache purged"); } catch (err) { toast.error(err.message); } });
document.getElementById("exportAuditBtn")?.addEventListener("click", async () => { try { const b = await finance.adminExportAuditLogs(); triggerBlobDownload(b, "audit-logs.csv"); toast.show("Audit logs exported"); } catch (err) { toast.error(err.message); } });

async function askStepUpPin(actionLabel, danger = false) {
  return uiPrompt({
    eyebrow: "SUPER_ADMIN Step-Up",
    title: "Verify Your Admin PIN",
    message: `Enter YOUR 6-digit Admin Security PIN (not the target user's PIN) to ${actionLabel}.`,
    placeholder: "6-digit Admin PIN",
    inputType: "password",
    maxLength: 6,
    confirmText: danger ? "Confirm & Execute" : "Verify PIN",
    danger
  });
}
document.getElementById("triggerRetrainBtn")?.addEventListener("click", async () => { try { const pin = await askStepUpPin("trigger ML retraining"); if (pin === null) return; await finance.adminMlRetrain(pin); toast.show("ML retraining triggered"); } catch (err) { toast.error(err.message); } });
document.getElementById("hfBackupBtn")?.addEventListener("click", async () => { try { const pin = await askStepUpPin("trigger HF cloud backup"); if (pin === null) return; await finance.adminHfBackup(pin); toast.show("HF cloud backup triggered"); } catch (err) { toast.error(err.message); } });
document.getElementById("dbSnapshotBtn")?.addEventListener("click", async () => { try { const pin = await askStepUpPin("download DB snapshot"); if (pin === null) return; const b = await finance.adminDbSnapshot(pin); triggerBlobDownload(b, "expense_tracker_snapshot.sqlite"); toast.show("DB snapshot downloaded"); } catch (err) { toast.error(err.message); } });

document.getElementById("bcTemplates")?.addEventListener("click", (e) => {
  const b = e.target.closest("[data-bct]");
  if (!b) return;
  const [title, msg] = b.dataset.bct.split("|");
  if (document.getElementById("bcTitle")) document.getElementById("bcTitle").value = title;
  if (document.getElementById("bcMessage")) document.getElementById("bcMessage").value = msg;
});

document.getElementById("broadcastForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { const pin = await askStepUpPin("dispatch broadcast alert"); if (pin === null) return; await finance.adminBroadcast(document.getElementById("bcTitle").value.trim(), document.getElementById("bcMessage").value.trim(), pin); e.target.reset(); toast.show("Broadcast dispatched to all users"); }
  catch (err) { toast.error(err.message); }
});

document.getElementById("adminUsersBody")?.addEventListener("click", async (e) => {
  const tog = e.target.closest("[data-toggle-user]");
  if (tog) { try { await finance.adminSetUserStatus(tog.dataset.toggleUser, tog.dataset.next === "true"); toast.show("Status updated"); await loadAdmin(); } catch (err) { toast.error(err.message); } return; }
  const role = e.target.closest("[data-role-user]");
  if (role) { try { const pin = await askStepUpPin("update this user's role"); if (pin === null) return; await finance.adminSetRole(role.dataset.roleUser, role.dataset.nextRole, pin.trim()); toast.show("Role updated"); await loadAdmin(); } catch (err) { toast.error(err.message); } return; }
  const rst = e.target.closest("[data-reset-pin]");
  if (rst) { try { await finance.adminResetPinLockout(rst.dataset.resetPin); toast.show("PIN lockout cleared"); } catch (err) { toast.error(err.message); } return; }
  const rev = e.target.closest("[data-revoke-sess]");
  if (rev) { try { await finance.adminRevokeSessions(rev.dataset.revokeSess); toast.show("User sessions revoked"); } catch (err) { toast.error(err.message); } return; }
  const del = e.target.closest("[data-del-user]");
  if (del) { try { const pin = await askStepUpPin("permanently delete this user", true); if (pin === null) return; await finance.adminDeleteUser(del.dataset.delUser, pin); toast.show("User deleted"); await loadAdmin(); } catch (err) { toast.error(err.message); } }
});

async function initAdminConsole() {
  const ok = await loadAdmin();
  if (ok) await loadExtendedAdminUtilities();
}
initAdminConsole();

document.getElementById("adminMlStats")?.addEventListener("click", async (e) => {
  const rev = e.target.closest("[data-fb-review]");
  if (rev) {
    try { await finance.adminReviewFeedback(rev.dataset.fbReview, rev.dataset.fbOk === "true"); toast.show("ML feedback reviewed"); await loadMlStats(); }
    catch (err) { toast.error(err.message); }
    return;
  }
  if (e.target.closest("#refreshMlLogsBtn")) { await loadMlStats(); toast.show("ML logs refreshed"); return; }
  if (e.target.closest("#mlTestPredBtn")) {
    const q = document.getElementById("mlTestPredInput")?.value.trim();
    if (!q) return;
    try {
      const r = await finance.adminTestPrediction(q);
      document.getElementById("mlTestPredOut").textContent = JSON.stringify(r);
    } catch (err) { toast.error(err.message); }
  }
});
document.getElementById("resilienceBody")?.addEventListener("click", async (e) => {
  if (e.target.closest("#syncPushHfBtn")) { try { await finance.syncPushHf(); toast.show("Pushed database to HF"); } catch (err) { toast.error(err.message); } }
  if (e.target.closest("#syncPullHfBtn")) { try { await finance.syncPullHf(); toast.show("Pulled database from HF"); } catch (err) { toast.error(err.message); } }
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

/* v73-admin-command-center */
let trendsChartInstance = null;

function openAdmModal(id) { const m = document.getElementById(id); if (m) { m.hidden = false; m.classList.add("open"); } }
function closeAdmModals() { document.querySelectorAll("#createUserModal, #inspectUserModal").forEach(m => { m.classList.remove("open"); m.hidden = true; }); }
document.querySelectorAll("[data-close-adm-modal]").forEach(b => b.addEventListener("click", closeAdmModals));
document.querySelectorAll("#createUserModal, #inspectUserModal").forEach(m => m.addEventListener("click", e => { if (e.target === m) closeAdmModals(); }));

document.getElementById("openCreateUserBtn")?.addEventListener("click", () => openAdmModal("createUserModal"));

document.getElementById("createUserForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await finance.adminCreateUser({
      name: document.getElementById("cuName").value.trim(),
      username: document.getElementById("cuUsername").value.trim(),
      email: document.getElementById("cuEmail").value.trim(),
      password: document.getElementById("cuPassword").value,
      role: document.getElementById("cuRole").value,
      initialPin: (document.getElementById("cuInitialPin")?.value || "").trim(),
      stepUpPin: (document.getElementById("cuStepUpPin")?.value || "").trim()
    });
    toast.show("Account provisioned successfully");
    closeAdmModals();
    e.target.reset();
    document.getElementById("adminRefreshBtn")?.click();
  } catch (err) {
    toast.error(err.message || "Failed to create user");
  }
});

// Add Inspect button to user rows via delegation on adminUsersBody
document.getElementById("adminUsersBody")?.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-inspect-uid]");
  if (!btn) return;
  const uid = btn.dataset.inspectUid;
  openAdmModal("inspectUserModal");
  const titleEl = document.getElementById("inspectUserTitle");
  const bodyEl = document.getElementById("inspectUserBody");
  if (titleEl) titleEl.textContent = `User #${uid} Forensics`;
  if (bodyEl) bodyEl.innerHTML = `<p style="color:var(--muted);">Loading full profile &amp; metrics…</p>`;
  try {
    const d = await finance.adminUserDetails(uid);
    const rows = Object.entries(d || {}).filter(([, v]) => v !== null && typeof v !== "object").map(([k, v]) =>
      `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:0.82rem;"><span style="color:var(--muted);">${esc(k)}</span><strong class="mono">${esc(String(v))}</strong></div>`
    ).join("");
    if (bodyEl) bodyEl.innerHTML = rows || "<p>No details returned.</p>";
  } catch (err) {
    if (bodyEl) bodyEl.innerHTML = `<p style="color:var(--outflow);">${esc(err.message || "Failed to load details")}</p>`;
  }
});



async function loadExtendedAdminUtilities() {
  // 1. Admin permissions badge
  try {
    const perm = await finance.adminMePermissions();
    const rb = document.getElementById("admRoleBadge");
    const pb = document.getElementById("admPermBadge");
    if (rb && perm?.role) rb.textContent = String(perm.role).replace(/^ROLE_/i, "");
    const perms = Array.isArray(perm?.permissions) ? perm.permissions : [];
    if (pb) pb.textContent = perms.length ? `${perms.length} active clearances` : "Verified Admin";
  } catch {
    const pb = document.getElementById("admPermBadge");
    if (pb) pb.textContent = session.role || "ADMIN";
  }

  // 2. Live Trends Chart (/api/admin/metrics/trends)
  try {
    const tr = await finance.adminTrends();
    const list = Array.isArray(tr) ? tr : (tr?.series || tr?.trends || tr?.monthly || []);
    const labels = list.length ? list.map((x, i) => x.label || x.month || x.date || `P${i + 1}`) : ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const expData = list.length ? list.map(x => Number(x.expenses ?? x.expenseCount ?? x.totalExpenses ?? x.value ?? 0)) : [0, 0, 0, 0, 0, 0];
    const usrData = list.length ? list.map(x => Number(x.users ?? x.newUsers ?? x.activeUsers ?? 0)) : [0, 0, 0, 0, 0, 0];
    const meta = document.getElementById("admTrendsMeta");
    if (meta) meta.textContent = `${labels.length} periods tracked`;
    const canvas = document.getElementById("adminTrendsChart");
    if (canvas && window.Chart) {
      trendsChartInstance?.destroy();
      trendsChartInstance = new window.Chart(canvas, {
        type: "line",
        data: {
          labels,
          datasets: [
            { label: "Expenses Activity", data: expData, borderColor: "#d4ae6d", backgroundColor: "rgba(212,174,109,0.16)", fill: true, tension: 0.35, borderWidth: 2 },
            { label: "User Growth", data: usrData, borderColor: "#4b9aab", backgroundColor: "rgba(75,154,171,0.14)", fill: true, tension: 0.35, borderWidth: 2 }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { labels: { color: "#cfd8dc", font: { size: 11 } } } },
          scales: {
            x: { ticks: { color: "#90a4ae", font: { size: 11 } }, grid: { color: "rgba(255,255,255,0.05)" } },
            y: { ticks: { color: "#90a4ae", font: { size: 11 } }, grid: { color: "rgba(255,255,255,0.06)" } }
          }
        }
      });
    }
  } catch {}

  // 3. Global Platform Ledger (/api/admin/expenses & /api/admin/incomes)
  try {
    const [exRaw, inRaw] = await Promise.all([finance.adminExpenses().catch(() => []), finance.adminIncomes().catch(() => [])]);
    const exps = unwrapList(exRaw);
    const incs = unwrapList(inRaw);
    const ec = document.getElementById("admExpCount");
    const ic = document.getElementById("admIncCount");
    if (ec) ec.textContent = String(exps.length);
    if (ic) ic.textContent = String(incs.length);
    const eb = document.getElementById("adminExpensesBody");
    const ib = document.getElementById("adminIncomesBody");
    if (eb) eb.innerHTML = exps.slice(0, 60).map(x => `<tr><td class="mono">${esc(String(x.expenseDate || x.date || "—").slice(0, 10))}</td><td>${esc(x.description || "—")}</td><td><span class="badge badge-sec">${esc(x.category || x.categoryName || "General")}</span></td><td class="mono" style="color:var(--outflow);">${esc(String(x.amount ?? 0))}</td></tr>`).join("") || `<tr><td colspan="4" style="color:var(--muted);">No platform expenses found.</td></tr>`;
    if (ib) ib.innerHTML = incs.slice(0, 60).map(x => `<tr><td class="mono">${esc(String(x.incomeDate || x.date || "—").slice(0, 10))}</td><td>${esc(x.source || x.description || "—")}</td><td><span class="badge badge-inflow">${esc(x.category || "Income")}</span></td><td class="mono" style="color:var(--inflow);">${esc(String(x.amount ?? 0))}</td></tr>`).join("") || `<tr><td colspan="4" style="color:var(--muted);">No platform incomes found.</td></tr>`;
  } catch {}

  // 4. Dedicated System Telemetry & Spring Logs Tab + Top KPI Sync
  try {
    const [tel, logsRaw, pendRaw] = await Promise.all([
      finance.adminTelemetry().catch(() => ({})),
      finance.adminSystemLogs().catch(() => []),
      finance.adminPendingFeedback().catch(() => [])
    ]);
    const pend = unwrapList(pendRaw);
    const mq = document.getElementById("admMlQueue");
    if (mq) mq.textContent = String(pend.length);

    const usedMb = tel?.usedMemoryMb ?? tel?.heapUsedMb ?? tel?.memoryUsedMb;
    const maxMb = tel?.maxMemoryMb ?? tel?.heapMaxMb ?? tel?.memoryMaxMb;
    const jm = document.getElementById("admJvmMem");
    const js = document.getElementById("admJvmSub");
    if (jm && usedMb != null) jm.textContent = `${Math.round(usedMb)} MB`;
    if (js && maxMb != null) js.textContent = `of ${Math.round(maxMb)} MB heap`;
    const up = document.getElementById("admUptimeSub");
    if (up && tel?.uptime) up.textContent = `Uptime: ${tel.uptime}`;

    const tg = document.getElementById("sysTelemetryGrid");
    if (tg) {
      const cards = Object.entries(tel || {}).filter(([, v]) => v !== null && typeof v !== "object").slice(0, 8);
      tg.innerHTML = cards.length ? cards.map(([k, v]) => `<div class="card" style="padding:12px 14px;"><div class="eyebrow">${esc(k.replace(/([A-Z])/g, " $1"))}</div><div class="mono" style="font-size:1.05rem;font-weight:600;margin-top:4px;">${esc(String(v))}</div></div>`).join("") : `<div class="plan-sub">Telemetry online</div>`;
    }

    const lines = Array.isArray(logsRaw) ? logsRaw : (Array.isArray(logsRaw?.logs) ? logsRaw.logs : String(logsRaw?.content || logsRaw || "").split(/\r?\n/).filter(Boolean));
    const con = document.getElementById("sysLogsConsole");
    if (con) {
      con.innerHTML = lines.slice(-160).reverse().map(line => {
        const txt = typeof line === "string" ? line : JSON.stringify(line);
        const m = txt.match(/^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}[^\s]*)\s+(ERROR|WARN|INFO|DEBUG|TRACE)\s+(.*)$/i);
        return m ? renderLogEntry({ ts: m[1], level: m[2].toUpperCase(), msg: m[3] }) : renderLogEntry({ msg: txt });
      }).join("") || `<div class="plan-sub">No system logs available yet.</div>`;
    }
  } catch {}
}

document.getElementById("adminLedgerSearch")?.addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll("#adminExpensesBody tr, #adminIncomesBody tr").forEach(tr => {
    tr.style.display = !q || tr.textContent.toLowerCase().includes(q) ? "" : "none";
  });
});

document.getElementById("sysLogSearch")?.addEventListener("input", (e) => {
  const q = e.target.value.trim().toLowerCase();
  document.querySelectorAll("#sysLogsConsole .log-entry").forEach(el => {
    el.style.display = !q || el.textContent.toLowerCase().includes(q) ? "" : "none";
  });
});

document.getElementById("refreshSysLogsBtn")?.addEventListener("click", loadExtendedAdminUtilities);

document.getElementById("exportLedgerJsonBtn")?.addEventListener("click", async () => {
  const pin = await askStepUpPin("export the full platform JSON ledger");
  if (pin === null) return;
  try {
    const data = await finance.adminExportJson(pin.trim());
    const blob = new Blob([typeof data === "string" ? data : JSON.stringify(data, null, 2)], { type: "application/json" });
    triggerBlobDownload(blob, `expense-tracker-ledger-${todayISO()}.json`);
    toast.show("Exported full platform JSON ledger");
  } catch (err) { toast.error(err.message || "Export failed"); }
});

document.getElementById("triggerSnapshotBtn")?.addEventListener("click", async () => {
  const pin = await askStepUpPin("trigger a database snapshot");
  if (!pin) return;
  try {
    await finance.adminTriggerSnapshot(pin.trim());
    toast.show("Database snapshot triggered");
  } catch (err) { toast.error(err.message || "Snapshot trigger failed"); }
});

// Utilities loaded after admin role verification in initAdminConsole()

// v78: Body-portaled fixed-position Actions dropdown (zero table-wrap clipping)
let _activePortalMenu = null;
let _activePortalHost = null;
function closeAdmActionMenu() {
  if (_activePortalMenu && _activePortalHost) {
    _activePortalMenu.hidden = true;
    _activePortalMenu.style.display = "none";
    _activePortalMenu.style.position = "absolute";
    _activePortalMenu.style.left = "";
    _activePortalMenu.style.top = "";
    _activePortalHost.appendChild(_activePortalMenu);
    _activePortalHost.querySelector("[data-adm-menu-btn]")?.setAttribute("aria-expanded", "false");
  }
  _activePortalMenu = null;
  _activePortalHost = null;
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-adm-menu-btn]");
  if (btn) {
    const wrap = btn.closest(".adm-act-wrap");
    const menu = wrap?.querySelector(".adm-act-menu") || (_activePortalHost === wrap ? _activePortalMenu : null);
    const sameOpen = _activePortalHost === wrap && _activePortalMenu && !_activePortalMenu.hidden;
    closeAdmActionMenu();
    if (menu && !sameOpen) {
      const r = btn.getBoundingClientRect();
      document.body.appendChild(menu);
      menu.hidden = false;
      menu.style.display = "grid";
      menu.style.position = "fixed";
      menu.style.zIndex = "9950";
      menu.style.right = "auto";
      const mw = 186, mh = menu.offsetHeight || 200;
      const left = Math.max(10, Math.min(window.innerWidth - mw - 10, r.right - mw));
      const top = (r.bottom + 6 + mh > window.innerHeight - 10) ? Math.max(10, r.top - mh - 6) : (r.bottom + 6);
      menu.style.left = `${Math.round(left)}px`;
      menu.style.top = `${Math.round(top)}px`;
      btn.setAttribute("aria-expanded", "true");
      _activePortalMenu = menu;
      _activePortalHost = wrap;
    }
    return;
  }
  if (_activePortalMenu && _activePortalMenu.contains(e.target)) {
    // Forward action clicks inside portaled menu to adminUsersBody handlers!
    const act = e.target.closest("[data-toggle-user], [data-role-user], [data-reset-pin], [data-revoke-sess], [data-del-user]");
    if (act) {
      closeAdmActionMenu();
      const tbody = document.getElementById("adminUsersBody");
      if (tbody) {
        const clone = act.cloneNode(true);
        clone.style.display = "none";
        tbody.appendChild(clone);
        clone.click();
        clone.remove();
      }
    }
    return;
  }
  closeAdmActionMenu();
});
window.addEventListener("scroll", closeAdmActionMenu, { passive: true });

document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeAdmActionMenu(); closeAdmModals(); } });
