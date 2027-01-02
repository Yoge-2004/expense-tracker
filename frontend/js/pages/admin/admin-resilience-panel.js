/**
 * @module pages/admin/admin-resilience-panel
 * @description Resilience, failover, Hikari DB pool, HF sync, and Spring Boot system log panel.
 */
import { esc } from "../../core/formatters.js";
import { unwrapList, renderLogEntry } from "./admin-logs.js";

/**
 * Creates the resilience and failover telemetry panel controller.
 * @param {{ admin: object, toast: object }} deps
 */
export function createAdminResiliencePanel({ admin, toast }) {
  async function loadResilience() {
    const el = document.getElementById("resilienceBody");
    if (!el) return;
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
          ${sysLogs.slice(-80).reverse().map(l => renderLogEntry({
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

  async function runSyncAction(btn, busyLabel, startMsg, actionFn, fallbackOkMsg) {
    if (!btn || btn.disabled) return;
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = busyLabel;
    toast.show(startMsg);
    try {
      const res = await actionFn();
      toast.show(res?.message || fallbackOkMsg);
      await loadResilience();
    } catch (err) {
      toast.error(err?.message || "Sync request failed");
    } finally {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = origText;
      }
    }
  }

  function bindEvents() {
    document.getElementById("resilienceBody")?.addEventListener("click", (e) => {
      const pushBtn = e.target.closest("#syncPushHfBtn");
      if (pushBtn) {
        void runSyncAction(pushBtn, "Pushing…", "Pushing database to HF…", () => admin.syncPushHf(), "Pushed database to HF");
        return;
      }
      const pullBtn = e.target.closest("#syncPullHfBtn");
      if (pullBtn) {
        void runSyncAction(pullBtn, "Pulling…", "Pulling database from HF…", () => admin.syncPullHf(), "Pulled database from HF");
      }
    });
  }

  return { loadResilience, bindEvents };
}
