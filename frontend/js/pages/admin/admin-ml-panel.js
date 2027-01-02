/**
 * @module pages/admin/admin-ml-panel
 * @description ML governance panel controller: model fleet telemetry, feedback review queue,
 * live prediction tester, and streaming retrain progress polling.
 */
import { esc } from "../../core/formatters.js";
import { unwrapList, formatPredictionOutput } from "./admin-logs.js";
import { formatMlLogLine, renderMlTqdmProgress } from "./admin-ml-telemetry.js";

function renderRunRow(r) {
  const statusStr = String(r.status || r.outcome || "RUN").toUpperCase();
  const badgeClass = (statusStr.includes("PROMOTED") || statusStr === "COMPLETED")
    ? "badge-inflow"
    : (statusStr.includes("FAIL") || statusStr.includes("TIMEOUT") || statusStr.includes("TIMED_OUT"))
      ? "badge-outflow"
      : "badge-warn";
  const samples = r.feedbackConsumed ?? r.samplesUsed;
  const meta = [
    r.modelVersion || r.revision || r.runId,
    r.accuracy != null ? `Acc: ${(Number(r.accuracy) <= 1 ? Number(r.accuracy) * 100 : Number(r.accuracy)).toFixed(1)}%` : null,
    samples != null ? `${samples} feedback` : null,
    r.trigger || null,
  ].filter(Boolean).join(" · ");
  const detail = r.message ? `<div class="plan-sub" style="margin-top:3px;word-break:break-word;">${esc(r.message)}</div>` : "";
  return `
    <div class="tx-row" style="min-height:48px;align-items:flex-start;gap:10px;">
      <div style="flex:1;min-width:0;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="badge ${badgeClass}">${esc(statusStr)}</span>
          ${meta ? `<span class="plan-sub mono">${esc(meta)}</span>` : ""}
        </div>
        ${detail}
      </div>
      <span class="mono plan-sub" style="white-space:nowrap;">${esc(r.timestamp || r.completedAt || r.startedAt || "")}</span>
    </div>`;
}

/**
 * Creates the ML governance panel controller.
 * @param {{ admin: object, toast: object }} deps
 */
export function createAdminMlPanel({ admin, toast }) {
  let mlRetrainPollTimer = null;
  let mlRetrainWasRunning = false;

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
                const summaryMsg = latest?.message ? ` — ${String(latest.message).slice(0, 120)}` : "";
                toast.show(latest ? `ML retraining finished: ${latest.status || "DONE"}${summaryMsg}` : "ML retraining finished");
                loadMlStats();
              }
            }
          } catch {}
        }, 1000);
      }
    } else if (mlRetrainPollTimer) {
      clearInterval(mlRetrainPollTimer);
      mlRetrainPollTimer = null;
      mlRetrainWasRunning = false;
    }
  }

  async function loadMlStats() {
    const el = document.getElementById("adminMlStats");
    if (!el) return;
    const prevTestVal = document.getElementById("mlTestPredInput")?.value || "";
    const prevTestOut = document.getElementById("mlTestPredOut")?.textContent || "";
    const prevBox = document.getElementById("mlLogScrollBox");
    const prevScrollTop = prevBox?.scrollTop ?? 0;
    const wasNearBottom = !prevBox || (prevBox.scrollHeight - prevBox.scrollTop - prevBox.clientHeight) < 80;
    const [stats, pendingRaw, logsMap] = await Promise.all([
      admin.mlStats().catch(() => ({})),
      admin.pendingFeedback().catch(() => []),
      admin.retrainLogs().catch(() => ({})),
    ]);
    const pending = unwrapList(pendingRaw);
    const conf = stats.averageConfidence != null ? `${(Number(stats.averageConfidence) * 100).toFixed(1)}%` : "--";
    const mlOnline = String(stats.status || "").toUpperCase() === "ONLINE" || String(logsMap?.automation?.status || "").includes("ACTIVE");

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

    const auto = logsMap?.automation || {};
    const autoHtml = Object.keys(auto).length ? `
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
        ${auto.schedule ? `<span class="badge">Cron: ${esc(auto.schedule)}</span>` : ""}
        ${auto.status ? `<span class="badge ${mlOnline ? "badge-inflow" : "badge-warn"}">${esc(auto.status)}</span>` : ""}
        ${auto.feedbackThreshold != null ? `<span class="badge">Threshold: ${esc(auto.currentEligibleFeedback ?? 0)} / ${esc(auto.feedbackThreshold)}</span>` : ""}
        ${auto.gateMinimumAccuracy != null ? `<span class="badge">Min Gate: ${(Number(auto.gateMinimumAccuracy) * 100).toFixed(0)}% Acc</span>` : ""}
      </div>` : "";

    const termStr = typeof logsMap?.terminalLogs === "string" ? logsMap.terminalLogs.trim() : "";
    const termLines = termStr ? termStr.split(/\r?\n/).filter(Boolean).slice(-100) : [];
    const progressHtml = renderMlTqdmProgress(logsMap, termLines);
    const termHtml = termLines.length
      ? `<div class="log-console" id="mlLogConsole">` + termLines.map(formatMlLogLine).join("") + `</div>`
      : `<div class="plan-sub mono" id="mlLogConsole">No FastAPI terminal log lines available yet.</div>`;

    const runs = Array.isArray(logsMap?.runs) ? logsMap.runs : [];
    const runsHtml = `
      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line-soft);">
        <div class="eyebrow" style="margin-bottom:6px;">Retraining Run History (${runs.length})</div>
        ${runs.length ? runs.slice(0, 10).map(renderRunRow).join("") : `<p class="plan-sub">No retraining runs recorded yet. Click Trigger Retrain to start a new run.</p>`}
      </div>`;

    el.innerHTML = `
      <div class="kpi-4" style="margin-bottom:14px;">
        <div class="card kpi-tile"><span class="eyebrow">Active Classifier</span><div class="kpi-val mono" style="font-size:1.15rem;">${esc(stats.activeModelVersion || "TF-IDF")}</div><div class="kpi-sub">FastAPI: ${mlOnline ? "ONLINE" : "OFFLINE"}</div></div>
        <div class="card kpi-tile"><span class="eyebrow">Total Feedback</span><div class="kpi-val mono" style="font-size:1.3rem;">${esc(stats.totalFeedbackCount ?? 0)}</div></div>
        <div class="card kpi-tile"><span class="eyebrow">Pending Review</span><div class="kpi-val mono" style="font-size:1.3rem;">${esc(stats.pendingFeedbackCount ?? pending.length)}</div></div>
        <div class="card kpi-tile"><span class="eyebrow">Avg Confidence</span><div class="kpi-val mono" style="font-size:1.3rem;">${esc(conf)}</div></div>
      </div>
      ${autoHtml}
      <div class="eyebrow" style="margin-bottom:8px;">Dynamic Model Fleet (${fleet.length} models)</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:16px;">${fleetHtml}</div>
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
        <div class="tx-scroll" id="mlLogScrollBox" style="max-height:280px;padding:12px 14px;border-radius:12px;background:var(--bg-input);border:1px solid rgba(var(--c4-rgb),0.18);">${termHtml}</div>
      </div>
      ${runsHtml}`;

    if (prevTestVal) { const inp = document.getElementById("mlTestPredInput"); if (inp) inp.value = prevTestVal; }
    if (prevTestOut) { const out = document.getElementById("mlTestPredOut"); if (out) out.textContent = prevTestOut; }
    const scrollBox = document.getElementById("mlLogScrollBox");
    if (scrollBox) {
      requestAnimationFrame(() => {
        scrollBox.scrollTop = wasNearBottom ? scrollBox.scrollHeight : prevScrollTop;
      });
    }
    syncMlRetrainPolling(logsMap);
  }

  function bindEvents() {
    document.getElementById("adminMlStats")?.addEventListener("click", async (e) => {
      const rev = e.target.closest("[data-fb-review]");
      if (rev) {
        try { await admin.reviewFeedback(rev.dataset.fbReview, rev.dataset.fbOk === "true"); toast.show("ML feedback reviewed"); await loadMlStats(); }
        catch (err) { toast.error(err.message); }
        return;
      }
      const refBtn = e.target.closest("#refreshMlLogsBtn");
      if (refBtn) {
        refBtn.disabled = true;
        refBtn.textContent = "Refreshing…";
        await loadMlStats();
        toast.show("ML logs refreshed");
        return;
      }
      if (e.target.closest("#mlTestPredBtn")) {
        const q = document.getElementById("mlTestPredInput")?.value.trim();
        if (!q) return;
        try { document.getElementById("mlTestPredOut").textContent = formatPredictionOutput(await admin.testPrediction(q)); }
        catch (err) { toast.error(err.message); }
      }
    });
  }

  function dispose() { if (mlRetrainPollTimer) { clearInterval(mlRetrainPollTimer); mlRetrainPollTimer = null; } }
  return { loadMlStats, isRetrainPolling: () => Boolean(mlRetrainPollTimer), bindEvents, dispose };
}
