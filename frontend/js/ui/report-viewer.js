/**
 * @module ui/report-viewer
 * @description Responsive In-Browser Report Viewer with Open/Closed format renderer registry (HTML, PDF, CSV, JSON, XLSX).
 * @exports openReportPreview
 * @exports registerPreviewRenderer
 */
import { ensureViewerStyles } from "./report-viewer-styles.js";
import { registerBuiltInRenderers } from "./report-viewer-renderers.js";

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

registerBuiltInRenderers(registerPreviewRenderer);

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
    overlay.querySelectorAll("[data-rpv-vw]").forEach((x) => x.classList.toggle("active", x === b));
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
