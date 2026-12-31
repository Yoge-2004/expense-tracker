/**
 * @module features/transfer-jobs-panel
 * @description Server-backed background export/import job polling, panel rendering, and resumable export runner.
 * @exports createTransferJobsController
 */
import { resourcesAffectedBy } from "../../services/finance-service.js";

export function createTransferJobsController({
  finance,
  toast,
  openReportPreview,
  esc,
  refreshData,
}) {
  let transferPollTimer = null;
  let refreshSequence = 0;
  let pollController = new AbortController();
  // Recreated when the page is restored from the back/forward cache so waits started afterwards are not pre-aborted.
  let transferWaitController = new AbortController();
  const knownCompletedImports = new Set();

  function ensureTransferPanel() {
    let panel = document.getElementById("bgTransferJobsPanel");
    if (panel) return panel;
    const host = document.getElementById("reportBody")?.parentElement
      || document.querySelector("[data-tab-panel='reports'], #tab-reports, #reportsSection")
      || document.querySelector("main");
    if (!host) return null;
    panel = document.createElement("div");
    panel.id = "bgTransferJobsPanel";
    panel.style.cssText = "margin-top:14px;display:none;";
    host.prepend(panel);
    return panel;
  }

  function renderTransferJobs(jobs) {
    const panel = ensureTransferPanel();
    if (!panel) return;
    if (!jobs || jobs.length === 0) {
      panel.style.display = "none";
      panel.replaceChildren();
      return;
    }
    panel.style.display = "block";
    panel.innerHTML = `
      <div class="card" style="padding:14px 16px;border:1px solid var(--border-accent, rgba(199,154,62,0.35));border-radius:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <div>
            <strong style="font-size:0.9rem;">Background Exports &amp; Imports</strong>
            <div style="font-size:0.75rem;opacity:0.72;">Runs on server — safe to close this tab and return later</div>
          </div>
          <button type="button" class="btn btn-xs" data-bg-refresh="1">Refresh</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${jobs.slice(0, 6).map((j) => {
            const isActive = j.status === "QUEUED" || j.status === "RUNNING";
            const label = esc(j.filename || `${j.type} ${j.scope} (${j.format})`);
            const stage = esc(j.error || j.stage || j.status);
            const pct = Math.max(0, Math.min(100, Number(j.progress) || 0));
            return `
              <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  <div style="min-width:0;flex:1;">
                    <div style="font-weight:600;font-size:0.84rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${label}</div>
                    <div style="font-size:0.74rem;opacity:0.75;">${esc(j.status)} · ${stage}</div>
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    ${j.downloadReady ? `<button type="button" class="btn btn-xs btn-primary" data-bg-download="${esc(j.jobId)}" data-bg-name="${esc(j.filename || "export.bin")}">Download</button>` : ""}
                    <button type="button" class="btn btn-xs" data-bg-cancel="${esc(j.jobId)}">${isActive ? "Cancel" : "Dismiss"}</button>
                  </div>
                </div>
                ${isActive ? `<div style="margin-top:7px;height:4px;border-radius:99px;background:rgba(255,255,255,0.08);overflow:hidden;"><div style="width:${pct}%;height:100%;background:var(--gold,#C79A3E);transition:width 0.3s;"></div></div>` : ""}
              </div>`;
          }).join("")}
        </div>
      </div>`;

    panel.querySelector("[data-bg-refresh]")?.addEventListener("click", () => { void refreshTransferJobs(); });
    panel.querySelectorAll("[data-bg-download]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.getAttribute("data-bg-download");
        const fname = btn.getAttribute("data-bg-name") || "export.bin";
        try {
          const result = await finance.downloadTransferJobToFile
            ? await finance.downloadTransferJobToFile(jobId, fname)
            : { blob: await finance.downloadTransferJob(jobId) };
          if (result?.saved || result?.cancelled) return;
          const blob = result?.blob ?? result;
          const ext = (fname.split(".").pop() || "bin").toLowerCase();
          await openReportPreview({ title: fname, kind: ext, content: blob, filename: fname });
        } catch (err) {
          toast.error(err.message || "Download failed");
        }
      });
    });
    panel.querySelectorAll("[data-bg-cancel]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const jobId = btn.getAttribute("data-bg-cancel");
        try {
          await finance.cancelTransferJob(jobId);
          await refreshTransferJobs();
        } catch (err) {
          toast.error(err.message || "Could not update job");
        }
      });
    });
  }

  async function refreshTransferJobs() {
    if (typeof finance.listTransferJobs !== "function" || document.hidden) return;
    if (pollController.signal.aborted) pollController = new AbortController();
    const sequence = ++refreshSequence;
    try {
      const jobs = await finance.listTransferJobs({ signal: pollController.signal });
      if (sequence !== refreshSequence || pollController.signal.aborted) return;
      if (!Array.isArray(jobs)) return;
      renderTransferJobs(jobs);
      const hasActive = jobs.some((j) => j.status === "QUEUED" || j.status === "RUNNING");
      if (hasActive && !transferPollTimer) {
        transferPollTimer = setInterval(() => { void refreshTransferJobs(); }, 1800);
      } else if (!hasActive && transferPollTimer) {
        clearInterval(transferPollTimer);
        transferPollTimer = null;
      }
      for (const j of jobs) {
        if (j.type === "IMPORT" && j.status === "COMPLETED" && !knownCompletedImports.has(j.jobId)) {
          knownCompletedImports.add(j.jobId);
          refreshData(resourcesAffectedBy(j.scope));
        }
      }
    } catch {
      // Server may not expose /api/transfers yet; stay silent.
    }
  }

  function stopTransferPolling() {
    refreshSequence++;
    if (transferPollTimer) {
      clearInterval(transferPollTimer);
      transferPollTimer = null;
    }
    pollController.abort();
  }

  async function runResumableExport({ scope, format, from = "", to = "", fallbackFn, title, filename }) {
    if (typeof finance.startExportJob === "function") {
      try {
        const job = await finance.startExportJob({ scope, format, from, to });
        toast.show("Export started in background — safe to close tab");
        void refreshTransferJobs();
        const done = await finance.waitForTransferJob(job.jobId, {
          signal: transferWaitController.signal,
          onProgress: () => { void refreshTransferJobs(); },
        });
        void refreshTransferJobs();
        if (done?.status === "COMPLETED" && done.downloadReady) {
          const blob = await finance.downloadTransferJob(done.jobId);
          const kind = format === "excel" ? "xlsx" : format;
          await openReportPreview({ title, kind, content: blob, filename: done.filename || filename });
          return;
        }
        if (done?.status === "CANCELLED") {
          toast.show("Export cancelled");
          return;
        }
        throw new Error(done?.error || "Background export failed");
      } catch (err) {
        // The page is being hidden or unloaded; the server-side job keeps running and stays listed in the panel.
        if (err?.name === "AbortError") return;
        if (err?.status !== 404 && err?.status !== 405 && err?.status !== 501) throw err;
      }
    }
    await fallbackFn();
  }

  window.addEventListener("pagehide", () => {
    stopTransferPolling();
    transferWaitController.abort();
  });
  window.addEventListener("pageshow", (event) => {
    if (!event?.persisted) return;
    transferWaitController = new AbortController();
    pollController = new AbortController();
    void refreshTransferJobs();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopTransferPolling();
    else {
      pollController = new AbortController();
      void refreshTransferJobs();
    }
  });

  return {
    refreshTransferJobs,
    runResumableExport,
    markCompletedImport: (jobId) => knownCompletedImports.add(jobId),
    /** Abort signal for foreground waits; renewed after a back/forward-cache restore. */
    get waitSignal() { return transferWaitController.signal; },
  };
}
