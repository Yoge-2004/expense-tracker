/**
 * @module ui/smart-modals
 * @description Zero-Friction Effort-Reducing Modal Enhancer Adds: - 1-Line Natural-Language Quick-Parse ("Coffee 240 yesterday") on Expense - 1-Tap Quick Amount Chips (+100/+250/+500/+1K/+5K) across Amount modals - 1-Tap Date Shortcut Chips (Today / Yesterday / -2d) - 1-Tap Visual Category, Payment, Income Source & Segmented Toggles - Smart Progressive Disclosure (auto-hides optional Recurring/Reimb/Reminder fields until actually needed — zero visual clutter, 100% Spring DTO parity)
 * @exports initSmartModals
 */
import { esc } from "../core/formatters.js";

function isoOffset(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function setInputVal(el, val) {
  if (!el) return;
  el.value = String(val);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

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

  // Hide the underlying select (and any custom-select wrapper) while keeping form sync 100% live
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

function mountSmartExpenseParser() {
  const form = document.getElementById("expenseForm");
  if (!form || document.getElementById("expSmartLine")) return;

  const box = document.createElement("div");
  box.className = "smart-entry-bar";
  box.innerHTML = `
    <span class="smart-entry-icon" aria-hidden="true">✦</span>
    <input id="expSmartLine" type="text" class="smart-entry-input" placeholder="Quick fill: e.g. Coffee 240 yesterday, Uber 450, Rent 24500 recurring…" autocomplete="off" />
    <button type="button" id="expSmartApply" class="btn btn-xs">Fill</button>
  `;
  form.prepend(box);

  const keywordMap = {
    FOOD: /coffee|tea|dosa|lunch|dinner|breakfast|swiggy|zomato|grocer|pizza|burger|cafe|food|restaurant|snack|chai/i,
    TRANSPORT: /uber|ola|metro|cab|auto|petrol|fuel|diesel|flight|train|bus|parking|toll|rapido/i,
    UTILITIES: /bill|electric|water|fiber|wifi|internet|broadband|mobile|recharge|gas|power|jio|airtel/i,
    HOUSING: /rent|maintenance|emi|mortgage|society|deposit/i,
    HEALTH: /pharmacy|med|doctor|lab|hospital|clinic|gym|fitness|dental/i,
    TECH: /cloud|domain|server|github|openai|apple|laptop|software|hosting|aws|gcp/i,
    ENTERTAINMENT: /netflix|spotify|movie|imax|concert|game|steam|prime|hotstar|youtube/i,
    TRAVEL: /hotel|airbnb|resort|trip|vacation|stay|booking/i,
    SHOPPING: /amazon|flipkart|myntra|clothes|shoes|mall|shop|nike/i,
  };

  const applyParse = () => {
    const raw = document.getElementById("expSmartLine")?.value.trim();
    if (!raw) return;

    let text = raw;
    // 1. Extract amount (linear scan, no regex backtracking)
    const numStart = text.search(/\d/);
    if (numStart >= 0) {
      let numEnd = numStart;
      while (numEnd < text.length && ((text[numEnd] >= "0" && text[numEnd] <= "9") || text[numEnd] === ",")) numEnd++;
      if (numEnd < text.length && text[numEnd] === ".") {
        let decEnd = numEnd + 1;
        let decCount = 0;
        while (decEnd < text.length && decCount < 2 && text[decEnd] >= "0" && text[decEnd] <= "9") {
          decEnd++;
          decCount++;
        }
        if (decCount > 0) numEnd = decEnd;
      }
      const amt = Number(text.slice(numStart, numEnd).replace(/,/g, ""));
      if (!Number.isNaN(amt) && amt > 0) setInputVal(document.getElementById("expAmount"), amt);
      let cutStart = numStart;
      while (cutStart > 0 && /\s/.test(text[cutStart - 1])) cutStart--;
      const beforeLower = text.slice(0, cutStart).toLowerCase();
      for (const prefix of ["rs.", "rs", "inr", "₹", "$"]) {
        if (beforeLower.endsWith(prefix)) { cutStart -= prefix.length; break; }
      }
      text = `${text.slice(0, cutStart)} ${text.slice(numEnd)}`;
    }

    // 2. Extract relative date
    if (/\byesterday\b/i.test(text)) {
      setInputVal(document.getElementById("expDate"), isoOffset(-1));
      text = text.replace(/\byesterday\b/i, " ");
    } else if (/\btoday\b/i.test(text)) {
      setInputVal(document.getElementById("expDate"), isoOffset(0));
      text = text.replace(/\btoday\b/i, " ");
    } else if (/\b(\d+)\s*d(?:ays?)?\s*ago\b/i.test(text)) {
      const m = text.match(/\b(\d+)\s*d(?:ays?)?\s*ago\b/i);
      setInputVal(document.getElementById("expDate"), isoOffset(-Number(m[1])));
      text = text.replace(m[0], " ");
    }

    // 3. Extract recurring flag
    if (/\b(recurring|monthly|sub(?:scription)?)\b/i.test(text)) {
      setInputVal(document.getElementById("expRecurring"), "true");
      text = text.replace(/\b(recurring|monthly|sub(?:scription)?)\b/i, " ");
    }

    // 4. Match category
    const catSel = document.getElementById("expCategory");
    if (catSel) {
      for (const [catName, rx] of Object.entries(keywordMap)) {
        if (rx.test(raw)) {
          const opt = Array.from(catSel.options).find(o => o.textContent.toUpperCase().includes(catName) || (o.dataset.name || "").includes(catName));
          if (opt) { setInputVal(catSel, opt.value); break; }
        }
      }
    }

    // 5. Remaining cleaned text -> description
    const desc = text.replace(/\s+/g, " ").trim();
    if (desc) setInputVal(document.getElementById("expDesc"), desc.charAt(0).toUpperCase() + desc.slice(1));
  };

  box.querySelector("#expSmartApply").addEventListener("click", applyParse);
  box.querySelector("#expSmartLine").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.isComposing || e.keyCode === 229) return;
      applyParse();
    }
  });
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

function mountProgressiveDisclosure() {
  const toggleField = (elId, show) => {
    const el = document.getElementById(elId);
    const f = el?.closest(".field");
    if (f) f.style.display = show ? "" : "none";
  };

  // Expense: show Frequency + Interval Days immediately when Recurring is toggled ON
  const syncExpenseRec = () => {
    const rec = document.getElementById("expRecurring")?.value === "true";
    const row = document.getElementById("expRecFreqRow");
    if (row) row.style.display = rec ? "" : "none";
    const custom = rec && document.getElementById("expFrequency")?.value === "CUSTOM";
    toggleField("expInterval", custom);
  };
  document.getElementById("expRecurring")?.addEventListener("change", syncExpenseRec);
  document.getElementById("expFrequency")?.addEventListener("change", syncExpenseRec);
  syncExpenseRec();

  // Income: hide Frequency unless Recurring, default to MONTHLY when enabled, show Interval Days when CUSTOM
  const syncIncome = () => {
    const kind = document.getElementById("incKind")?.value || "";
    const reimb = kind === "REIMBURSEMENT";
    const nonRec = reimb || kind === "CUSTODY";
    const recEl = document.getElementById("incRecurring");
    if (nonRec && recEl?.value === "true") setInputVal(recEl, "false");
    toggleField("incRecurring", !nonRec);
    const rec = !nonRec && recEl?.value === "true";
    toggleField("incFrequency", rec);
    const freqEl = document.getElementById("incFrequency");
    if (rec && freqEl && !freqEl.value) setInputVal(freqEl, "MONTHLY");
    const incCustom = rec && freqEl?.value === "CUSTOM";
    const intBox = document.getElementById("incIntervalField");
    if (intBox) intBox.style.display = incCustom ? "" : "none";
    toggleField("incReimbCat", reimb);
    toggleField("incCountsMonth", !nonRec);
  };
  document.getElementById("incRecurring")?.addEventListener("change", syncIncome);
  document.getElementById("incKind")?.addEventListener("change", syncIncome);
  document.getElementById("incFrequency")?.addEventListener("change", syncIncome);
  syncIncome();

  // Budget: hide Interval Days unless Period === CUSTOM
  const syncBudget = () => {
    const custom = document.getElementById("budPeriod")?.value === "CUSTOM";
    toggleField("budInterval", custom);
  };
  document.getElementById("budPeriod")?.addEventListener("change", syncBudget);
  syncBudget();

  // Goal: hide Recurring Contribution / Frequency / End Date unless Recurring === true
  const syncGoal = () => {
    const rec = document.getElementById("goalRecurring")?.value === "true";
    toggleField("goalRecAmt", rec);
    toggleField("goalFreq", rec);
    toggleField("goalEndDate", rec);
  };
  document.getElementById("goalRecurring")?.addEventListener("change", syncGoal);
  syncGoal();

  // Loan: hide Reminder Date & Time unless Reminder Frequency !== NONE
  const syncLoan = () => {
    const freq = document.getElementById("loanRemFreq")?.value || "NONE";
    toggleField("loanRemDate", freq !== "NONE");
    toggleField("loanRemTime", freq !== "NONE");
  };
  document.getElementById("loanRemFreq")?.addEventListener("change", syncLoan);
  syncLoan();
}

/**
 * Enhances transaction modals with natural-language quick-parse, keyboard submission shortcuts,
 * and focus management.
 *
 * @returns {void}
 */
export function initSmartModals() {
  mountSmartExpenseParser();
  mountExpenseCategoryPills();
  mountIncomeSourceChips();

  // 1-Tap Quick Amount Chips across all financial modals
  addAmountChips("expAmount", [100, 250, 500, 1000, 5000], "add");
  addAmountChips("incAmount", [5000, 10000, 25000, 50000], "add");
  addAmountChips("budLimit", [5000, 10000, 15000, 25000], "set");
  addAmountChips("depAmount", [500, 1000, 2500, 5000, 10000], "add");
  addAmountChips("loanAmount", [500, 1000, 2000, 5000], "add");

  // 1-Tap Date Shortcuts
  addDateChips("expDate", [{ label: "Today", days: 0 }, { label: "Yesterday", days: -1 }, { label: "-2d", days: -2 }]);
  addDateChips("incDate", [{ label: "Today", days: 0 }, { label: "Yesterday", days: -1 }]);
  addDateChips("loanDueDate", [{ label: "+7d", days: 7 }, { label: "+14d", days: 14 }, { label: "+30d", days: 30 }]);

  // Tactile Segmented Pill Toggles replacing tedious 2-4 option dropdowns
  mountSegmentedToggle("expRecurring", { false: "One-Time", true: "Recurring" });
  mountSegmentedToggle("expPayment", { UPI: "UPI", CARD: "Card", CASH: "Cash", NETBANKING: "Bank" });
  mountSegmentedToggle("incKind", { SALARY: "Salary", OTHER: "Other", REIMBURSEMENT: "Reimburse", CUSTODY: "Safekeeping" });
  mountSegmentedToggle("incRecurring", { false: "One-Time", true: "Recurring" });
  mountSegmentedToggle("goalRecurring", { false: "Manual", true: "Auto-Save" });
  mountSegmentedToggle("loanType", { LENT: "Lent (Owed to me)", BORROWED: "Borrowed (I owe)" });

  mountProgressiveDisclosure();
}
