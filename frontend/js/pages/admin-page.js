/**
 * @module pages/admin-page
 * @description Multi-tab administrative console connecting to Spring Boot /api/admin/* endpoints for users, metrics, ML governance, resilience, and broadcasts.
 */
import { EventBus } from "../core/event-bus.js";
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { esc, todayISO } from "../core/formatters.js";
import { AdminService } from "../services/admin-service.js";
import { unwrapList, renderLogEntry, renderStructuredLogLine, formatUptime, formatPredictionOutput } from "./admin/admin-logs.js";
import { createAdminTabRegistry, applyRbacMatrix } from "./admin/admin-tabs.js";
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

const adminTabs = createAdminTabRegistry("adminTabs")
  .register("audit", loadAudit)
  .register("ml", loadMlStats)
  .register("resilience", loadResilience);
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

async function loadAudit() {
  const el = document.getElementById("auditLogsBody"); if (!el) return;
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

async function loadMlStats() {
  const el = document.getElementById("adminMlStats"); if (!el) return;
  const prevTestVal = document.getElementById("mlTestPredInput")?.value || "";
  const prevTestOut = document.getElementById("mlTestPredOut")?.textContent || "";
  const [stats, pendingRaw, logsMap] = await Promise.all([
    admin.mlStats().catch(() => ({})),
    admin.pendingFeedback().catch(() => []),
    admin.retrainLogs().catch(() => ({})),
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
    const accRaw = fm.accuracy != null && fm.accuracy !== "" ? Number(String(fm.accuracy).replace("%", "").trim()) : Number.NaN;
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

  // 3) Line-by-Line FastAPI / Python Terminal System Logs + Live tqdm Progress Renderer
  const termStr = typeof logsMap?.terminalLogs === "string" ? logsMap.terminalLogs.trim() : "";
  const termLines = termStr ? termStr.split(/\r?\n/).filter(Boolean).slice(-100) : [];
  const progressHtml = renderMlTqdmProgress(logsMap, termLines);
  const termHtml = termLines.length
    ? `<div class="log-console" id="mlLogConsole">` + termLines.map(formatMlLogLine).join("") + `</div>`
    : `<div class="plan-sub mono" id="mlLogConsole">No FastAPI terminal log lines available yet.</div>`;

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
        <input id="mlTestPredInput" class="input" style="flex:1;min-width:180px;" spellcheck="false" autocomplete="off" placeholder="Test description (e.g. Swiggy biryani 420)…" />
        <button type="button" id="mlTestPredBtn" class="btn btn-sm">Run Test</button>
      </div>
      <div id="mlTestPredOut" class="plan-sub" style="margin-top:8px;"></div>
    </div>

    <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line-soft);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <span class="eyebrow">FastAPI &amp; Python ML System Logs</span>
        <button type="button" id="refreshMlLogsBtn" class="btn btn-xs">Refresh Logs</button>
      </div>
      <div id="mlProgressMount">${progressHtml}</div>
      <div class="tx-scroll" id="mlLogScrollBox" style="max-height:280px;padding:12px 14px;border-radius:12px;background:var(--bg-input);border:1px solid rgba(var(--c4-rgb),0.18);">
        ${termHtml}
      </div>
    </div>
    ${runsHtml}`;

  if (prevTestVal) {
    const inp = document.getElementById("mlTestPredInput");
    if (inp) inp.value = prevTestVal;
  }
  if (prevTestOut) {
    const out = document.getElementById("mlTestPredOut");
    if (out) out.textContent = prevTestOut;
  }
  const scrollBox = document.getElementById("mlLogScrollBox");
  if (scrollBox) requestAnimationFrame(() => { scrollBox.scrollTop = scrollBox.scrollHeight; });
  syncMlRetrainPolling(logsMap);
}

let mlRetrainPollTimer = null;
let mlRetrainWasRunning = false;

function stripAnsi(str) {
  return String(str || "")
    .replace(/\u001B\[[0-?]*[ -/]*[@-~]|\u001B[@-Z\\-_]/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

function formatMlLogLine(line) {
  const trimmed = stripAnsi(line).trim();
  const tsMatch = trimmed.match(/^\[?(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2})(?:\.\d+)?Z?\]?/);
  let rest = tsMatch ? trimmed.slice(tsMatch[0].length).trimStart() : trimmed;
  const hasBracket = rest.startsWith("[");
  if (hasBracket) rest = rest.slice(1);
  const lvlMatch = rest.match(/^(ERROR|WARNING|WARN|INFO|DEBUG|TRACE|SUCCESS|CRITICAL)\b/i);
  if (lvlMatch) {
    let msg = rest.slice(lvlMatch[0].length);
    if (hasBracket && msg.startsWith("]")) msg = msg.slice(1);
    if (msg.startsWith(":")) msg = msg.slice(1);
    msg = msg.trimStart();
    return renderLogEntry({ ts: tsMatch ? tsMatch[1] : "", level: lvlMatch[1].toUpperCase(), msg: msg || line });
  }
  return renderLogEntry({ level: "", ts: tsMatch ? tsMatch[1] : "", msg: rest || line });
}

function parseLatestTqdm(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const clean = stripAnsi(lines[i] || "").replace(/^\[[^\]]+\]\s*/, "").trim();
    const pctMatch = clean.match(/^(.*?):?\s*(\d{1,3})%\|[^|]*\|\s*(.+)$/);
    if (pctMatch) {
      const pct = Math.max(0, Math.min(100, Number(pctMatch[2])));
      return {
        stage: (pctMatch[1] || "Training").replace(/:+$/, "").trim() || "Training",
        percent: pct,
        detail: pctMatch[3].trim(),
        indeterminate: false
      };
    }
    const rateMatch = clean.match(/^(.*?):\s*(\d+[\d,.]*\s+\S+)\s*\[([^\]]+)\]/);
    if (rateMatch && /\/(s|it|chunks|stage)/i.test(rateMatch[3])) {
      return {
        stage: rateMatch[1].trim() || "Preparing data",
        percent: null,
        detail: `${rateMatch[2]} [${rateMatch[3]}]`,
        indeterminate: true
      };
    }
  }
  return null;
}

function renderMlTqdmProgress(logsMap, termLines) {
  const inProgress = Boolean(logsMap?.inProgress);
  const tqdm = parseLatestTqdm(termLines);
  if (!inProgress && !tqdm) return "";
  const pct = tqdm && !tqdm.indeterminate ? tqdm.percent : null;
  const stage = tqdm ? tqdm.stage : (inProgress ? "Initializing retraining pipeline" : "Last recorded stage");
  const detail = tqdm ? tqdm.detail : (inProgress ? "Waiting for first progress update…" : "");
  const runMeta = logsMap?.activeRunId ? ` · ${logsMap.activeRunId}` : "";
  const barWidth = pct != null ? `${pct}%` : "100%";
  const barOpacity = pct != null ? "1" : "0.45";
  return `
    <div class="card" style="padding:12px 14px !important;margin-bottom:10px;border:1px solid rgba(var(--c4-rgb),0.28);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="badge ${inProgress ? "badge-warn" : "badge-inflow"}">${inProgress ? "RUNNING LIVE" : "LAST STAGE"}</span>
          <strong style="font-size:0.8rem;">${esc(stage)}</strong>
        </div>
        <span class="mono plan-sub">${pct != null ? `${pct}%` : "Working"}${esc(runMeta)}</span>
      </div>
      <div style="height:8px;width:100%;border-radius:999px;background:var(--bg-input);overflow:hidden;border:1px solid var(--line-soft);">
        <div style="height:100%;width:${barWidth};opacity:${barOpacity};background:var(--c4, #3b82f6);transition:width 0.35s ease;"></div>
      </div>
      ${detail ? `<div class="mono plan-sub" style="margin-top:6px;font-size:0.72rem;">${esc(detail)}</div>` : ""}
    </div>`;
}

function syncMlRetrainPolling(logsMap) {
  const inProgress = Boolean(logsMap?.inProgress);
  const btn = document.getElementById("triggerRetrainBtn");
  if (btn) {
    btn.disabled = inProgress;
    btn.textContent = inProgress ? "Training in progress…" : "Trigger Retrain";
  }
  if (inProgress) {
    mlRetrainWasRunning = true;
    if (!mlRetrainPollTimer) {
      mlRetrainPollTimer = setInterval(async () => {
        const mount = document.getElementById("mlProgressMount");
        const scrollBox = document.getElementById("mlLogScrollBox");
        if (!mount || !scrollBox) {
          clearInterval(mlRetrainPollTimer);
          mlRetrainPollTimer = null;
          return;
        }
        try {
          const fresh = await admin.retrainLogs();
          const freshStr = typeof fresh?.terminalLogs === "string" ? fresh.terminalLogs.trim() : "";
          const freshKey = `${fresh?.status || ""}|${fresh?.inProgress ? 1 : 0}|${freshStr.length}|${freshStr.slice(-160)}`;
          if (scrollBox.dataset.lastKey !== freshKey) {
            scrollBox.dataset.lastKey = freshKey;
            const freshLines = freshStr ? freshStr.split(/\r?\n/).filter(Boolean).slice(-100) : [];
            const wasNearBottom = (scrollBox.scrollHeight - scrollBox.scrollTop - scrollBox.clientHeight) < 80;
            mount.innerHTML = renderMlTqdmProgress(fresh, freshLines);
            scrollBox.innerHTML = freshLines.length
              ? `<div class="log-console" id="mlLogConsole">` + freshLines.map(formatMlLogLine).join("") + `</div>`
              : `<div class="plan-sub mono" id="mlLogConsole">Waiting for live training output…</div>`;
            if (wasNearBottom) scrollBox.scrollTop = scrollBox.scrollHeight;
          }
          if (!fresh?.inProgress) {
            clearInterval(mlRetrainPollTimer);
            mlRetrainPollTimer = null;
            if (mlRetrainWasRunning) {
              mlRetrainWasRunning = false;
              const latest = Array.isArray(fresh?.runs) && fresh.runs.length ? fresh.runs[0] : null;
              toast.show(latest ? `ML retraining finished: ${latest.status || "DONE"}` : "ML retraining finished");
              loadMlStats();
            }
          }
        } catch {
          // Keep polling quietly on transient network hiccups
        }
      }, 1000);
    }
  } else if (mlRetrainPollTimer) {
    clearInterval(mlRetrainPollTimer);
    mlRetrainPollTimer = null;
    mlRetrainWasRunning = false;
  }
}

async function loadResilience() {
  const el = document.getElementById("resilienceBody"); if (!el) return;
  const activeResLvl = el.querySelector('[data-log-filter="#springLogConsole"] .slicer-pill.active')?.dataset?.lvl || "all";
  const [st, tel, sysLogsRaw, hfSt] = await Promise.all([
    admin.resilienceStatus().catch(() => ({})),
    admin.telemetry().catch(() => ({})),
    admin.systemLogs().catch(() => []),
    admin.syncHfStatus().catch(() => ({})),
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
  if (activeResLvl && activeResLvl !== "all") {
    const btn = el.querySelector(`[data-log-filter="#springLogConsole"] [data-lvl="${activeResLvl}"]`);
    if (btn) btn.click();
  }
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.getElementById("adminRefreshBtn")?.addEventListener("click", async () => { await void initAdminConsole(); toast.show("Admin telemetry refreshed"); });
document.getElementById("purgeCacheBtn")?.addEventListener("click", async () => { try { await admin.purgeCache(); toast.show("Backend cache purged"); } catch (err) { toast.error(err.message); } });
document.getElementById("exportAuditBtn")?.addEventListener("click", async () => { try { const b = await admin.exportAuditLogs(); triggerBlobDownload(b, "audit-logs.csv"); toast.show("Audit logs exported"); } catch (err) { toast.error(err.message); } });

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
document.getElementById("triggerRetrainBtn")?.addEventListener("click", async () => {
  try {
    const pin = await askStepUpPin("trigger ML retraining");
    if (pin === null) return;
    const res = await admin.mlRetrain(pin);
    toast.show(res?.status === "RUNNING" ? "ML retraining started — streaming live progress" : "ML retraining triggered");
    await loadMlStats();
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
  try { const pin = await askStepUpPin("dispatch broadcast alert"); if (pin === null) return; await admin.broadcast(document.getElementById("bcTitle").value.trim(), document.getElementById("bcMessage").value.trim(), pin, document.getElementById("bcAudience")?.value || "ALL"); e.target.reset(); toast.show("Broadcast dispatched to all users"); }
  catch (err) { toast.error(err.message); }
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

async function initAdminConsole() {
  const ok = await loadAdmin();
  _adminHasAccess = Boolean(ok);
  if (ok) {
    await loadExtendedAdminUtilities();
    const activeTab = adminTabs.getActiveTab();
    if (activeTab === "audit") await loadAudit();
    else if (activeTab === "ml") await loadMlStats();
    else if (activeTab === "resilience") await loadResilience();
    startAdminLiveRefresh();
  }
}
void initAdminConsole();

document.getElementById("adminMlStats")?.addEventListener("click", async (e) => {
  const rev = e.target.closest("[data-fb-review]");
  if (rev) {
    try { await admin.reviewFeedback(rev.dataset.fbReview, rev.dataset.fbOk === "true"); toast.show("ML feedback reviewed"); await loadMlStats(); }
    catch (err) { toast.error(err.message); }
    return;
  }
  if (e.target.closest("#refreshMlLogsBtn")) { await loadMlStats(); toast.show("ML logs refreshed"); return; }
  if (e.target.closest("#mlTestPredBtn")) {
    const q = document.getElementById("mlTestPredInput")?.value.trim();
    if (!q) return;
    try {
      const r = await admin.testPrediction(q);
      document.getElementById("mlTestPredOut").textContent = formatPredictionOutput(r);
    } catch (err) { toast.error(err.message); }
  }
});
document.getElementById("resilienceBody")?.addEventListener("click", async (e) => {
  if (e.target.closest("#syncPushHfBtn")) { try { await admin.syncPushHf(); toast.show("Pushed database to HF"); } catch (err) { toast.error(err.message); } }
  if (e.target.closest("#syncPullHfBtn")) { try { await admin.syncPullHf(); toast.show("Pulled database from HF"); } catch (err) { toast.error(err.message); } }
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

const admDialogs = Array.from(document.querySelectorAll("#createUserModal, #inspectUserModal"));
admDialogs.forEach(m => {
  m.addEventListener("close", () => {
    m.classList.remove("open");
    m.returnValue = "";
  });
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (ev) => {
      const box = m.querySelector(".modal-box");
      const r = (box || m).getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    let pressedOutside = false;
    m.addEventListener("pointerdown", (ev) => { pressedOutside = outside(ev); });
    m.addEventListener("pointerup", (ev) => { if (pressedOutside && outside(ev) && m.open) m.close(); });
  }
});
function openAdmModal(id) {
  const m = document.getElementById(id);
  if (!m) return;
  m.classList.add("open");
  if (!m.open && typeof m.showModal === "function") m.showModal();
  setTimeout(() => m.querySelector("input:not([type=hidden]),button,select")?.focus(), 40);
}
function closeAdmModals() {
  admDialogs.forEach(m => {
    if (m.open && typeof m.close === "function") m.close();
    else m.classList.remove("open");
  });
}
document.querySelectorAll("[data-close-adm-modal]").forEach(b => b.addEventListener("click", closeAdmModals));

document.getElementById("openCreateUserBtn")?.addEventListener("click", () => openAdmModal("createUserModal"));

document.getElementById("createUserForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await admin.createUser({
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
    const d = await admin.userDetails(uid);
    const rows = Object.entries(d || {}).filter(([, v]) => v !== null && typeof v !== "object").map(([k, v]) =>
      `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);font-size:0.82rem;"><span style="color:var(--muted);">${esc(k)}</span><strong class="mono">${esc(String(v))}</strong></div>`
    ).join("");
    if (bodyEl) bodyEl.innerHTML = rows || "<p>No details returned.</p>";
  } catch (err) {
    if (bodyEl) bodyEl.innerHTML = `<p style="color:var(--outflow);">${esc(err.message || "Failed to load details")}</p>`;
  }
});



async function loadExtendedAdminUtilities() {
  // 1. Admin permissions badge & RBAC UI gating
  try {
    applyRbacMatrix(await admin.mePermissions(), session.role || "ADMIN");
  } catch {
    applyRbacMatrix(null, session.role || "ADMIN");
  }

  // 2. Live Trends Chart (/api/admin/metrics/trends)
  try {
    const tr = await admin.trends();
    const list = Array.isArray(tr) ? tr : (tr?.series || tr?.trends || tr?.monthly || []);
    const labels = list.length ? list.map((x, i) => x.label || x.month || x.date || `P${i + 1}`) : ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const expData = list.length ? list.map(x => Number(x.expenses ?? x.expenseCount ?? x.totalExpenses ?? x.value ?? 0)) : [0, 0, 0, 0, 0, 0];
    const usrData = list.length ? list.map(x => Number(x.users ?? x.newUsers ?? x.activeUsers ?? 0)) : [0, 0, 0, 0, 0, 0];
    const meta = document.getElementById("admTrendsMeta");
    if (meta) meta.textContent = `${labels.length} periods tracked`;
    const canvas = document.getElementById("adminTrendsChart");
    if (canvas && window.Chart) {
      if (trendsChartInstance) {
        trendsChartInstance.data.labels = labels;
        trendsChartInstance.data.datasets[0].data = expData;
        trendsChartInstance.data.datasets[1].data = usrData;
        trendsChartInstance.update("none");
      } else {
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
    }
  } catch {}

  // 3. Global Platform Ledger (/api/admin/expenses & /api/admin/incomes)
  try {
    const [exRaw, inRaw] = await Promise.all([admin.expenses().catch(() => []), admin.incomes().catch(() => [])]);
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
    applyLedgerFilter();
  } catch {}

  // 4. Dedicated System Telemetry & Spring Logs Tab + Top KPI Sync
  try {
    const [tel, logsRaw, pendRaw] = await Promise.all([
      admin.telemetry().catch(() => ({})),
      admin.systemLogs().catch(() => []),
      admin.pendingFeedback().catch(() => [])
    ]);
    const pend = unwrapList(pendRaw);
    const mq = document.getElementById("admMlQueue");
    if (mq) mq.textContent = String(pend.length);

    const heapUsed = Number(tel?.heapUsedMb ?? tel?.usedMemoryMb ?? tel?.memoryUsedMb ?? 0);
    const heapMax = Number(tel?.heapMaxMb ?? tel?.maxMemoryMb ?? tel?.memoryMaxMb ?? 0);
    const physUsed = Number(tel?.physicalRamUsedMb ?? 0);
    const physTotal = Number(tel?.physicalRamTotalMb ?? 0);
    const fmtMem = (mb) => mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;

    const jm = document.getElementById("admJvmMem");
    const js = document.getElementById("admJvmSub");
    if (jm) {
      jm.textContent = physTotal > 0 ? `${fmtMem(physUsed)} / ${fmtMem(physTotal)}` : `${Math.round(heapUsed)} MB`;
    }
    if (js) {
      const cpuPart = tel?.systemCpuPercent != null ? `CPU ${Number(tel.systemCpuPercent).toFixed(1)}%` : null;
      const heapPart = heapMax > 0 ? `JVM ${Math.round(heapUsed)}/${Math.round(heapMax)} MB` : null;
      js.textContent = [cpuPart, heapPart].filter(Boolean).join(" · ") || "Container + JVM RAM";
    }
    const up = document.getElementById("admUptimeSub");
    const upText = formatUptime(tel);
    if (up && upText) up.textContent = upText;

    const tg = document.getElementById("sysTelemetryGrid");
    if (tg && tel && Object.keys(tel).length) {
      const pct = (u, t) => (t > 0 ? Math.min(100, Math.round((u / t) * 100)) : 0);
      const ramPct = pct(physUsed, physTotal);
      const heapPct = pct(heapUsed, heapMax);
      const diskUsed = Number(tel.diskUsedGb ?? 0);
      const diskTotal = Number(tel.diskTotalGb ?? 0);
      const diskFree = Number(tel.diskFreeGb ?? Math.max(0, diskTotal - diskUsed));
      const diskPct = pct(diskUsed, diskTotal);
      const bar = (p, color = "var(--c4)") =>
        `<div style="height:5px;width:100%;border-radius:999px;background:var(--bg-input);overflow:hidden;margin-top:6px;"><div style="height:100%;width:${p}%;background:${p >= 85 ? "var(--outflow)" : color};border-radius:999px;"></div></div>`;

      const tiles = [
        {
          label: "Container / System RAM",
          val: physTotal > 0 ? `${fmtMem(physUsed)} / ${fmtMem(physTotal)}` : "--",
          sub: physTotal > 0 ? `${ramPct}% used · ${fmtMem(Math.max(0, physTotal - physUsed))} free` : "Probing OS RAM",
          barHtml: physTotal > 0 ? bar(ramPct, "var(--inflow)") : ""
        },
        {
          label: "JVM Heap Memory",
          val: heapMax > 0 ? `${Math.round(heapUsed)} / ${Math.round(heapMax)} MB` : "--",
          sub: `${heapPct}% heap · Non-heap ${Math.round(Number(tel.nonHeapMemoryMb ?? 0))} MB`,
          barHtml: heapMax > 0 ? bar(heapPct, "var(--c4)") : ""
        },
        {
          label: "CPU Utilization",
          val: `${Number(tel.systemCpuPercent ?? 0).toFixed(1)}% Sys`,
          sub: `JVM ${Number(tel.processCpuPercent ?? 0).toFixed(1)}% · ${tel.availableProcessors ?? "--"} vCPUs`,
          barHtml: bar(Math.min(100, Math.round(Number(tel.systemCpuPercent ?? 0))), "var(--c1)")
        },
        {
          label: "Disk Storage",
          val: diskTotal > 0 ? `${diskUsed} / ${diskTotal} GB` : "--",
          sub: diskTotal > 0 ? `${diskPct}% used · ${diskFree} GB free` : "Probing storage",
          barHtml: diskTotal > 0 ? bar(diskPct, "var(--c2)") : ""
        },
        {
          label: "Threads & Runtime",
          val: `${tel.liveThreadCount ?? "--"} live / ${tel.peakThreadCount ?? "--"} peak`,
          sub: `Java ${tel.jvmVersion || "--"} · VThreads ${tel.virtualThreadsEnabled ? "ON" : "OFF"}`,
          barHtml: ""
        },
        {
          label: "Database & Hikari Pool",
          val: `${tel.hikariActiveConnections ?? 0} active / ${tel.hikariTotalConnections ?? 0} total`,
          sub: `${tel.databaseProductName || "DB"} · Max pool ${tel.hikariMaxPoolSize ?? 10}`,
          barHtml: ""
        },
        {
          label: "OS & Uptime",
          val: upText ? upText.replace(/^Uptime:\s*/i, "") : `${tel.uptimeSeconds ?? 0}s`,
          sub: `${tel.osName || "Linux"} · Cache ${tel.cacheSize ?? 0}`,
          barHtml: ""
        }
      ];
      tg.innerHTML = tiles.map(t => `
        <div class="card" style="padding:12px 14px;">
          <div class="eyebrow">${esc(t.label)}</div>
          <div class="mono" style="font-size:0.98rem;font-weight:600;margin-top:4px;word-break:break-word;">${esc(t.val)}</div>
          <div class="plan-sub mono" style="font-size:0.7rem;margin-top:3px;">${esc(t.sub)}</div>
          ${t.barHtml}
        </div>`).join("");
    }

    const lines = Array.isArray(logsRaw) ? logsRaw : (Array.isArray(logsRaw?.logs) ? logsRaw.logs : String(logsRaw?.content || logsRaw || "").split(/\r?\n/).filter(Boolean));
    const con = document.getElementById("sysLogsConsole");
    if (con) {
      con.innerHTML = lines.slice(-160).reverse().map(renderStructuredLogLine).join("") || `<div class="plan-sub">No system logs available yet.</div>`;
      applySysLogFilter();
    }
  } catch {}
}

function applyLedgerFilter() {
  const q = (document.getElementById("adminLedgerSearch")?.value || "").trim().toLowerCase();
  document.querySelectorAll("#adminExpensesBody tr, #adminIncomesBody tr").forEach(tr => {
    tr.style.display = !q || tr.textContent.toLowerCase().includes(q) ? "" : "none";
  });
}
function applySysLogFilter() {
  const q = (document.getElementById("sysLogSearch")?.value || "").trim().toLowerCase();
  document.querySelectorAll("#sysLogsConsole .log-entry").forEach(el => {
    el.style.display = !q || el.textContent.toLowerCase().includes(q) ? "" : "none";
  });
}
document.getElementById("adminLedgerSearch")?.addEventListener("input", applyLedgerFilter);
document.getElementById("sysLogSearch")?.addEventListener("input", applySysLogFilter);

document.getElementById("refreshSysLogsBtn")?.addEventListener("click", loadExtendedAdminUtilities);

document.getElementById("exportLedgerJsonBtn")?.addEventListener("click", async () => {
  const pin = await askStepUpPin("export the full platform JSON ledger");
  if (pin === null) return;
  try {
    const data = await admin.exportJson(pin.trim());
    const blob = new Blob([typeof data === "string" ? data : JSON.stringify(data, null, 2)], { type: "application/json" });
    triggerBlobDownload(blob, `expense-tracker-ledger-${todayISO()}.json`);
    toast.show("Exported full platform JSON ledger");
  } catch (err) { toast.error(err.message || "Export failed"); }
});

document.getElementById("triggerSnapshotBtn")?.addEventListener("click", async () => {
  const pin = await askStepUpPin("trigger a database snapshot");
  if (!pin) return;
  try {
    await admin.triggerSnapshot(pin.trim());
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

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]")) {
    closeAdmActionMenu();
  }
});


/* v1.5.0: Live Auto-Refresh Engine (8s visible-tab polling, zero-flicker updates) */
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
  if (document.querySelector("dialog[open]") || _activePortalMenu) return;

  _adminLiveInFlight = true;
  try {
    const activeTab = adminTabs.getActiveTab();
    const activeEl = document.activeElement;
    const isTypingInPanel = activeEl && /^(INPUT|TEXTAREA|SELECT)$/.test(activeEl.tagName);

    // Always refresh KPIs, telemetry, trends, and Spring logs
    const ok = await loadAdmin();
    if (!ok) {
      _adminHasAccess = false;
      return;
    }
    await loadExtendedAdminUtilities();

    // Also refresh whichever secondary tab is currently visible
    if (activeTab === "audit") {
      await loadAudit();
    } else if (activeTab === "resilience") {
      await loadResilience();
    } else if (activeTab === "ml" && !mlRetrainPollTimer && !isTypingInPanel) {
      await loadMlStats();
    }

    const now = new Date();
    const stamp = now.toTimeString().slice(0, 8);
    updateLiveBadgeUi(stamp);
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
  if (mlRetrainPollTimer) { clearInterval(mlRetrainPollTimer); mlRetrainPollTimer = null; }
});
