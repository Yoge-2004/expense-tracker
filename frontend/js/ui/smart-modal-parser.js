/**
 * @module ui/smart-modal-parser
 * @description Natural-language quick-parse bar for the expense modal and progressive
 * disclosure visibility sync across financial modal forms.
 * @exports isoOffset
 * @exports setInputVal
 * @exports mountSmartExpenseParser
 * @exports mountProgressiveDisclosure
 */

const KEYWORD_MAP = {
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

export function isoOffset(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function setInputVal(el, val) {
  if (!el) return;
  el.value = String(val);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

export function mountSmartExpenseParser() {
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

  const applyParse = () => {
    const raw = document.getElementById("expSmartLine")?.value.trim();
    if (!raw) return;

    let text = raw;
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

    if (/\b(recurring|monthly|sub(?:scription)?)\b/i.test(text)) {
      setInputVal(document.getElementById("expRecurring"), "true");
      text = text.replace(/\b(recurring|monthly|sub(?:scription)?)\b/i, " ");
    }

    const catSel = document.getElementById("expCategory");
    if (catSel) {
      for (const [catName, rx] of Object.entries(KEYWORD_MAP)) {
        if (rx.test(raw)) {
          const opt = Array.from(catSel.options).find(o => o.textContent.toUpperCase().includes(catName) || (o.dataset.name || "").includes(catName));
          if (opt) { setInputVal(catSel, opt.value); break; }
        }
      }
    }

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

export function mountProgressiveDisclosure() {
  const toggleField = (elId, show) => {
    const el = document.getElementById(elId);
    const f = el?.closest(".field");
    if (f) f.style.display = show ? "" : "none";
  };

  const syncExpenseRec = () => {
    const rec = document.getElementById("expRecurring")?.value === "true";
    const row = document.getElementById("expRecFreqRow");
    if (row) row.style.display = rec ? "" : "none";
    toggleField("expInterval", rec && document.getElementById("expFrequency")?.value === "CUSTOM");
  };
  document.getElementById("expRecurring")?.addEventListener("change", syncExpenseRec);
  document.getElementById("expFrequency")?.addEventListener("change", syncExpenseRec);
  syncExpenseRec();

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

  const syncBudget = () => toggleField("budInterval", document.getElementById("budPeriod")?.value === "CUSTOM");
  document.getElementById("budPeriod")?.addEventListener("change", syncBudget);
  syncBudget();

  const syncGoal = () => {
    const rec = document.getElementById("goalRecurring")?.value === "true";
    toggleField("goalRecAmt", rec);
    toggleField("goalFreq", rec);
    toggleField("goalEndDate", rec);
  };
  document.getElementById("goalRecurring")?.addEventListener("change", syncGoal);
  syncGoal();

  const syncLoan = () => {
    const freq = document.getElementById("loanRemFreq")?.value || "NONE";
    toggleField("loanRemDate", freq !== "NONE");
    toggleField("loanRemTime", freq !== "NONE");
  };
  document.getElementById("loanRemFreq")?.addEventListener("change", syncLoan);
  syncLoan();
}
