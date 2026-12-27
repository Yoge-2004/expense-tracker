/**
 * @module ui/report-viewer-styles
 * @description Stylesheet injection and sandboxed responsive HTML wrapper for `report-viewer`.
 */

export function ensureViewerStyles() {
  if (document.getElementById("etReportViewerStyles")) return;
  const st = document.createElement("style");
  st.id = "etReportViewerStyles";
  st.textContent = `
    #reportPreviewOverlay {
      border: 0; padding: 18px; margin: 0;
      width: 100%; height: 100%; max-width: none; max-height: none;
      background: transparent; color: inherit;
    }
    #reportPreviewOverlay[open] {
      display: flex; align-items: center; justify-content: center;
    }
    #reportPreviewOverlay::backdrop {
      background: rgba(6, 10, 14, 0.84);
      backdrop-filter: blur(12px);
      overflow: hidden; overscroll-behavior: contain;
    }
    .rpv-shell {
      width: min(1240px, 96vw); height: min(900px, 90dvh);
      border-radius: 20px; background: #11181c;
      border: 1px solid rgba(212, 174, 109, 0.34);
      box-shadow: 0 32px 80px -16px rgba(0, 0, 0, 0.88);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .rpv-bar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 10px; flex-wrap: wrap; padding: 12px 16px;
      background: #162026; border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .rpv-stage {
      flex: 1; min-height: 0; display: flex; justify-content: center; align-items: stretch;
      background: #0b1114; padding: 12px; overflow: hidden;
    }
    .rpv-frame {
      width: 100%; height: 100%; border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 12px; background: #ffffff; transition: width 0.22s ease;
    }
    .rpv-stage[data-vw="tablet"] .rpv-frame { width: min(768px, 100%); }
    .rpv-stage[data-vw="mobile"] .rpv-frame { width: min(390px, 100%); }
    .rpv-xlsx-wrap {
      width: 100%; height: 100%; display: flex; flex-direction: column;
      border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 12px;
      background: #f8fafc; overflow: hidden;
    }
    .rpv-xlsx-tabs {
      display: flex; gap: 6px; padding: 8px 12px; background: #162026;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1); overflow-x: auto; flex-shrink: 0;
    }
    .rpv-xlsx-scroll {
      flex: 1; min-height: 0; overflow: auto;
      -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y; background: #ffffff;
    }
    .rpv-xlsx-tbl {
      border-collapse: collapse; width: max-content; min-width: 100%;
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif; font-size: 12.5px;
      color: #0f172a; background: #ffffff; table-layout: auto;
    }
    .rpv-xlsx-tbl th {
      position: sticky; top: 0; z-index: 2; background: #e2e8f0; color: #334155;
      padding: 5px 10px; border: 1px solid #cbd5e1;
      font-family: "IBM Plex Mono", monospace; font-size: 0.7rem; font-weight: 700; text-align: center;
    }
    .rpv-xlsx-tbl td {
      padding: 6px 10px; border: 1px solid #e2e8f0;
      vertical-align: middle; line-height: 1.35; white-space: nowrap;
    }
    .rpv-xlsx-tbl.no-grid td { border-color: transparent; }
    .rpv-xlsx-tbl th:first-child, .rpv-xlsx-tbl td.rn {
      position: sticky; left: 0; z-index: 3;
      background: #f1f5f9 !important; color: #64748b !important; text-align: center;
      font-family: "IBM Plex Mono", monospace; font-size: 0.7rem; font-weight: 600;
      width: 42px; min-width: 42px; border: 1px solid #cbd5e1 !important;
    }
    .rpv-xlsx-tbl th:first-child { z-index: 4; background: #e2e8f0 !important; }
    .rpv-xlsx-tabs .slicer-pill { min-height: 36px; flex-shrink: 0; border-bottom: 3px solid transparent; }
    .rpv-pdf-card {
      width: min(440px, 100%); margin: auto; padding: 24px 20px; border-radius: 18px;
      background: #162026; border: 1px solid rgba(212, 174, 109, 0.34);
      display: flex; flex-direction: column; align-items: center; text-align: center;
      gap: 12px; color: #f3eee4;
    }
    .rpv-pdf-card[hidden] { display: none !important; }
    .rpv-pdf-icon {
      width: 56px; height: 56px; border-radius: 14px; display: grid; place-items: center;
      background: rgba(214, 123, 99, 0.16); color: #d67b63;
      border: 1px solid rgba(214, 123, 99, 0.36);
    }
    .rpv-pdf-actions { display: grid; grid-template-columns: 1fr; gap: 10px; width: 100%; margin-top: 6px; }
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

export function enhanceHtmlForResponsivePreview(rawHtml) {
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
