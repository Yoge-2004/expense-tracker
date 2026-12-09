/* ==========================================================================
   ui/report-viewer.js — Responsive In-Browser HTML, PDF & Multi-Sheet Excel
   (.xlsx) Live Report Viewer (v99)
   - Zero-dependency .xlsx ZIP + XML parser using native DecompressionStream
     & DOMParser: displays every worksheet tab in a crisp responsive grid!
   ========================================================================== */
import { esc } from "../core/formatters.js";

let _activeBlobUrl = null;

function ensureViewerStyles() {
  if (document.getElementById("etReportViewerStyles")) return;
  const st = document.createElement("style");
  st.id = "etReportViewerStyles";
  st.textContent = `
    #reportPreviewOverlay {
      position: fixed; inset: 0; z-index: 9960;
      display: none; align-items: center; justify-content: center;
      padding: 18px;
      background: rgba(6, 10, 14, 0.84);
      backdrop-filter: blur(12px);
    }
    #reportPreviewOverlay.open { display: flex; }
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
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 12px;
      background: #0f161a;
      overflow: hidden;
    }
    .rpv-xlsx-tabs {
      display: flex; gap: 6px; padding: 8px 12px;
      background: #162026;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      overflow-x: auto; flex-shrink: 0;
    }
    .rpv-xlsx-scroll {
      flex: 1; min-height: 0; overflow: auto;
      -webkit-overflow-scrolling: touch;
    }
    .rpv-xlsx-tbl {
      border-collapse: collapse; width: max-content; min-width: 100%;
      font-family: "DM Sans", system-ui, sans-serif; font-size: 0.8rem;
      color: #e6eef2;
    }
    .rpv-xlsx-tbl th {
      position: sticky; top: 0; z-index: 2;
      background: #1c2a32; color: #d4ae6d;
      padding: 7px 11px; border: 1px solid rgba(255, 255, 255, 0.1);
      font-family: "IBM Plex Mono", monospace; font-size: 0.72rem; text-align: center;
    }
    .rpv-xlsx-tbl td {
      padding: 8px 11px; border: 1px solid rgba(255, 255, 255, 0.08);
      white-space: nowrap; max-width: 280px; overflow: hidden; text-overflow: ellipsis;
    }
    .rpv-xlsx-tbl th:first-child,
    .rpv-xlsx-tbl td.rn {
      position: sticky; left: 0; z-index: 3;
      background: #152026; color: #7e94a0; text-align: center;
      font-family: "IBM Plex Mono", monospace; font-size: 0.72rem; width: 42px;
      border-right: 1px solid rgba(212, 174, 109, 0.25);
    }
    .rpv-xlsx-tbl th:first-child { z-index: 4; background: #1c2a32; }
    .rpv-xlsx-scroll { touch-action: pan-x pan-y; }
    .rpv-xlsx-tabs .slicer-pill { min-height: 36px; flex-shrink: 0; }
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
    .rpv-xlsx-tbl tr:nth-child(even) td:not(.rn) { background: rgba(255, 255, 255, 0.02); }
    .rpv-xlsx-tbl tr.r-hdr td:not(.rn) { background: rgba(75, 154, 171, 0.16); font-weight: 700; color: #f6f1e6; }
    .rpv-xlsx-tbl td.num { text-align: right; font-family: "IBM Plex Mono", monospace; }
    @media (max-width: 768px) {
      #reportPreviewOverlay { padding: 0; backdrop-filter: none; background: #0b1114; }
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

// Lightweight zero-dependency ZIP reader for .xlsx files using native DecompressionStream
async function unzipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const files = new Map();
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a valid .xlsx archive");
  const cdOffset = view.getUint32(eocd + 16, true);
  const cdCount = view.getUint16(eocd + 10, true);
  const dec = new TextDecoder("utf-8");

  let pos = cdOffset;
  for (let n = 0; n < cdCount; n++) {
    if (view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if (!name.endsWith(".xml") && !name.endsWith(".rels")) continue;
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      files.set(name, dec.decode(rawSlice));
    } else if (method === 8 && typeof DecompressionStream !== "undefined") {
      const ds = new DecompressionStream("deflate-raw");
      const outBuf = await new Response(new Blob([rawSlice]).stream().pipeThrough(ds)).arrayBuffer();
      files.set(name, dec.decode(outBuf));
    }
  }
  return files;
}

function colRefToIndex(ref) {
  const letters = String(ref || "").replace(/[0-9]/g, "");
  let n = 0;
  for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
  return Math.max(0, n - 1);
}

function colIndexToLetter(idx) {
  let s = "", n = idx + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

async function parseXlsxBlob(blob) {
  const files = await unzipEntries(await blob.arrayBuffer());
  const parser = new DOMParser();

  // Shared strings table
  const sst = [];
  if (files.has("xl/sharedStrings.xml")) {
    const doc = parser.parseFromString(files.get("xl/sharedStrings.xml"), "application/xml");
    doc.querySelectorAll("si").forEach((si) => {
      const text = Array.from(si.querySelectorAll("t")).map(t => t.textContent || "").join("");
      sst.push(text);
    });
  }

  // Sheet names from xl/workbook.xml
  const sheetDefs = [];
  if (files.has("xl/workbook.xml")) {
    const wb = parser.parseFromString(files.get("xl/workbook.xml"), "application/xml");
    wb.querySelectorAll("sheet").forEach((sh, i) => {
      sheetDefs.push({ name: sh.getAttribute("name") || `Sheet ${i + 1}`, path: `xl/worksheets/sheet${i + 1}.xml` });
    });
  }
  if (!sheetDefs.length) {
    Array.from(files.keys()).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort().forEach((path, i) => {
      sheetDefs.push({ name: `Sheet ${i + 1}`, path });
    });
  }

  const sheets = [];
  for (const def of sheetDefs) {
    const xml = files.get(def.path);
    if (!xml) continue;
    const doc = parser.parseFromString(xml, "application/xml");
    const rows = [];
    let maxCol = 0;
    doc.querySelectorAll("sheetData > row").forEach((rEl) => {
      const cells = [];
      rEl.querySelectorAll("c").forEach((cEl) => {
        const ref = cEl.getAttribute("r") || "";
        const ci = ref ? colRefToIndex(ref) : cells.length;
        const t = cEl.getAttribute("t") || "";
        let val = "";
        if (t === "s") {
          const idx = Number(cEl.querySelector("v")?.textContent || -1);
          val = sst[idx] ?? "";
        } else if (t === "inlineStr") {
          val = Array.from(cEl.querySelectorAll("t")).map(x => x.textContent || "").join("");
        } else {
          val = cEl.querySelector("v")?.textContent ?? "";
        }
        cells[ci] = { val, isNum: (t === "" || t === "n") && val !== "" && !Number.isNaN(Number(val)) };
        if (ci + 1 > maxCol) maxCol = ci + 1;
      });
      if (cells.some(c => c && c.val !== "")) rows.push(cells);
    });
    sheets.push({ name: def.name, maxCol: Math.max(1, maxCol), rows });
  }
  return sheets;
}

function enhanceHtmlForResponsivePreview(rawHtml) {
  const responsiveFix = `<meta name="viewport" content="width=device-width, initial-scale=1.0">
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

export async function openReportPreview({ title = "Financial Report", kind = "html", content, filename = "report" }) {
  ensureViewerStyles();
  if (_activeBlobUrl) { URL.revokeObjectURL(_activeBlobUrl); _activeBlobUrl = null; }

  let overlay = document.getElementById("reportPreviewOverlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "reportPreviewOverlay";
    overlay.innerHTML = `
      <div class="rpv-shell" role="dialog" aria-modal="true" aria-labelledby="rpvTitle">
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
          <iframe id="rpvFrame" class="rpv-frame" title="Live Report Preview"></iframe>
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

    const close = () => {
      overlay.classList.remove("open");
      const fr = overlay.querySelector("#rpvFrame");
      if (fr) { fr.removeAttribute("srcdoc"); fr.src = "about:blank"; }
    };
    overlay.querySelector("#rpvCloseBtn")?.addEventListener("click", close);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && overlay.classList.contains("open")) close(); });

    overlay.querySelector("#rpvVwPills")?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-rpv-vw]");
      if (!b) return;
      overlay.querySelectorAll("[data-rpv-vw]").forEach(x => x.classList.toggle("active", x === b));
      const st = overlay.querySelector("#rpvStage");
      if (st) st.dataset.vw = b.dataset.rpvVw;
    });
  }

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

  if (badge) badge.textContent = kind.toUpperCase();
  if (titleEl) titleEl.textContent = title;
  if (vwPills) vwPills.style.display = kind === "html" ? "" : "none";
  if (newTabBtn) newTabBtn.style.display = ["xlsx", "csv", "json"].includes(kind) ? "none" : "";
  if (pdfCard) pdfCard.hidden = true;

  let downloadBlob;
  if (kind === "html") {
    frame.hidden = false;
    xlsxWrap.hidden = true;
    const enhanced = enhanceHtmlForResponsivePreview(typeof content === "string" ? content : "");
    downloadBlob = new Blob([enhanced], { type: "text/html;charset=utf-8" });
    _activeBlobUrl = URL.createObjectURL(downloadBlob);
    frame.removeAttribute("src");
    frame.setAttribute("sandbox", "allow-same-origin allow-modals");
    frame.srcdoc = enhanced;
  } else if (kind === "pdf") {
    xlsxWrap.hidden = true;
    downloadBlob = content instanceof Blob ? content : new Blob([content], { type: "application/pdf" });
    _activeBlobUrl = URL.createObjectURL(downloadBlob);
    const isMobilePdf = window.matchMedia?.("(max-width: 768px), (pointer: coarse)").matches || navigator.pdfViewerEnabled === false;
    if (isMobilePdf && pdfCard) {
      frame.hidden = true;
      pdfCard.hidden = false;
      const kb = Math.max(1, Math.round(downloadBlob.size / 1024));
      overlay.querySelector("#rpvPdfTitle").textContent = filename || title;
      overlay.querySelector("#rpvPdfMeta").textContent = `PDF Document · ${kb} KB`;
      overlay.querySelector("#rpvPdfOpenBtn").onclick = () => { if (_activeBlobUrl) window.open(_activeBlobUrl, "_blank", "noopener"); };
      overlay.querySelector("#rpvPdfSaveBtn").onclick = () => dlBtn.click();
    } else {
      frame.hidden = false;
      frame.removeAttribute("srcdoc");
      frame.removeAttribute("sandbox");
      frame.src = `${_activeBlobUrl}#view=FitH`;
    }
  } else if (kind === "csv") {
    frame.hidden = true;
    xlsxWrap.hidden = false;
    const csvText = content instanceof Blob ? await content.text() : String(content || "");
    downloadBlob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
    _activeBlobUrl = URL.createObjectURL(downloadBlob);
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
    xlsxScroll.innerHTML = `<table class="rpv-xlsx-tbl"><thead><tr><th>#</th>${colHeads}</tr></thead><tbody>${bodyRows}</tbody></table>`;
  } else if (kind === "json") {
    frame.hidden = true;
    xlsxWrap.hidden = false;
    const rawText = content instanceof Blob ? await content.text() : (typeof content === "string" ? content : JSON.stringify(content, null, 2));
    let pretty = rawText;
    try { pretty = JSON.stringify(JSON.parse(rawText), null, 2); } catch {}
    downloadBlob = new Blob([pretty], { type: "application/json;charset=utf-8" });
    _activeBlobUrl = URL.createObjectURL(downloadBlob);
    xlsxTabs.innerHTML = `<span class="badge badge-sec mono">JSON · ${Math.round(pretty.length / 1024) || 1} KB</span>`;
    xlsxScroll.innerHTML = `<pre style="margin:0;padding:16px;font-family:'IBM Plex Mono',monospace;font-size:0.78rem;line-height:1.5;color:#dbe7ee;white-space:pre-wrap;word-break:break-word;">${esc(pretty.slice(0, 120000))}</pre>`;
  } else if (kind === "xlsx") {
    frame.hidden = true;
    xlsxWrap.hidden = false;
    downloadBlob = content instanceof Blob ? content : new Blob([content], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    _activeBlobUrl = URL.createObjectURL(downloadBlob);

    xlsxTabs.innerHTML = `<span class="badge badge-sec">Parsing workbook…</span>`;
    xlsxScroll.innerHTML = "";
    overlay.classList.add("open");

    try {
      const sheets = await parseXlsxBlob(downloadBlob);
      const renderSheet = (idx) => {
        const sh = sheets[idx];
        if (!sh) return;
        xlsxTabs.querySelectorAll("[data-sh-idx]").forEach(b => b.classList.toggle("active", Number(b.dataset.shIdx) === idx));
        const colHeads = Array.from({ length: sh.maxCol }, (_, c) => `<th>${colIndexToLetter(c)}</th>`).join("");
        const bodyRows = sh.rows.slice(0, 300).map((row, rIdx) => {
          const isHdr = rIdx === 0;
          const tds = Array.from({ length: sh.maxCol }, (_, c) => {
            const cell = row[c];
            if (!cell) return `<td></td>`;
            const v = cell.isNum ? Number(cell.val).toLocaleString(undefined, { maximumFractionDigits: 2 }) : cell.val;
            return `<td class="${cell.isNum ? "num" : ""}" title="${esc(String(v))}">${esc(String(v))}</td>`;
          }).join("");
          return `<tr class="${isHdr ? "r-hdr" : ""}"><td class="rn">${rIdx + 1}</td>${tds}</tr>`;
        }).join("");
        xlsxScroll.innerHTML = `<table class="rpv-xlsx-tbl"><thead><tr><th>#</th>${colHeads}</tr></thead><tbody>${bodyRows || `<tr><td colspan="${sh.maxCol + 1}" style="padding:18px;color:#94a3b8;">Empty worksheet</td></tr>`}</tbody></table>`;
      };

      xlsxTabs.innerHTML = sheets.map((sh, i) => `<button type="button" class="slicer-pill ${i === 0 ? "active" : ""}" data-sh-idx="${i}">${esc(sh.name)} (${sh.rows.length})</button>`).join("");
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
  }

  printBtn.onclick = () => {
    if (["xlsx", "csv", "json"].includes(kind)) { window.print(); return; }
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
}
