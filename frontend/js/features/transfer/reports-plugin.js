/**
 * @module features/reports-plugin
 * @description Owns monthly/range report previews, downloads, email dispatch, CSV/statement imports,
 * and the 12-month chip picker, delegating background transfer job tracking to `transfer-jobs-panel.js`.
 * @exports initReportsAndTransfers
 */
import { createTransferJobsController } from "./transfer-jobs-panel.js";

/**
 * Registers report preview/download, import, and month-picker handlers.
 */
import { resourcesAffectedBy } from "../../services/finance-service.js";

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
  const transfers = createTransferJobsController({
    finance,
    toast,
    openReportPreview,
    esc,
    refreshData,
  });
  const transferWaitController = new AbortController();
  window.addEventListener("pagehide", () => transferWaitController.abort(), { once: true });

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
    await transfers.runResumableExport({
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

  document.getElementById("actImportExp")?.addEventListener("click", () => document.getElementById("importExpensesFile")?.click());
  document.getElementById("actImportInc")?.addEventListener("click", () => document.getElementById("importIncomesFile")?.click());
  document.getElementById("actReconcile")?.addEventListener("click", () => document.getElementById("reconcileStmtFile")?.click());

  void transfers.refreshTransferJobs();

  [["importExpensesFile", "expenses"], ["importIncomesFile", "incomes"], ["reconcileStmtFile", "statement"]].forEach(([id, kind]) => {
    document.getElementById(id)?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        if (typeof finance.startImportJob === "function") {
          const job = await finance.startImportJob(kind, f);
          toast.show(`Importing ${f.name} in background — safe to close tab`);
          void transfers.refreshTransferJobs();
          const done = await finance.waitForTransferJob(job.jobId, {
            signal: transferWaitController.signal,
            onProgress: () => { void transfers.refreshTransferJobs(); },
          });
          void transfers.refreshTransferJobs();
          if (done?.status === "COMPLETED") {
            transfers.markCompletedImport(done.jobId);
            toast.show(`Imported ${f.name}`);
            refreshData(resourcesAffectedBy(kind));
          } else if (done?.status === "FAILED") {
            toast.error(done.error || `Import of ${f.name} failed`);
          }
        } else {
          await finance.importFile(kind, f);
          toast.show(`Imported ${f.name}`);
          refreshData(resourcesAffectedBy(kind));
        }
      } catch (err) {
        toast.error(err.message);
      }
      e.target.value = "";
    });
  });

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
    if (b) { selYr = Number(b.dataset.ryr); renderPicker(); }
  });
  moWrap.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rmo]");
    if (!b || !inp) return;
    inp.value = `${selYr}-${b.dataset.rmo}`;
    document.getElementById("loadReportBtn")?.click();
  });
  renderPicker();
}
