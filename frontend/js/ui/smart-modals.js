/**
 * @module ui/smart-modals
 * @description Zero-Friction Modal Enhancer: quick amount chips, date shortcuts,
 * category/income source pills, segmented toggles, plus delegated natural-language
 * quick-parse and progressive disclosure (`smart-modal-parser.js`).
 * @exports initSmartModals
 */
import { esc } from "../core/formatters.js";
import {
  isoOffset,
  mountProgressiveDisclosure,
  mountSmartExpenseParser,
  setInputVal,
} from "./smart-modal-parser.js";

function addAmountChips(inputId, amounts, mode = "add") {
  const inp = document.getElementById(inputId);
  if (!inp || inp.dataset.chipsMounted) return;
  inp.dataset.chipsMounted = "1";
  const field = inp.closest(".field");
  if (!field) return;

  const bar = document.createElement("div");
  bar.className = "quick-chips-row";
  bar.innerHTML = amounts.map(a =>
    `<button type="button" class="quick-chip" data-amt="${a}">${mode === "add" ? "+" : ""}${a >= 1000 ? `${a / 1000}K` : a}</button>`
  ).join("") + (mode === "add" ? `<button type="button" class="quick-chip quick-chip-muted" data-amt="clear">Clear</button>` : "");

  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-amt]");
    if (!b) return;
    if (b.dataset.amt === "clear") {
      setInputVal(inp, "");
      return;
    }
    const val = Number(b.dataset.amt);
    const cur = Number(inp.value || 0);
    setInputVal(inp, mode === "add" ? Number((cur + val).toFixed(2)) : val);
  });
  field.appendChild(bar);
}

function addDateChips(inputId, presets) {
  const inp = document.getElementById(inputId);
  if (!inp || inp.dataset.dateChipsMounted) return;
  inp.dataset.dateChipsMounted = "1";
  const field = inp.closest(".field");
  if (!field) return;

  const bar = document.createElement("div");
  bar.className = "quick-chips-row";
  bar.innerHTML = presets.map(p => `<button type="button" class="quick-chip" data-days="${p.days}">${p.label}</button>`).join("");
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-days]");
    if (!b) return;
    setInputVal(inp, isoOffset(Number(b.dataset.days)));
  });
  field.appendChild(bar);
}

function mountSegmentedToggle(selectId, labelsMap = null) {
  const sel = document.getElementById(selectId);
  if (!sel || sel.dataset.segMounted) return;
  sel.dataset.segMounted = "1";
  const field = sel.closest(".field");
  if (!field) return;

  const hideTarget = sel.closest(".cselect-wrap") || sel;
  hideTarget.style.display = "none";

  const seg = document.createElement("div");
  seg.className = "seg-toggle";
  const opts = Array.from(sel.options);
  seg.innerHTML = opts.map(o => {
    const lbl = labelsMap?.[o.value] || o.textContent.trim();
    return `<button type="button" class="seg-btn ${sel.value === o.value ? "active" : ""}" data-val="${esc(o.value)}">${esc(lbl)}</button>`;
  }).join("");

  const syncUi = () => {
    seg.querySelectorAll(".seg-btn").forEach(b => b.classList.toggle("active", b.dataset.val === sel.value));
  };
  seg.addEventListener("click", (e) => {
    const b = e.target.closest(".seg-btn");
    if (!b) return;
    setInputVal(sel, b.dataset.val);
    syncUi();
  });
  sel.addEventListener("change", syncUi);
  field.appendChild(seg);
}

function mountExpenseCategoryPills() {
  const sel = document.getElementById("expCategory");
  if (!sel || document.getElementById("expCatPills")) return;
  const field = sel.closest(".field");
  if (!field) return;

  const strip = document.createElement("div");
  strip.id = "expCatPills";
  strip.className = "quick-chips-row";

  const rebuild = () => {
    const opts = Array.from(sel.options).slice(0, 8);
    strip.innerHTML = opts.map(o =>
      `<button type="button" class="quick-chip ${sel.value === o.value ? "active" : ""}" data-catval="${esc(o.value)}">${esc(o.textContent.trim())}</button>`
    ).join("");
  };
  strip.addEventListener("click", (e) => {
    const b = e.target.closest("[data-catval]");
    if (!b) return;
    setInputVal(sel, b.dataset.catval);
    rebuild();
  });
  sel.addEventListener("change", rebuild);
  new MutationObserver(rebuild).observe(sel, { childList: true });
  rebuild();
  field.appendChild(strip);
}

function mountIncomeSourceChips() {
  const inp = document.getElementById("incSource");
  if (!inp || inp.dataset.srcChips) return;
  inp.dataset.srcChips = "1";
  const field = inp.closest(".field");
  if (!field) return;
  const sources = ["Salary", "Freelance", "Dividend", "Reimbursement", "Safekeeping", "Bonus"];
  const bar = document.createElement("div");
  bar.className = "quick-chips-row";
  bar.innerHTML = sources.map(s => `<button type="button" class="quick-chip" data-src="${s}">${s}</button>`).join("");
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-src]");
    if (!b) return;
    setInputVal(inp, b.dataset.src);
    if (b.dataset.src === "Reimbursement") setInputVal(document.getElementById("incKind"), "REIMBURSEMENT");
    if (b.dataset.src === "Safekeeping") setInputVal(document.getElementById("incKind"), "CUSTODY");
  });
  field.appendChild(bar);
}

/**
 * Enhances transaction modals with quick chips, segmented toggles, natural-language
 * quick-parse, and progressive disclosure.
 *
 * @returns {void}
 */
export function initSmartModals() {
  mountSmartExpenseParser();
  mountExpenseCategoryPills();
  mountIncomeSourceChips();

  addAmountChips("expAmount", [100, 250, 500, 1000, 5000], "add");
  addAmountChips("incAmount", [5000, 10000, 25000, 50000], "add");
  addAmountChips("budLimit", [5000, 10000, 15000, 25000], "set");
  addAmountChips("depAmount", [500, 1000, 2500, 5000, 10000], "add");
  addAmountChips("loanAmount", [500, 1000, 2000, 5000], "add");

  addDateChips("expDate", [{ label: "Today", days: 0 }, { label: "Yesterday", days: -1 }, { label: "-2d", days: -2 }]);
  addDateChips("incDate", [{ label: "Today", days: 0 }, { label: "Yesterday", days: -1 }]);
  addDateChips("loanDueDate", [{ label: "+7d", days: 7 }, { label: "+14d", days: 14 }, { label: "+30d", days: 30 }]);

  mountSegmentedToggle("expRecurring", { false: "One-Time", true: "Recurring" });
  mountSegmentedToggle("expPayment", { UPI: "UPI", CARD: "Card", CASH: "Cash", NETBANKING: "Bank" });
  mountSegmentedToggle("incKind", { SALARY: "Salary", OTHER: "Other", REIMBURSEMENT: "Reimburse", CUSTODY: "Safekeeping" });
  mountSegmentedToggle("incRecurring", { false: "One-Time", true: "Recurring" });
  mountSegmentedToggle("goalRecurring", { false: "Manual", true: "Auto-Save" });
  mountSegmentedToggle("loanType", { LENT: "Lent (Owed to me)", BORROWED: "Borrowed (I owe)" });

  mountProgressiveDisclosure();
}
