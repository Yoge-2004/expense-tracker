/**
 * @module tests/frontend.ui-reports-flow.unit
 * @description Unit tests for ui/reports/report-viewer-renderers.js, ui/toast.js,
 * features/transfer/import-template-plugin.js, and components/analytics/money-flow.js.
 * Run with: node --test frontend/tests/frontend.ui-reports-flow.unit.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FE_JS = path.resolve(__dirname, "../js");
const XLSX_PARSER_STUB = `
  export const colIndexToLetter = (i) => String.fromCharCode(65 + i);
  export const formatExcelNumber = (v, fmt) => fmt ? \`\${v}*\` : String(v);
  export async function parseXlsxBlob(blob) {
    if (blob._fail) throw new Error("corrupt zip");
    if (blob._empty) return [];
    return [{
      name: "Summary",
      rowCount: 2,
      maxCol: 2,
      colWidths: [120, 0],
      rowHeights: new Map([[0, 24]]),
      showGridLines: false,
      tabColor: "#112233",
      mergedCovered: new Set(["0,1"]),
      mergeOriginMap: new Map([["0,0", { colspan: 2, rowspan: 1 }]]),
      rowMap: new Map([
        [0, [{ val: "Title", isNum: false, xf: { bg: "#fff", font: { color: "#000", bold: true, italic: true, size: 14 }, align: "center", border: { hasSide: true, color: "#ccc" }, wrap: true } }]],
        [1, [null, { val: 42, isNum: true, xf: { numFmt: "0.0" } }]],
      ]),
    }];
  }
`;
const dataUrlCache = new Map();
async function toDataUrl(absPath) {
  const norm = path.resolve(absPath);
  if (dataUrlCache.has(norm)) return dataUrlCache.get(norm);
  const isStub = norm.endsWith("xlsx-parser.js");
  let src = isStub ? XLSX_PARSER_STUB : fs.readFileSync(norm, "utf8");
  if (!isStub) {
    const dir = path.dirname(norm);
    for (const m of [...src.matchAll(/(from\s+["'])(\.\.?\/[^"']+)(["'])/g)]) {
      src = src.replace(m[0], `${m[1]}${await toDataUrl(path.resolve(dir, m[2]))}${m[3]}`);
    }
  }
  const url = `data:text/javascript;base64,${Buffer.from(src, "utf8").toString("base64")}`;
  dataUrlCache.set(norm, url);
  return url;
}
async function loadBrowserEsm(relPath) {
  return import(await toDataUrl(path.resolve(FE_JS, relPath)));
}

const { registerBuiltInRenderers } = await loadBrowserEsm("ui/reports/report-viewer-renderers.js");
const { ToastService } = await loadBrowserEsm("ui/toast.js");
const { mountImportTemplateButton } = await loadBrowserEsm("features/transfer/import-template-plugin.js");
const { MoneyFlow } = await loadBrowserEsm("components/analytics/money-flow.js");

function makeEl(tag = "div") {
  const attrs = new Map();
  const listeners = new Map();
  const classes = new Set();
  return {
    tag, id: "", className: "", textContent: "", innerHTML: "", hidden: false,
    style: {}, children: [], dataset: {},
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(c) { this.children.push(c); return c; },
    remove() { this._removed = true; },
    replaceChildren() { this.children = []; },
    addEventListener(e, fn) { listeners.set(e, fn); },
    click() { listeners.get("click")?.(); },
    matches() { return true; },
    classList: {
      add(c) { classes.add(c); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); },
    },
    querySelectorAll() { return []; },
  };
}

test("report-viewer-renderers: registers and runs html, pdf, csv, json, and xlsx renderers", async () => {
  const reg = new Map();
  registerBuiltInRenderers((k, fn) => reg.set(k, fn));
  assert.deepEqual([...reg.keys()], ["html", "pdf", "csv", "json", "xlsx"]);

  const frame = makeEl("iframe");
  const xlsxWrap = makeEl("div");
  const xlsxTabs = makeEl("div");
  const xlsxScroll = makeEl("div");
  const pdfCard = makeEl("div");
  const dlBtn = makeEl("button");
  const pdfNodes = { "#rpvPdfTitle": makeEl(), "#rpvPdfMeta": makeEl(), "#rpvPdfOpenBtn": makeEl(), "#rpvPdfSaveBtn": makeEl() };
  const overlay = { ...makeEl("dialog"), open: false, showModal() { this.open = true; }, querySelector: (s) => pdfNodes[s] || null };
  let lastBlob = null;
  const setBlob = (b) => { lastBlob = b; return "blob:test-url"; };

  await reg.get("html")({ content: "<h1>Report</h1>", frame, xlsxWrap, setBlob });
  assert.equal(frame.hidden, false);
  assert.equal(xlsxWrap.hidden, true);
  assert.match(frame.srcdoc, /<h1>Report<\/h1>/);
  assert.equal(frame.getAttribute("sandbox"), "allow-same-origin allow-modals");

  const origWin = globalThis.window;
  const origNav = globalThis.navigator;
  let openedUrl = null;
  globalThis.window = { matchMedia: () => ({ matches: false }), open: (u) => { openedUrl = u; } };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { pdfViewerEnabled: true } });
  await reg.get("pdf")({ content: "pdf-bytes", title: "T", filename: "a.pdf", overlay, frame, pdfCard, xlsxWrap, dlBtn, setBlob });
  assert.equal(frame.src, "blob:test-url#view=FitH");

  globalThis.window.matchMedia = () => ({ matches: true });
  let dlClicked = false;
  dlBtn.addEventListener("click", () => { dlClicked = true; });
  await reg.get("pdf")({ content: "pdf-bytes", title: "T", filename: "m.pdf", overlay, frame, pdfCard, xlsxWrap, dlBtn, setBlob });
  assert.equal(pdfCard.hidden, false);
  assert.equal(pdfNodes["#rpvPdfTitle"].textContent, "m.pdf");
  pdfNodes["#rpvPdfOpenBtn"].onclick();
  pdfNodes["#rpvPdfSaveBtn"].onclick();
  assert.equal(openedUrl, "blob:test-url");
  assert.equal(dlClicked, true);
  globalThis.window = origWin;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: origNav });

  await reg.get("csv")({ content: '\uFEFFName,Amt\n"Food, ""Out""",12.5', frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob });
  assert.match(xlsxTabs.innerHTML, /CSV · 2 rows/);
  assert.match(xlsxScroll.innerHTML, /Food, &quot;Out&quot;/);
  assert.match(xlsxScroll.innerHTML, /class="num"/);

  await reg.get("json")({ content: '{"a":1}', frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob });
  assert.match(xlsxTabs.innerHTML, /JSON · 1 KB/);
  assert.match(xlsxScroll.innerHTML, /&quot;a&quot;: 1/);

  await reg.get("xlsx")({ content: new Blob(["ok"]), overlay, frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob });
  assert.match(xlsxTabs.innerHTML, /Summary \(2\)/);
  assert.match(xlsxScroll.innerHTML, /colspan="2"/);
  assert.match(xlsxScroll.innerHTML, /42\*/);
  xlsxTabs.onclick({ target: { closest: () => ({ dataset: { shIdx: "0" } }) } });

  const emptyBlob = new Blob(["empty"]); emptyBlob._empty = true;
  await reg.get("xlsx")({ content: emptyBlob, overlay, frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob });
  assert.match(xlsxScroll.innerHTML, /No worksheets found/);

  const badBlob = new Blob(["bad"]); badBlob._fail = true;
  const origWarn = console.warn; console.warn = () => {};
  await reg.get("xlsx")({ content: badBlob, overlay, frame, xlsxWrap, xlsxTabs, xlsxScroll, setBlob });
  console.warn = origWarn;
  assert.match(xlsxTabs.innerHTML, /Preview Fallback/);
  assert.ok(lastBlob);
});

test("ToastService: creates popover stack, shows info/error toasts, and auto-dismisses", () => {
  const origDoc = globalThis.document;
  const origSetTimeout = globalThis.setTimeout;
  const body = makeEl("body");
  let stack = null;
  const timers = [];
  globalThis.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  globalThis.document = {
    body,
    getElementById: (id) => (id === "toastStack" ? stack : null),
    createElement: (tag) => {
      const el = makeEl(tag);
      el.showPopover = () => { el._shown = true; };
      el.hidePopover = () => { el._hidden = true; };
      if (tag === "div" && !stack) stack = el;
      return el;
    },
  };
  const toast = new ToastService();
  assert.equal(stack.getAttribute("popover"), "manual");
  toast.show("Saved");
  toast.error("Failed");
  assert.equal(stack.children.length, 2);
  assert.equal(stack.children[1].getAttribute("role"), "alert");
  timers.shift()();
  stack.children = [];
  timers.shift()();
  assert.equal(stack._hidden, true);
  globalThis.document = origDoc;
  globalThis.setTimeout = origSetTimeout;
});

test("import-template-plugin: inserts button once, downloads CSV template, and revokes blob URL", () => {
  const origDoc = globalThis.document;
  const origUrl = globalThis.URL;
  const origSetTimeout = globalThis.setTimeout;
  let inserted = null;
  let anchor = null;
  let revoked = null;
  const impBtn = { ...makeEl("button"), className: "custom-btn", after(el) { inserted = el; } };
  globalThis.document = {
    getElementById: (id) => (id === "actImportExp" ? impBtn : (id === "downloadImportTemplateBtn" ? inserted : null)),
    createElement: (tag) => { const el = makeEl(tag); if (tag === "a") anchor = el; return el; },
  };
  globalThis.URL = { createObjectURL: () => "blob:tpl", revokeObjectURL: (u) => { revoked = u; } };
  globalThis.setTimeout = (fn) => { fn(); return 1; };
  const msgs = [];
  mountImportTemplateButton({ toast: { show: (m) => msgs.push(m) } });
  assert.equal(inserted.id, "downloadImportTemplateBtn");
  assert.equal(inserted.className, "custom-btn");
  inserted.click();
  assert.equal(anchor.download, "expense-tracker-import-template.csv");
  assert.equal(revoked, "blob:tpl");
  assert.equal(msgs[0], "Downloaded Excel/CSV import template");
  mountImportTemplateButton({ toast: { show: () => {} } });
  globalThis.document = origDoc;
  globalThis.URL = origUrl;
  globalThis.setTimeout = origSetTimeout;
});

test("MoneyFlow: renders empty state, monthly inflow/outflow/leftover, and navigates months", () => {
  const origDoc = globalThis.document;
  const prevBtn = makeEl("button");
  const nextBtn = makeEl("button");
  const lblEl = makeEl("span");
  const bodyEl = makeEl("div");
  const nodes = { mfPrev: prevBtn, mfNext: nextBtn, mfMonthLabel: lblEl, mfBody: bodyEl };
  globalThis.document = { getElementById: (id) => nodes[id] || null };

  const mf = new MoneyFlow();
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  mf.render({ incomes: [], expenses: [] }, "INR");
  assert.match(bodyEl.innerHTML, /No inflows or outflows recorded/);

  mf.render({
    incomes: [{ kind: "SALARY", incomeDate: `${ym}-01`, amount: 1000 }],
    expenses: [{ expenseDate: `${ym}-02`, amount: 1200 }],
  }, "USD");
  assert.match(bodyEl.innerHTML, /progress-fill over/);
  assert.match(bodyEl.innerHTML, /100\.0%/);
  assert.match(bodyEl.innerHTML, /0%/);

  const curLabel = lblEl.textContent;
  prevBtn.click();
  assert.notEqual(lblEl.textContent, curLabel);
  nextBtn.click();
  assert.equal(lblEl.textContent, curLabel);
  globalThis.document = origDoc;
});
