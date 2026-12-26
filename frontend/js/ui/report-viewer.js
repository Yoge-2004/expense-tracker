/**
 * @module ui/report-viewer
 * @description Responsive In-Browser Report Viewer with Open/Closed format renderer registry (HTML, PDF, CSV, JSON, XLSX).
 * @exports openReportPreview
 * @exports registerPreviewRenderer
 */
import { esc } from "../core/formatters.js";
import { colIndexToLetter, formatExcelNumber, parseXlsxBlob } from "./xlsx-parser.js";

let _activeBlobUrl = null;
const PREVIEW_RENDERERS = new Map();

/**
 * Registers a pluggable renderer strategy for a specific report preview format (OCP extension point).
 *
 * @param {string} kind - Report format key (e.g., `"html"`, `"pdf"`, `"xlsx"`, `"csv"`).
 * @param {Function} handler - Renderer callback receiving container element and report payload.
 * @returns {void}
 */
export function registerPreviewRenderer(kind, handler) {
  if (kind && typeof handler === "function") {
    PREVIEW_RENDERERS.set(String(kind).toLowerCase(), handler);
  }
}

function ensureViewerStyles() {
  if (document.getElementById("etReportViewerStyles")) return;
  const st = document.createElement("style");
  st.id = "etReportViewerStyles";
  st.textContent = `
    #reportPreviewOverlay {
      border: 0;
      padding: 18px;
      margin: 0;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      background: transparent;
      color: inherit;
    }
    #reportPreviewOverlay[open] {
      display: flex;
      align-items: center;
      justify-content: center;
    }
    #reportPreviewOverlay::backdrop {
      background: rgba(6, 10, 14, 0.84);
      backdrop-filter: blur(12px);
      overflow: hidden;
      overscroll-behavior: contain;
    }
    .rpv-shell {
      width: min(1240px, 96vw);
      height: min(900px, 90dvh);
      border-radius: 20px;
      background: #11181c;
      border: 1px solid rgba(212, 174, 109, 0.34);
      box-shadow: 0 32px 80px -16px rgba(0, 0, 0, 0.88);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .rpv-bar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; flex-wrap: wrap;
      padding: 12px 16px;
      background: #162026;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .rpv-stage {
      flex: 1; min-height: 0;
      display: flex; justify-content: center; align-items: stretch;
      background: #0b1114;
      padding: 12px;
      overflow: hidden;
    }
    .rpv-frame {
      width: 100%; height: 100%;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 12px;
      background: #ffffff;
      transition: width 0.22s ease;
    }
    .rpv-stage[data-vw="tablet"] .rpv-frame { width: min(768px, 100%); }
    .rpv-stage[data-vw="mobile"] .rpv-frame { width: min(390px, 100%); }
    .rpv-xlsx-wrap {
      width: 100%; height: 100%;
      display: flex; flex-direction: column;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 12px;
      background: #f8fafc;
      overflow: hidden;
    }
    .rpv-xlsx-tabs {
      display: flex; gap: 6px; padding: 8px 12px;
      background: #162026;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      overflow-x: auto; flex-shrink: 0;
    }
    .rpv-xlsx-scroll {
      flex: 1; min-height: 0; overflow: auto;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-x pan-y;
      background: #ffffff;
    }
    .rpv-xlsx-tbl {
      border-collapse: collapse; width: max-content; min-width: 100%;
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif; font-size: 12.5px;
      color: #0f172a; background: #ffffff;
      table-layout: auto;
    }
    .rpv-xlsx-tbl th {
      position: sticky; top: 0; z-index: 2;
      background: #e2e8f0; color: #334155;
      padding: 5px 10px; border: 1px solid #cbd5e1;
      font-family: "IBM Plex Mono", monospace; font-size: 0.7rem; font-weight: 700; text-align: center;
    }
    .rpv-xlsx-tbl td {
      padding: 6px 10px; border: 1px solid #e2e8f0;
      vertical-align: middle; line-height: 1.35;
      white-space: nowrap;
    }
    .rpv-xlsx-tbl.no-grid td { border-color: transparent; }
    .rpv-xlsx-tbl th:first-child,
    .rpv-xlsx-tbl td.rn {
      position: sticky; left: 0; z-index: 3;
      background: #f1f5f9 !important; color: #64748b !important; text-align: center;
      font-family: "IBM Plex Mono", monospace; font-size: 0.7rem; font-weight: 600; width: 42px; min-width: 42px;
      border: 1px solid #cbd5e1 !important;
    }
    .rpv-xlsx-tbl th:first-child { z-index: 4; background: #e2e8f0 !important; }
    .rpv-xlsx-tabs .slicer-pill {
      min-height: 36px; flex-shrink: 0;
      border-bottom: 3px solid transparent;
    }
    .rpv-pdf-card {
      width: min(440px, 100%);
      margin: auto;
      padding: 24px 20px;
      border-radius: 18px;
      background: #162026;
      border: 1px solid rgba(212, 174, 109, 0.34);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 12px;
      color: #f3eee4;
    }
    .rpv-pdf-card[hidden] { display: none !important; }
    .rpv-pdf-icon {
      width: 56px; height: 56px; border-radius: 14px;
      display: grid; place-items: center;
      background: rgba(214, 123, 99, 0.16); color: #d67b63;
      border: 1px solid rgba(214, 123, 99, 0.36);
    }
    .rpv-pdf-actions {
      display: grid; grid-template-columns: 1fr; gap: 10px; width: 100%; margin-top: 6px;
    }
    .rpv-bar-head { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; }
    .rpv-bar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .rpv-xlsx-tbl.rpv-csv-tbl { background: #0f161a; color: #e6eef2; }
    .rpv-xlsx-tbl.rpv-csv-tbl td { border-color: rgba(255, 255, 255, 0.08); }
    .rpv-xlsx-tbl.rpv-csv-tbl tr:nth-child(even) td:not(.rn) { background: rgba(255, 255, 255, 0.02); }
    .rpv-xlsx-tbl.rpv-csv-tbl tr.r-hdr td:not(.rn) { background: rgba(75, 154, 171, 0.16); font-weight: 700; color: #f6f1e6; }
    .rpv-xlsx-tbl td.num { text-align: right; font-family: "IBM Plex Mono", monospace; }
    @media (max-width: 768px) {
      #reportPreviewOverlay { padding: 0; }
      #reportPreviewOverlay::backdrop { backdrop-filter: none; background: #0b1114; }
      .rpv-shell { width: 100vw; height: 100dvh; border-radius: 0; border: none; box-shadow: none; }
      .rpv-bar { flex-direction: column; align-items: stretch; gap: 10px; padding: 10px 12px; }
      .rpv-bar-actions { justify-content: space-between; width: 100%; }
      .rpv-bar-actions .btn { flex: 1; min-height: 38px; justify-content: center; font-size: 0.78rem; padding: 7px 10px; }
      #rpvPrintBtn { display: none; }
      #rpvCloseBtn { width: 38px !important; height: 38px !important; flex: 0 0 38px !important; }
      .rpv-stage { padding: 8px; }
      .rpv-vw-pills { display: none !important; }
    }
  `;
  document.head.appendChild(st);
}

function enhanceHtmlForResponsivePreview(rawHtml) {
  const responsiveFix = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https:; font-src data: https:;">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  html, body { max-width: 100% !important; width: 100% !important; margin: 0 !important; overflow-x: hidden !important; box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; line-height: 1.5; }
  *, *::before, *::after { box-sizing: border-box; max-width: 100%; overflow-wrap: anywhere; }
  img, svg, canvas { max-width: 100% !important; height: auto !important; }
  table { width: 100% !important; max-width: 100% !important; border-collapse: collapse; display: block; overflow-x: auto; -webkit-overflow-scrolling: touch; }
  @media (max-width: 720px) {
    body { padding: 14px 12px 32px !important; font-size: 14px !important; }
    h1 { font-size: 1.3rem !important; line-height: 1.25 !important; }
    h2 { font-size: 1.08rem !important; }
    .container, .wrapper, .report-container, main, section, header, [style*="width:"] {
      width: 100% !important; min-width: 0 !important; max-width: 100% !important;
    }
    .grid, .cards, .summary-grid, .stats-grid, [style*="grid-template-columns"] {
      grid-template-columns: 1fr !important; gap: 10px !important;
    }
    .row, .flex, [style*="display:flex"], [style*="display: flex"] {
      flex-wrap: wrap !important;
    }
    th, td { padding: 8px 9px !important; font-size: 12.5px !important; white-space: nowrap; }
  }
</style>`;
  if (/<head[^>]*>/i.test(rawHtml)) return rawHtml.replace(/<head[^>]*>/i, (m) => `${m}\n${responsiveFix}`);
  return `<!DOCTYPE html><html><head>${responsiveFix}</head><body>${rawHtml}</body></html>`;
}

const safeHex = (v) => (typeof v === "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v.trim()) ? v.trim() : "");

// Built-in format renderers registered via OCP registry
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
  const lines = csvText.replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim());
  const parsed = lines.slice(0, 300).map(line => {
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
  const maxCol = Math.max(1, ...parsed.map(r => r.length));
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
      xlsxTabs.querySelectorAll("[data-sh-idx]").forEach(b => b.classList.toggle("active", Number(b.dataset.shIdx) === idx));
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
          const xf = cell.xf;
          const displayVal = cell.isNum ? formatExcelNumber(cell.val, xf?.numFmt) : cell.val;
          const cssParts = [];
          const safeBg = safeHex(xf?.bg);
          const safeFg = safeHex(xf?.font?.color);
          const safeBorder = safeHex(xf?.border?.color);
          if (safeBg) cssParts.push(`background-color:${safeBg}`);
          if (safeFg) cssParts.push(`color:${safeFg}`);
          if (xf?.font?.bold) cssParts.push("font-weight:700");
          if (xf?.font?.italic) cssParts.push("font-style:italic");
          if (xf?.font?.size && xf.font.size !== 10) cssParts.push(`font-size:${Math.min(20, Math.max(11, Math.round(xf.font.size * 1.2)))}px`);
          const rawAl = xf?.align || (cell.isNum ? "right" : "");
          const align = /^(left|center|right|justify|start|end)$/.test(rawAl) ? rawAl : "";
          if (align) cssParts.push(`text-align:${align}`);
          if (xf?.border?.hasSide && safeBorder) cssParts.push(`border-color:${safeBorder}`);
          if (xf?.wrap || (merge && merge.colspan > 1)) cssParts.push("white-space:normal");
          const styleAttr = cssParts.length ? ` style="${cssParts.join(";")}"` : "";
          tds.push(`<td${spanAttrs}${styleAttr} title="${esc(String(displayVal))}">${esc(String(displayVal))}</td>`);
        }
        bodyRows.push(`<tr${rh ? ` style="height:${rh}px"` : ""}><td class="rn">${rIdx + 1}</td>${tds.join("")}</tr>`);
      }
      const tblCls = sh.showGridLines ? "rpv-xlsx-tbl" : "rpv-xlsx-tbl no-grid";
      xlsxScroll.innerHTML = `<table class="${tblCls}"><thead><tr><th>#</th>${colHeads}</tr></thead><tbody>${bodyRows.join("") || `<tr><td colspan="${sh.maxCol + 1}" style="padding:18px;color:#64748b;">Empty worksheet</td></tr>`}</tbody></table>`;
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
    xlsxTabs.innerHTML = `<span class="badge badge-warn">Preview Fallback</span>`;
    xlsxScroll.innerHTML = `<p style="padding:20px;color:#cbd5e1;">Could not render workbook inline (${esc(err.message)}). Click <strong>Download</strong> above to open in Excel / LibreOffice.</p>`;
  }
});

function ensureOverlay() {
  let overlay = document.getElementById("reportPreviewOverlay");
  if (overlay) return overlay;
  overlay = document.createElement("dialog");
  overlay.id = "reportPreviewOverlay";
  overlay.setAttribute("closedby", "any");
  overlay.setAttribute("aria-labelledby", "rpvTitle");
  overlay.innerHTML = `
    <div class="rpv-shell">
      <div class="rpv-bar">
        <div class="rpv-bar-head">
          <span id="rpvBadge" class="badge badge-warn mono">HTML</span>
          <strong id="rpvTitle" class="serif" style="font-size:1.12rem;color:#f3eee4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;">Report Preview</strong>
          <button type="button" id="rpvCloseBtn" class="btn btn-icon" aria-label="Close Preview" style="width:36px;height:36px;">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        <div class="rpv-bar-actions">
          <div class="slicer-pills rpv-vw-pills" id="rpvVwPills">
            <button type="button" class="slicer-pill active" data-rpv-vw="full">Full</button>
            <button type="button" class="slicer-pill" data-rpv-vw="tablet">Tablet</button>
            <button type="button" class="slicer-pill" data-rpv-vw="mobile">Mobile</button>
          </div>
          <button type="button" id="rpvPrintBtn" class="btn btn-xs">Print</button>
          <button type="button" id="rpvNewTabBtn" class="btn btn-xs">New Tab</button>
          <button type="button" id="rpvDownloadBtn" class="btn btn-primary btn-xs">Download</button>
        </div>
      </div>
      <div id="rpvStage" class="rpv-stage" data-vw="full">
        <iframe id="rpvFrame" class="rpv-frame" title="Live Report Preview" sandbox="allow-same-origin allow-modals"></iframe>
        <div id="rpvPdfFallback" class="rpv-pdf-card" hidden>
          <div class="rpv-pdf-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>
          </div>
          <strong id="rpvPdfTitle" style="font-size:1.05rem;">PDF Statement Ready</strong>
          <div id="rpvPdfMeta" class="mono" style="font-size:0.78rem;color:#9eb0b8;">Ready to view or save</div>
          <p style="margin:0;font-size:0.82rem;color:#c6c0b4;line-height:1.45;">Mobile browsers open PDF documents in the native viewer for sharp pinch-zoom and sharing.</p>
          <div class="rpv-pdf-actions">
            <button type="button" id="rpvPdfOpenBtn" class="btn btn-primary">Open PDF Viewer</button>
            <button type="button" id="rpvPdfSaveBtn" class="btn">Download PDF</button>
          </div>
        </div>
        <div id="rpvXlsxWrap" class="rpv-xlsx-wrap" hidden>
          <div id="rpvXlsxTabs" class="rpv-xlsx-tabs"></div>
          <div id="rpvXlsxScroll" class="rpv-xlsx-scroll"></div>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const cleanup = () => {
    overlay.classList.remove("open");
    overlay.returnValue = "";
    const fr = overlay.querySelector("#rpvFrame");
    if (fr) { fr.removeAttribute("srcdoc"); fr.src = "about:blank"; }
    const sc = overlay.querySelector("#rpvXlsxScroll");
    if (sc) sc.replaceChildren();
    if (_activeBlobUrl) { URL.revokeObjectURL(_activeBlobUrl); _activeBlobUrl = null; }
  };
  const close = () => {
    if (overlay.open && typeof overlay.close === "function") overlay.close();
    else cleanup();
  };
  overlay.addEventListener("close", cleanup);
  overlay.querySelector("#rpvCloseBtn")?.addEventListener("click", close);
  if (!("closedBy" in HTMLDialogElement.prototype)) {
    const outside = (e) => {
      const shell = overlay.querySelector(".rpv-shell");
      const r = (shell || overlay).getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    overlay.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
    overlay.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e)) close(); });
  }
  overlay.querySelector("#rpvVwPills")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rpv-vw]");
    if (!b) return;
    overlay.querySelectorAll("[data-rpv-vw]").forEach(x => x.classList.toggle("active", x === b));
    const st = overlay.querySelector("#rpvStage");
    if (st) st.dataset.vw = b.dataset.rpvVw;
  });
  return overlay;
}

/**
 * Opens the full-screen report preview modal and renders HTML, PDF, CSV, or Excel blobs inline.
 *
 * @param {object} options - Preview configuration (`title`, `kind`, `content`, `filename`).
 * @returns {Promise<void>} Resolves once the preview modal is mounted and rendered.
 */
export async function openReportPreview({ title = "Financial Report", kind = "html", content, filename = "report" }) {
  ensureViewerStyles();
  if (_activeBlobUrl) { URL.revokeObjectURL(_activeBlobUrl); _activeBlobUrl = null; }

  const overlay = ensureOverlay();
  const normKind = String(kind || "html").toLowerCase();
  const badge = overlay.querySelector("#rpvBadge");
  const titleEl = overlay.querySelector("#rpvTitle");
  const frame = overlay.querySelector("#rpvFrame");
  const pdfCard = overlay.querySelector("#rpvPdfFallback");
  const xlsxWrap = overlay.querySelector("#rpvXlsxWrap");
  const xlsxTabs = overlay.querySelector("#rpvXlsxTabs");
  const xlsxScroll = overlay.querySelector("#rpvXlsxScroll");
  const vwPills = overlay.querySelector("#rpvVwPills");
  const printBtn = overlay.querySelector("#rpvPrintBtn");
  const newTabBtn = overlay.querySelector("#rpvNewTabBtn");
  const dlBtn = overlay.querySelector("#rpvDownloadBtn");

  if (badge) badge.textContent = normKind.toUpperCase();
  if (titleEl) titleEl.textContent = title;
  if (vwPills) vwPills.style.display = normKind === "html" ? "" : "none";
  if (newTabBtn) newTabBtn.style.display = ["xlsx", "csv", "json"].includes(normKind) ? "none" : "";
  if (pdfCard) pdfCard.hidden = true;

  const setBlob = (blob) => {
    if (_activeBlobUrl) URL.revokeObjectURL(_activeBlobUrl);
    _activeBlobUrl = URL.createObjectURL(blob);
    return _activeBlobUrl;
  };

  const renderer = PREVIEW_RENDERERS.get(normKind);
  if (renderer) {
    await renderer({ content, title, filename, overlay, frame, pdfCard, xlsxWrap, xlsxTabs, xlsxScroll, dlBtn, setBlob });
  }

  printBtn.onclick = () => {
    if (["xlsx", "csv", "json"].includes(normKind)) { window.print(); return; }
    try { frame.contentWindow?.focus(); frame.contentWindow?.print(); }
    catch { window.open(_activeBlobUrl, "_blank", "noopener"); }
  };
  newTabBtn.onclick = () => { if (_activeBlobUrl) window.open(_activeBlobUrl, "_blank", "noopener"); };
  dlBtn.onclick = () => {
    const a = document.createElement("a");
    a.href = _activeBlobUrl;
    a.download = filename;
    a.click();
  };

  overlay.classList.add("open");
  if (!overlay.open && typeof overlay.showModal === "function") overlay.showModal();
}
