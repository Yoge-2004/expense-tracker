/**
 * @module features/reports-plugin
 * @description Owns monthly/range report previews, downloads, email dispatch, CSV/statement imports, and the 12-month chip picker.
 * @exports initReportsAndTransfers
 */

/**
 * Registers report preview/download, import, and month-picker handlers.
 *
 * @param {object} deps
 * @param {object} deps.finance FinanceService instance
 * @param {object} deps.session SessionStore instance
 * @param {object} deps.toast ToastService instance
 * @param {Function} deps.openReportPreview Preview modal opener
 * @param {Function} deps.todayISO Local ISO date helper
 * @param {Function} deps.formatMoney Currency formatter
 * @param {Function} deps.esc HTML escaper
 * @param {Function} deps.refreshData Callback to reload dashboard snapshot
 */
export function initReportsAndTransfers({
  finance,
  session,
  toast,
  openReportPreview,
  todayISO,
  formatMoney,
  esc,
  refreshData,
}) {
  const currentMonth = () => document.getElementById("reportMonthInput")?.value || todayISO().slice(0, 7);

  async function previewHtmlStatement(filenamePrefix) {
    const ym = currentMonth();
    const raw = await finance.getMonthlyReportHtml(ym);
    const content = raw instanceof Blob ? await raw.text() : String(raw || "");
    await openReportPreview({
      title: `Monthly Statement (${ym})`,
      kind: "html",
      content,
      filename: `${filenamePrefix}-${ym}.html`,
    });
  }

  async function previewRange(fmt) {
    const from = document.getElementById("rangeFrom")?.value;
    const to = document.getElementById("rangeTo")?.value;
    if (!from || !to) {
      toast.error("Select From and To dates");
      return;
    }
    const kind = fmt === "excel" ? "xlsx" : fmt;
    const title = kind === "xlsx" ? `Range Workbook (${from} to ${to})` : `Range Report (${from} to ${to})`;
    const filename = `report-${from}-to-${to}.${kind}`;
    await runResumableExport({
      scope: "range",
      format: fmt,
      from,
      to,
      title,
      filename,
      fallbackFn: async () => {
        const blob = await finance.exportRangeBlob(from, to, fmt);
        await openReportPreview({ title, kind, content: blob, filename });
      },
    });
  }

  const bindAsync = (id, fn, fallbackMsg) => {
    document.getElementById(id)?.addEventListener("click", async () => {
      try {
        await fn();
      } catch (err) {
        toast.error(err.message || fallbackMsg);
      }
    });
  };

  // File import triggers & change listeners
  document.getElementById("actImportExp")?.addEventListener("click", () => document.getElementById("importExpensesFile")?.click());
  document.getElementById("actImportInc")?.addEventListener("click", () => document.getElementById("importIncomesFile")?.click());
  document.getElementById("actReconcile")?.addEventListener("click", () => document.getElementById("reconcileStmtFile")?.click());
  // Background Transfer Jobs panel (persisted on server so closing the browser tab never loses work)
  let transferPollTimer = null;
  let knownCompletedImports = new Set();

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

  async function refreshTransferJobs() {
    if (typeof finance.listTransferJobs !== "function") return;
    try {
      const jobs = await finance.listTransferJobs();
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
          refreshData();
        }
      }
    } catch {
      // Server may not expose /api/transfers yet; stay silent.
    }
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
          const blob = await finance.downloadTransferJob(jobId);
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

  async function runResumableExport({ scope, format, from = "", to = "", fallbackFn, title, filename }) {
    if (typeof finance.startExportJob === "function") {
      try {
        const job = await finance.startExportJob({ scope, format, from, to });
        toast.show("Export started in background — safe to close tab");
        void refreshTransferJobs();
        const done = await finance.waitForTransferJob(job.jobId, { onProgress: () => { void refreshTransferJobs(); } });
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
        if (err?.status !== 404 && err?.status !== 405 && err?.status !== 501) throw err;
      }
    }
    await fallbackFn();
  }

  window.addEventListener("beforeunload", () => {
    if (transferPollTimer) {
      clearInterval(transferPollTimer);
      transferPollTimer = null;
    }
  });
  void refreshTransferJobs();

  [["importExpensesFile", "expenses"], ["importIncomesFile", "incomes"], ["reconcileStmtFile", "statement"]].forEach(([id, kind]) => {
    document.getElementById(id)?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        if (typeof finance.startImportJob === "function") {
          const job = await finance.startImportJob(kind, f);
          toast.show(`Importing ${f.name} in background — safe to close tab`);
          void refreshTransferJobs();
          const done = await finance.waitForTransferJob(job.jobId, { onProgress: () => { void refreshTransferJobs(); } });
          void refreshTransferJobs();
          if (done?.status === "COMPLETED") {
            knownCompletedImports.add(done.jobId);
            toast.show(`Imported ${f.name}`);
            refreshData();
          } else if (done?.status === "FAILED") {
            toast.error(done.error || `Import of ${f.name} failed`);
          }
        } else {
          await finance.importFile(kind, f);
          toast.show(`Imported ${f.name}`);
          refreshData();
        }
      } catch (err) {
        toast.error(err.message);
      }
      e.target.value = "";
    });
  });

  // Preview-First Dialog before downloading any export format (HTML, PDF, Excel, CSV, JSON)
  document.querySelectorAll("[data-export]").forEach((btn) => btn.addEventListener("click", async () => {
    const [scope, fmt] = btn.dataset.export.split(":");
    const kind = fmt === "excel" ? "xlsx" : fmt;
    try {
      const blob = (scope === "report" && fmt === "html")
        ? await finance.getMonthlyReportHtml(currentMonth())
        : await finance.exportBlob(scope, fmt);
      const content = kind === "html" && blob instanceof Blob ? await blob.text() : blob;
      await openReportPreview({
        title: `${scope.charAt(0).toUpperCase() + scope.slice(1)} Export (${kind.toUpperCase()})`,
        kind,
        content,
        filename: `expense-tracker-${scope}.${kind}`,
      });
    } catch (err) {
      toast.error(err.message || "Export preview failed");
    }
  }));

  bindAsync("exportRangeExcelBtn", () => previewRange("excel"), "Range preview failed");
  bindAsync("exportRangePdfBtn", () => previewRange("pdf"), "Range preview failed");
  bindAsync("previewRangeExcelBtn", () => previewRange("excel"), "Could not load range Excel");
  bindAsync("previewRangePdfBtn", () => previewRange("pdf"), "Could not load range PDF");
  bindAsync("previewMonthlyHtmlBtn", () => previewHtmlStatement("expense-report"), "Could not load HTML report");
  bindAsync("downloadMonthlyHtmlBtn", () => previewHtmlStatement("monthly-report"), "Could not load HTML report");
  bindAsync("previewFullPdfBtn", async () => {
    const blob = await finance.exportBlob("report", "pdf");
    await openReportPreview({
      title: "Full Executive Financial Report (PDF)",
      kind: "pdf",
      content: blob,
      filename: "expense-tracker-report.pdf",
    });
  }, "Could not load PDF report");
  bindAsync("previewFullExcelBtn", async () => {
    const blob = await finance.exportBlob("report", "excel");
    await openReportPreview({
      title: "Full Executive Workbook (.xlsx)",
      kind: "xlsx",
      content: blob,
      filename: "expense-tracker-report.xlsx",
    });
  }, "Could not load Excel report");

  bindAsync("loadReportBtn", async () => {
    const r = await finance.getMonthlyReport(currentMonth());
    const body = document.getElementById("reportBody");
    if (body) {
      body.innerHTML = `<div class="mf-grid" style="margin-top:12px;">`
        + `<div class="mf-box"><div class="eyebrow">Income</div><div class="mf-val mono">${esc(formatMoney(r.totalIncome, session.currency))}</div></div>`
        + `<div class="mf-box"><div class="eyebrow">Expense</div><div class="mf-val mono">${esc(formatMoney(r.totalOutflow ?? r.totalExpense, session.currency))}</div></div>`
        + `<div class="mf-box"><div class="eyebrow">Net Savings</div><div class="mf-val mono">${esc(formatMoney(r.netCashFlow ?? r.netSavings, session.currency))}</div></div>`
        + `</div>`;
    }
  }, "Could not load monthly report");

  bindAsync("emailReportBtn", async () => {
    await finance.emailMonthlyReport(currentMonth());
    toast.show("Monthly report emailed");
  }, "Could not email monthly report");

  // Visual 12-Month + Year Chip Report Picker
  const yrWrap = document.getElementById("reportYearChips");
  const moWrap = document.getElementById("reportMonthGrid");
  const inp = document.getElementById("reportMonthInput");
  if (!yrWrap || !moWrap) return;
  let selYr = new Date().getFullYear();
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const renderPicker = () => {
    yrWrap.innerHTML = [selYr - 1, selYr, selYr + 1].map((y) => `<button type="button" class="slicer-pill ${y === selYr ? "active" : ""}" data-ryr="${y}">${y}</button>`).join("");
    moWrap.innerHTML = months.map((m, i) => `<button type="button" class="btn btn-xs" data-rmo="${String(i + 1).padStart(2, "0")}">${m}</button>`).join("");
  };
  yrWrap.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ryr]");
    if (b) {
      selYr = Number(b.dataset.ryr);
      renderPicker();
    }
  });
  moWrap.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rmo]");
    if (!b || !inp) return;
    inp.value = `${selYr}-${b.dataset.rmo}`;
    document.getElementById("loadReportBtn")?.click();
  });
  renderPicker();
}
