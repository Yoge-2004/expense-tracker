/**
 * @module ui/xlsx-parser
 * @description Zero-dependency OOXML (.xlsx) workbook parser (re-exporting ZIP/style helpers from xlsx-styles.js).
 * @exports colIndexToLetter
 * @exports formatExcelNumber
 * @exports parseXlsxBlob
 * @exports unzipEntries
 */
import {
  formatExcelNumber,
  ooxmlColorToCss,
  parseWorkbookStyles,
  unzipEntries,
} from "./xlsx-styles.js";

export { formatExcelNumber, unzipEntries };

function colRefToIndex(ref) {
  const letters = String(ref || "").replace(/[0-9]/g, "");
  let n = 0;
  for (let i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
  return Math.max(0, n - 1);
}

/**
 * Converts a zero-based spreadsheet column index into its Excel column label (e.g., `0 -> "A"`, `26 -> "AA"`).
 *
 * @param {number} idx - Zero-based column index.
 * @returns {string} Uppercase Excel column letter(s).
 */
export function colIndexToLetter(idx) {
  let s = "", n = idx + 1;
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function cellRefToRowCol(ref) {
  const m = String(ref || "").toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!m) return { r: 0, c: colRefToIndex(ref) };
  return { r: Math.max(0, Number(m[2]) - 1), c: colRefToIndex(m[1]) };
}

function parseSharedStrings(files, parser) {
  const sst = [];
  if (files.has("xl/sharedStrings.xml")) {
    const doc = parser.parseFromString(files.get("xl/sharedStrings.xml"), "application/xml");
    doc.querySelectorAll("si").forEach((si) => {
      const text = Array.from(si.querySelectorAll("t")).map(t => t.textContent || "").join("");
      sst.push(text);
    });
  }
  return sst;
}

function resolveSheetDefs(files, parser) {
  const relTargets = new Map();
  if (files.has("xl/_rels/workbook.xml.rels")) {
    const relDoc = parser.parseFromString(files.get("xl/_rels/workbook.xml.rels"), "application/xml");
    relDoc.querySelectorAll("Relationship").forEach((rel) => {
      const id = rel.getAttribute("Id");
      const rawTarget = (rel.getAttribute("Target") || "").replace(/^\/+/, "");
      if (id && rawTarget) {
        const fullPath = rawTarget.startsWith("xl/") ? rawTarget : `xl/${rawTarget.replace(/^\.\//, "")}`;
        relTargets.set(id, fullPath);
      }
    });
  }

  const sheetDefs = [];
  if (files.has("xl/workbook.xml")) {
    const wb = parser.parseFromString(files.get("xl/workbook.xml"), "application/xml");
    const relNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    wb.querySelectorAll("sheet").forEach((sh, i) => {
      const rId = sh.getAttributeNS(relNs, "id") || sh.getAttribute("r:id") || "";
      const target = (rId && relTargets.get(rId)) || `xl/worksheets/sheet${i + 1}.xml`;
      sheetDefs.push({ name: sh.getAttribute("name") || `Sheet ${i + 1}`, path: target });
    });
  }
  if (!sheetDefs.length) {
    Array.from(files.keys()).filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => a.localeCompare(b)).forEach((path, i) => {
      sheetDefs.push({ name: `Sheet ${i + 1}`, path });
    });
  }
  return sheetDefs;
}

/**
 * Parses an `.xlsx` `Blob` purely in the browser (zero external dependencies) into sheet names and 2D cell grids.
 *
 * @param {Blob} blob - Excel workbook binary blob.
 * @returns {Promise<Array<object>>} Parsed workbook sheets.
 */
export async function parseXlsxBlob(blob) {
  const files = await unzipEntries(await blob.arrayBuffer());
  const parser = new DOMParser();
  const styles = parseWorkbookStyles(files.get("xl/styles.xml"));
  const sst = parseSharedStrings(files, parser);
  const sheetDefs = resolveSheetDefs(files, parser);

  const sheets = [];
  for (const def of sheetDefs) {
    const xml = files.get(def.path);
    if (!xml) continue;
    const doc = parser.parseFromString(xml, "application/xml");
    const tabColor = ooxmlColorToCss(doc.querySelector("sheetPr > tabColor"));
    const gridView = doc.querySelector("sheetView");
    const showGridLines = gridView?.getAttribute("showGridLines") !== "0";

    const colWidths = [];
    doc.querySelectorAll("cols > col").forEach((colEl) => {
      const minC = Math.max(0, Number(colEl.getAttribute("min") || 1) - 1);
      const maxC = Math.max(minC, Number(colEl.getAttribute("max") || minC + 1) - 1);
      const w = Number(colEl.getAttribute("width") || 12);
      const px = Math.max(48, Math.min(340, Math.round(w * 7.2)));
      for (let ci = minC; ci <= Math.min(maxC, 60); ci++) colWidths[ci] = px;
    });

    const mergeOriginMap = new Map();
    const mergedCovered = new Set();
    let maxMergeCol = 0;
    let maxMergeRow = -1;
    doc.querySelectorAll("mergeCells > mergeCell").forEach((mc) => {
      const ref = mc.getAttribute("ref") || "";
      const [startRef, endRef] = ref.split(":");
      if (!startRef || !endRef) return;
      const start = cellRefToRowCol(startRef);
      const end = cellRefToRowCol(endRef);
      const colspan = Math.max(1, end.c - start.c + 1);
      const rowspan = Math.max(1, end.r - start.r + 1);
      mergeOriginMap.set(`${start.r},${start.c}`, { colspan, rowspan });
      if (end.c + 1 > maxMergeCol) maxMergeCol = end.c + 1;
      if (end.r > maxMergeRow) maxMergeRow = end.r;
      for (let rr = start.r; rr <= end.r; rr++) {
        for (let cc = start.c; cc <= end.c; cc++) {
          if (rr !== start.r || cc !== start.c) mergedCovered.add(`${rr},${cc}`);
        }
      }
    });

    const rowMap = new Map();
    const rowHeights = new Map();
    let maxCol = Math.max(1, maxMergeCol);
    let maxRowIdx = maxMergeRow;

    doc.querySelectorAll("sheetData > row").forEach((rEl) => {
      const rAttr = Number(rEl.getAttribute("r"));
      const rIdx = Number.isFinite(rAttr) && rAttr > 0 ? rAttr - 1 : rowMap.size;
      const ht = Number(rEl.getAttribute("ht"));
      if (Number.isFinite(ht) && ht > 0) rowHeights.set(rIdx, Math.round(ht * 1.33));

      const cells = [];
      let rowHasContent = false;
      rEl.querySelectorAll("c").forEach((cEl) => {
        const ref = cEl.getAttribute("r") || "";
        const ci = ref ? cellRefToRowCol(ref).c : cells.length;
        const t = cEl.getAttribute("t") || "";
        const styleIdx = Number(cEl.getAttribute("s") || 0);
        const xf = styles.cellXfs[styleIdx] || null;
        let val = "";
        let isNum = false;
        if (t === "s") {
          const idx = Number(cEl.querySelector("v")?.textContent || -1);
          val = sst[idx] ?? "";
        } else if (t === "inlineStr") {
          val = Array.from(cEl.querySelectorAll("t")).map(x => x.textContent || "").join("");
        } else if (t === "b") {
          val = cEl.querySelector("v")?.textContent === "1" ? "TRUE" : "FALSE";
        } else if (t === "str" || t === "e") {
          val = cEl.querySelector("v")?.textContent ?? "";
        } else {
          val = cEl.querySelector("v")?.textContent ?? "";
          isNum = val !== "" && !Number.isNaN(Number(val));
        }
        if (val !== "" || (xf && xf.bg)) rowHasContent = true;
        cells[ci] = { val, isNum, xf };
        if (ci + 1 > maxCol) maxCol = ci + 1;
      });
      if (rowHasContent || rIdx <= maxMergeRow) {
        rowMap.set(rIdx, cells);
        if (rIdx > maxRowIdx) maxRowIdx = rIdx;
      }
    });

    sheets.push({
      name: def.name,
      tabColor,
      showGridLines,
      colWidths,
      rowMap,
      rowHeights,
      mergeOriginMap,
      mergedCovered,
      maxCol: Math.max(1, Math.min(maxCol, 100)),
      rowCount: Math.max(0, maxRowIdx + 1),
    });
  }
  return sheets;
}
