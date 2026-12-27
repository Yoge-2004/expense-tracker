/**
 * @module ui/report-viewer-renderers
 * @description Built-in format renderers (HTML, PDF, CSV, JSON, XLSX) registered with `report-viewer`.
 */
import { esc } from "../../core/formatters.js";
import { colIndexToLetter, formatExcelNumber, parseXlsxBlob } from "./xlsx-parser.js";
import { enhanceHtmlForResponsivePreview } from "./report-viewer-styles.js";

const safeHex = (v) =>
  typeof v === "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v.trim()) ? v.trim() : "";

function buildCellStyle(cell, merge) {
  const xf = cell.xf;
  const cssParts = [];
  const safeBg = safeHex(xf?.bg);
  const safeFg = safeHex(xf?.font?.color);
  const safeBorder = safeHex(xf?.border?.color);
  if (safeBg) cssParts.push(`background-color:${safeBg}`);
  if (safeFg) cssParts.push(`color:${safeFg}`);
  if (xf?.font?.bold) cssParts.push("font-weight:700");
  if (xf?.font?.italic) cssParts.push("font-style:italic");
  if (xf?.font?.size && xf.font.size !== 10) {
    cssParts.push(`font-size:${Math.min(20, Math.max(11, Math.round(xf.font.size * 1.2)))}px`);
  }
  const rawAl = xf?.align || (cell.isNum ? "right" : "");
  const align = /^(left|center|right|justify|start|end)$/.test(rawAl) ? rawAl : "";
  if (align) cssParts.push(`text-align:${align}`);
  if (xf?.border?.hasSide && safeBorder) cssParts.push(`border-color:${safeBorder}`);
  if (xf?.wrap || (merge && merge.colspan > 1)) cssParts.push("white-space:normal");
  return cssParts.length ? ` style="${cssParts.join(";")}"` : "";
}

function renderWorksheetHtml(sh) {
  const colHeads = Array.from({ length: sh.maxCol }, (_, c) => {
    const w = sh.colWidths[c];
    return `<th${w ? ` style="min-width:${w}px"` : ""}>${colIndexToLetter(c)}</th>`;
  }).join("");
  const limitRows = Math.min(sh.rowCount, 400);
  const bodyRows = [];
  for (let rIdx = 0; rIdx < limitRows; rIdx++) {
    const rowCells = sh.rowMap.get(rIdx) || [];
    const rh = sh.rowHeights.get(rIdx);
    const tds = [];
    for (let c = 0; c < sh.maxCol; c++) {
      const key = `${rIdx},${c}`;
      if (sh.mergedCovered.has(key)) continue;
      const merge = sh.mergeOriginMap.get(key);
      const spanAttrs = merge
        ? `${merge.colspan > 1 ? ` colspan="${merge.colspan}"` : ""}${merge.rowspan > 1 ? ` rowspan="${merge.rowspan}"` : ""}`
        : "";
      const cell = rowCells[c];
      if (!cell) { tds.push(`<td${spanAttrs}></td>`); continue; }
      const displayVal = cell.isNum ? formatExcelNumber(cell.val, cell.xf?.numFmt) : cell.val;
      const styleAttr = buildCellStyle(cell, merge);
      tds.push(`<td${spanAttrs}${styleAttr} title="${esc(String(displayVal))}">${esc(String(displayVal))}</td>`);
    }
    bodyRows.push(`<tr${rh ? ` style="height:${rh}px"` : ""}><td class="rn">${rIdx + 1}</td>${tds.join("")}</tr>`);
  }
  const tblCls = sh.showGridLines ? "rpv-xlsx-tbl" : "rpv-xlsx-tbl no-grid";
  const emptyRow = `<tr><td colspan="${sh.maxCol + 1}" style="padding:18px;color:#64748b;">Empty worksheet</td></tr>`;
  return `<table class="${tblCls}"><thead><tr><th>#</th>${colHeads}</tr></thead><tbody>${bodyRows.join("") || emptyRow}</tbody></table>`;
}

/** Registers built-in HTML, PDF, CSV, JSON, and XLSX preview renderers on the supplied registry callback. */
export function registerBuiltInRenderers(registerPreviewRenderer) {
  registerPreviewRenderer("html", async ({ content, frame, xlsxWrap, setBlob }) => {
    frame.hidden = false;
    xlsxWrap.hidden = true;
    const rawHtml = content instanceof Blob ? await content.text() : (typeof content === "string" ? content : "");
    const enhanced = enhanceHtmlForResponsivePreview(rawHtml);
    setBlob(new Blob([enhanced], { type: "text/html;charset=utf-8" }));
    frame.removeAttribute("src");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.srcdoc = enhanced;
  });

  registerPreviewRenderer("pdf", async ({ content, title, filename, overlay, frame, pdfCard, xlsxWrap, dlBtn, setBlob }) => {
    xlsxWrap.hidden = true;
    const blob = content instanceof Blob ? content : new Blob([content], { type: "application/pdf" });
    const blobUrl = setBlob(blob);
    const isMobilePdf = window.matchMedia?.("(max-width: 768px), (pointer: coarse)").matches || navigator.pdfViewerEnabled === false;
    if (isMobilePdf && pdfCard) {
      frame.hidden = true;
      pdfCard.hidden = false;
      const kb = Math.max(1, Math.round(blob.size / 1024));
      overlay.querySelector("#rpvPdfTitle").textContent = filename || title;
      overlay.querySelector("#rpvPdfMeta").textContent = `PDF Document · ${kb} KB`;
      overlay.querySelector("#rpvPdfOpenBtn").onclick = () => { if (blobUrl) window.open(blobUrl, "_blank", "noopener"); };
      overlay.querySelector("#rpvPdfSaveBtn").onclick = () => dlBtn.click();
    } else {
      frame.hidden = false;
      frame.removeAttribute("srcdoc");
      frame.removeAttribute("sandbox");
      frame.src = `${blobUrl}#view=FitH`;
    }
  });

  registerPreviewRenderer("csv", async ({ content, frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob }) => {
    frame.hidden = true;
    xlsxWrap.hidden = false;
    const csvText = content instanceof Blob ? await content.text() : String(content || "");
    setBlob(new Blob([csvText], { type: "text/csv;charset=utf-8" }));
    const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
    const parsed = lines.slice(0, 300).map((line) => {
      const cols = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = !inQ;
        else if (ch === "," && !inQ) { cols.push(cur); cur = ""; }
        else cur += ch;
      }
      cols.push(cur);
      return cols;
    });
    const maxCol = Math.max(1, ...parsed.map((r) => r.length));
    xlsxTabs.innerHTML = `<span class="badge badge-sec mono">CSV · ${lines.length} rows</span>`;
    const colHeads = Array.from({ length: maxCol }, (_, c) => `<th>${colIndexToLetter(c)}</th>`).join("");
    const bodyRows = parsed.map((row, rIdx) => {
      const tds = Array.from({ length: maxCol }, (_, c) => {
        const val = row[c] ?? "";
        const isNum = rIdx > 0 && val !== "" && !Number.isNaN(Number(val));
        return `<td class="${isNum ? "num" : ""}" title="${esc(val)}">${esc(val)}</td>`;
      }).join("");
      return `<tr class="${rIdx === 0 ? "r-hdr" : ""}"><td class="rn">${rIdx + 1}</td>${tds}</tr>`;
    }).join("");
    xlsxScroll.innerHTML = `<table class="rpv-xlsx-tbl rpv-csv-tbl"><thead><tr><th>#</th>${colHeads}</tr></thead><tbody>${bodyRows}</tbody></table>`;
  });

  registerPreviewRenderer("json", async ({ content, frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob }) => {
    frame.hidden = true;
    xlsxWrap.hidden = false;
    const rawText = content instanceof Blob ? await content.text() : (typeof content === "string" ? content : JSON.stringify(content, null, 2));
    let pretty = rawText;
    try { pretty = JSON.stringify(JSON.parse(rawText), null, 2); } catch {}
    setBlob(new Blob([pretty], { type: "application/json;charset=utf-8" }));
    xlsxTabs.innerHTML = `<span class="badge badge-sec mono">JSON · ${Math.round(pretty.length / 1024) || 1} KB</span>`;
    xlsxScroll.innerHTML = `<pre style="margin:0;padding:16px;font-family:'IBM Plex Mono',monospace;font-size:0.78rem;line-height:1.5;color:#dbe7ee;white-space:pre-wrap;word-break:break-word;">${esc(pretty.slice(0, 120000))}</pre>`;
  });

  registerPreviewRenderer("xlsx", async ({ content, overlay, frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob }) => {
    frame.hidden = true;
    xlsxWrap.hidden = false;
    const downloadBlob = content instanceof Blob ? content : new Blob([content], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    setBlob(downloadBlob);
    xlsxTabs.innerHTML = `<span class="badge badge-sec">Parsing workbook…</span>`;
    xlsxScroll.replaceChildren();
    overlay.classList.add("open");
    if (!overlay.open && typeof overlay.showModal === "function") overlay.showModal();

    try {
      const sheets = await parseXlsxBlob(downloadBlob);
      const renderSheet = (idx) => {
        const sh = sheets[idx];
        if (!sh) return;
        xlsxTabs.querySelectorAll("[data-sh-idx]").forEach((b) => b.classList.toggle("active", Number(b.dataset.shIdx) === idx));
        xlsxScroll.innerHTML = renderWorksheetHtml(sh);
      };
      xlsxTabs.innerHTML = sheets.map((sh, i) => {
        const safeTab = safeHex(sh.tabColor);
        const accent = safeTab ? ` style="border-bottom-color:${safeTab}"` : "";
        return `<button type="button" class="slicer-pill ${i === 0 ? "active" : ""}" data-sh-idx="${i}"${accent}>${esc(sh.name)} (${sh.rowCount})</button>`;
      }).join("");
      xlsxTabs.onclick = (e) => {
        const b = e.target.closest("[data-sh-idx]");
        if (b) renderSheet(Number(b.dataset.shIdx));
      };
      if (sheets.length) renderSheet(0);
      else xlsxScroll.innerHTML = `<p style="padding:20px;color:#94a3b8;">No worksheets found. Click Download to open in Excel.</p>`;
    } catch (err) {
      console.warn("[ReportViewer] XLSX preview fallback:", err?.message || err);
      xlsxTabs.innerHTML = `<span class="badge badge-warn">Preview Fallback</span>`;
      xlsxScroll.innerHTML = `<p style="padding:20px;color:#cbd5e1;">Could not render workbook inline (${esc(err.message)}). Click <strong>Download</strong> above to open in Excel / LibreOffice.</p>`;
    }
  });
}
