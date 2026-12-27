/**
 * @module ui/xlsx-styles
 * @description ZIP archive reader, OOXML color/style parser, and Excel number formatter for xlsx-parser.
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

export function ooxmlColorToCss(colorEl) {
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

export function parseWorkbookStyles(xml) {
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
