/**
 * @module ui/xlsx-parser
 * @description Zero-dependency ZIP + OOXML (.xlsx) workbook parser and Excel number formatter (strict SRP).
 * @exports colIndexToLetter
 * @exports formatExcelNumber
 * @exports parseXlsxBlob
 */

export async function unzipEntries(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const files = new Map();
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a valid .xlsx archive");
  const cdOffset = view.getUint32(eocd + 16, true);
  const cdCount = Math.min(view.getUint16(eocd + 10, true), 256);
  const dec = new TextDecoder("utf-8");

  let pos = cdOffset;
  for (let n = 0; n < cdCount; n++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) break;
    const method = view.getUint16(pos + 10, true);
    const compSize = view.getUint32(pos + 20, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    if (pos + 46 + nameLen > bytes.length) break;
    const name = dec.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    pos += 46 + nameLen + extraLen + commentLen;

    if ((!name.endsWith(".xml") && !name.endsWith(".rels")) || localOffset + 30 > bytes.length) continue;
    const lNameLen = view.getUint16(localOffset + 26, true);
    const lExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    if (dataStart + compSize > bytes.length) continue;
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

function ooxmlColorToCss(colorEl) {
  if (!colorEl) return "";
  const rgb = colorEl.getAttribute("rgb");
  if (rgb) {
    const clean = rgb.trim().replace(/^#/, "");
    const hex = clean.length === 8 ? clean.slice(2) : clean;
    if (/^[0-9a-fA-F]{6}$/.test(hex)) return `#${hex}`;
  }
  const themeMap = ["#ffffff", "#000000", "#e7e6e6", "#44546a", "#4472c4", "#ed7d31", "#a5a5a5", "#ffc000", "#5b9bd5", "#70ad47"];
  const th = colorEl.getAttribute("theme");
  if (th != null && themeMap[Number(th)]) return themeMap[Number(th)];
  return "";
}

function parseWorkbookStyles(xml) {
  const empty = { cellXfs: [] };
  if (!xml) return empty;
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const numFmts = new Map([
    [0, "General"], [1, "0"], [2, "0.00"], [3, "#,##0"], [4, "#,##0.00"],
    [9, "0%"], [10, "0.00%"], [14, "yyyy-mm-dd"], [22, "yyyy-mm-dd hh:mm"],
  ]);
  doc.querySelectorAll("numFmts > numFmt").forEach(nf => {
    const id = Number(nf.getAttribute("numFmtId"));
    if (Number.isFinite(id)) numFmts.set(id, nf.getAttribute("formatCode") || "General");
  });

  const fonts = Array.from(doc.querySelectorAll("fonts > font")).map(f => ({
    bold: Boolean(f.querySelector("b")),
    italic: Boolean(f.querySelector("i")),
    size: Number(f.querySelector("sz")?.getAttribute("val") || 10),
    color: ooxmlColorToCss(f.querySelector("color")),
  }));

  const fills = Array.from(doc.querySelectorAll("fills > fill")).map(fl => {
    const pf = fl.querySelector("patternFill");
    const pt = pf?.getAttribute("patternType") || "";
    if (!pf || pt === "none" || pt === "gray125") return "";
    return ooxmlColorToCss(pf.querySelector("fgColor"));
  });

  const borders = Array.from(doc.querySelectorAll("borders > border")).map(bd => {
    const hasSide = ["left", "right", "top", "bottom"].some(s => bd.querySelector(s)?.getAttribute("style"));
    const c = ooxmlColorToCss(bd.querySelector("left > color, top > color, bottom > color"));
    return { hasSide, color: c || "#cbd5e1" };
  });

  const cellXfs = Array.from(doc.querySelectorAll("cellXfs > xf")).map(xf => {
    const al = xf.querySelector("alignment");
    const fmtId = Number(xf.getAttribute("numFmtId") || 0);
    const rawAlign = String(al?.getAttribute("horizontal") || "").toLowerCase();
    const safeAlign = /^(left|center|right|justify|start|end)$/.test(rawAlign) ? rawAlign : "";
    return {
      font: fonts[Number(xf.getAttribute("fontId") || 0)] || {},
      bg: fills[Number(xf.getAttribute("fillId") || 0)] || "",
      border: borders[Number(xf.getAttribute("borderId") || 0)] || {},
      numFmt: numFmts.get(fmtId) || "General",
      align: safeAlign,
      wrap: al?.getAttribute("wrapText") === "1",
    };
  });
  return { cellXfs };
}

/**
 * Formats a raw numeric Excel cell value according to its spreadsheet number format code.
 *
 * @param {number|string} rawVal - Raw numeric cell value.
 * @param {string} [fmtCode="General"] - Excel format string (date, currency, percentage, or general).
 * @returns {string} Formatted display value.
 */
export function formatExcelNumber(rawVal, fmtCode = "General") {
  const num = Number(rawVal);
  if (!Number.isFinite(num)) return String(rawVal ?? "");
  const code = String(fmtCode || "General").split(";")[0];
  if (code.includes("%")) {
    const dec = (code.match(/\.([0#]+)/)?.[1] || "").length;
    return `${(num * 100).toFixed(dec)}%`;
  }
  const hasGrouping = code.includes(",") || (code === "General" && Math.abs(num) >= 1000);
  const decMatch = code.match(/\.([0#]+)/);
  const decimals = decMatch ? decMatch[1].length : (code === "General" ? (Number.isInteger(num) ? 0 : 2) : 0);
  const symMatch = code.match(/"([^"]+)"/) || code.match(/\[\$([^-\]]+)/);
  const prefix = symMatch ? symMatch[1] : "";
  const formatted = Math.abs(num).toLocaleString(undefined, {
    useGrouping: hasGrouping,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const sign = num < 0 ? "-" : "";
  return `${sign}${prefix}${formatted}`;
}

/**
 * Parses an `.xlsx` `Blob` purely in the browser (zero external dependencies) into sheet names and 2D cell grids.
 *
 * @param {Blob} blob - Excel workbook binary blob.
 * @returns {Promise<Array<{name: string, rows: Array<Array<string>>}>>} Parsed workbook sheets.
 */
export async function parseXlsxBlob(blob) {
  const files = await unzipEntries(await blob.arrayBuffer());
  const parser = new DOMParser();
  const styles = parseWorkbookStyles(files.get("xl/styles.xml"));

  const sst = [];
  if (files.has("xl/sharedStrings.xml")) {
    const doc = parser.parseFromString(files.get("xl/sharedStrings.xml"), "application/xml");
    doc.querySelectorAll("si").forEach((si) => {
      const text = Array.from(si.querySelectorAll("t")).map(t => t.textContent || "").join("");
      sst.push(text);
    });
  }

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
