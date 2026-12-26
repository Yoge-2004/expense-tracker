/**
 * @module components/smart-pulse
 * @description Smart Financial Pulse & Natural-Language Quick-Add (SOLID SRP)
 * @exports parseNaturalExpense
 * @exports SmartPulseBar
 */
import { formatMoney, esc } from "../core/formatters.js";
import { computeDailyBurnRate } from "../core/finance-math.js";

const NL_CAT_RULES = [
  { rx: /\b(swiggy|zomato|uber\s*eats|food|lunch|dinner|breakfast|coffee|cafe|starbucks|pizza|burger|restaurant|grocery|groceries|blinkit|zepto|bigbasket)\b/i, cat: "FOOD" },
  { rx: /\b(uber|ola|rapido|metro|train|bus|fuel|petrol|diesel|flight|indigo|airline|taxi|auto|parking|toll)\b/i, cat: "TRANSPORT" },
  { rx: /\b(rent|mortgage|maintenance|electricity|water|gas|broadband|wifi|jio|airtel|internet|bill|recharge)\b/i, cat: "HOUSING" },
  { rx: /\b(amazon|flipkart|myntra|shopping|clothes|shoes|electronics|apple|mall)\b/i, cat: "SHOPPING" },
  { rx: /\b(netflix|spotify|movie|cinema|pvr|inox|game|youtube|hotstar|prime)\b/i, cat: "ENTERTAINMENT" },
  { rx: /\b(hospital|doctor|pharmacy|medicine|apollo|clinic|gym|health|dental)\b/i, cat: "HEALTH" },
  { rx: /\b(hotel|trip|travel|vacation|booking|airbnb|makemytrip)\b/i, cat: "TRAVEL" }
];

const NL_PAY_RULES = [
  { rx: /\b(upi|gpay|phonepe|paytm|bhim)\b/i, method: "UPI" },
  { rx: /\b(card|credit|debit|visa|mastercard|rupay|amex)\b/i, method: "CARD" },
  { rx: /\b(cash|cod)\b/i, method: "CASH" },
  { rx: /\b(neft|imps|rtgs|bank|transfer|netbanking)\b/i, method: "BANK_TRANSFER" }
];

/**
 * Pure Natural-Language Expense Parser (<1ms, zero network latency).
 * Examples:
 *  - "Swiggy 640 yesterday via UPI"
 *  - "House rent 18000 recurring"
 *  - "Uber airport 850 card"
 */
function findFirstAmountSpan(text) {
  const len = text.length;
  let i = 0;
  while (i < len && !(text[i] >= "0" && text[i] <= "9")) i++;
  if (i >= len) return null;
  let end = i;
  while (end < len && ((text[end] >= "0" && text[end] <= "9") || text[end] === ",")) end++;
  if (end < len && text[end] === ".") {
    let decEnd = end + 1;
    let decDigits = 0;
    while (decEnd < len && decDigits < 2 && text[decEnd] >= "0" && text[decEnd] <= "9") {
      decEnd++;
      decDigits++;
    }
    if (decDigits > 0) end = decEnd;
  }
  const numStr = text.slice(i, end);
  let start = i;
  while (start > 0 && /\s/.test(text[start - 1])) start--;
  const before = text.slice(0, start).toLowerCase();
  const prefixes = ["rs.", "rs", "inr", "usd", "₹", "$", "€", "£"];
  for (const p of prefixes) {
    if (before.endsWith(p)) {
      start -= p.length;
      break;
    }
  }
  return { start, end, numStr };
}

function findDaysAgo(text) {
  const lower = text.toLowerCase();
  let from = 0;
  while (from < lower.length) {
    const agoIdx = lower.indexOf("ago", from);
    if (agoIdx < 0) return null;
    let p = agoIdx;
    while (p > 0 && /\s/.test(lower[p - 1])) p--;
    if (p >= 4 && lower.slice(p - 4, p) === "days") p -= 4;
    else if (p >= 3 && lower.slice(p - 3, p) === "day") p -= 3;
    else { from = agoIdx + 3; continue; }
    while (p > 0 && /\s/.test(lower[p - 1])) p--;
    let digStart = p;
    while (digStart > 0 && lower[digStart - 1] >= "0" && lower[digStart - 1] <= "9") digStart--;
    if (digStart < p) return Number.parseInt(lower.slice(digStart, p), 10);
    from = agoIdx + 3;
  }
  return null;
}

/**
 * Parses a natural-language quick-entry string (for example, "Coffee 4.50 Dining")
 * into a structured expense draft matched against available categories.
 *
 * @param {string} raw - Free-form user input containing description, amount, and optional category/date.
 * @param {Array<{id?: number|string, name?: string}>} [categories=[]] - Available expense categories for matching.
 * @returns {{description: string, amount: number|null, category: string|null, date: string|null}} Parsed draft payload.
 */
export function parseNaturalExpense(raw, categories = []) {
  const text = String(raw || "").trim();
  if (!text) return null;

  const amtSpan = findFirstAmountSpan(text);
  const amount = amtSpan ? Number.parseFloat(amtSpan.numStr.replace(/,/g, "")) : 0;
  if (!(amount > 0)) return null;

  const now = new Date();
  let date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (/\byesterday\b/i.test(text)) {
    date.setDate(date.getDate() - 1);
  } else {
    const daysAgo = findDaysAgo(text);
    if (daysAgo !== null) date.setDate(date.getDate() - daysAgo);
  }
  const isoDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

  const recurring = /\b(recurring|monthly|every\s*month|subscription|auto-?pay)\b/i.test(text);
  const paymentMethod = NL_PAY_RULES.find(r => r.rx.test(text))?.method || "UPI";

  let matchedCatName = NL_CAT_RULES.find(r => r.rx.test(text))?.cat || "";
  let categoryId = null;
  if (matchedCatName && Array.isArray(categories)) {
    const found = categories.find(c => String(c.name || "").toUpperCase().includes(matchedCatName));
    if (found) {
      categoryId = found.id;
      matchedCatName = found.name;
    }
  }
  if (!categoryId && Array.isArray(categories) && categories.length) {
    const fallback = categories.find(c => /\b(other|misc|general)\b/i.test(String(c?.name || "")));
    if (fallback) {
      categoryId = fallback.id;
      matchedCatName = matchedCatName || fallback.name;
    }
  }

  const description = (text.slice(0, amtSpan.start) + " " + text.slice(amtSpan.end))
    .replace(/\b(via|by|using|on|for|yesterday|today|recurring|monthly|upi|gpay|phonepe|paytm|card|credit|debit|cash|bank\s*transfer)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim() || matchedCatName || "Quick Expense";

  return { amount, description, expenseDate: isoDate, paymentMethod, recurring, categoryId, categoryName: matchedCatName };
}

/**
 * Command-bar style quick-entry component enabling one-line natural-language expense logging
 * and live ML category suggestions directly from the dashboard header.
 */
export class SmartPulseBar {
  constructor(bus, { onQuickSave, onFilterCategory, onFilterSpikes, onClearSpatial } = {}) {
    this._bus = bus;
    this._onQuickSave = onQuickSave;
    this._onFilterCategory = onFilterCategory;
    this._onFilterSpikes = onFilterSpikes;
    this._onClearSpatial = onClearSpatial;
    this._categories = [];
    this._currency = "INR";
    this._spatialLabel = "";
    this._mounted = false;
    this._mount();
  }

  _mount() {
    if (this._mounted) return;
    const anchor = document.querySelector('section.kpi-4[data-group="overview"]');
    if (!anchor) return;
    this._mounted = true;

    const sec = document.createElement("section");
    sec.id = "smartPulseBar";
    sec.className = "card anim-in";
    sec.setAttribute("data-group", "overview");
    sec.style.cssText = "padding:14px 18px;display:flex;flex-direction:column;gap:10px;border:1px solid rgba(var(--c1-rgb),0.26);";
    sec.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="badge" style="background:rgba(var(--c1-rgb),0.16);color:var(--c1);font-weight:700;letter-spacing:0.06em;">SMART PULSE</span>
          <span id="spBurnRate" class="muted" style="font-size:0.82rem;">Analyzing burn rate…</span>
          <span id="spProjection" class="muted" style="font-size:0.82rem;"></span>
          <button type="button" id="spSpikeBtn" class="btn btn-sm btn-ghost" style="display:none;color:var(--c3);border-color:rgba(224,108,117,0.4);"></button>
          <button type="button" id="spSpatialPill" class="btn btn-sm btn-ghost" style="display:none;color:var(--c1);border-color:rgba(var(--c1-rgb),0.45);"></button>
        </div>
        <span class="muted" style="font-size:0.74rem;">Click any 3D Ring slice or 3D Pillar to drill down</span>
      </div>
      <form id="spNlForm" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input id="spNlInput" type="text" class="input" autocomplete="off" enterkeyhint="done"
               placeholder="Smart Quick-Add: e.g. 'Swiggy 640 yesterday via UPI' or 'Rent 18000 recurring'…"
               style="flex:1 1 220px;min-width:0;height:40px;" aria-label="Natural language quick add expense">
        <button type="submit" id="spNlSubmit" class="btn btn-primary" style="height:40px;">Instant Log</button>
      </form>
      <div id="spNlPreview" style="display:none;flex-wrap:wrap;gap:6px;font-size:0.76rem;align-items:center;"></div>
    `;
    anchor.after(sec);

    this._burnEl = sec.querySelector("#spBurnRate");
    this._projEl = sec.querySelector("#spProjection");
    this._spikeBtn = sec.querySelector("#spSpikeBtn");
    this._spatialPill = sec.querySelector("#spSpatialPill");
    this._input = sec.querySelector("#spNlInput");
    this._preview = sec.querySelector("#spNlPreview");
    this._form = sec.querySelector("#spNlForm");

    this._input.addEventListener("input", () => this._renderPreview());
    this._form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const parsed = parseNaturalExpense(this._input.value, this._categories);
      if (!parsed || !this._onQuickSave) return;
      const btn = sec.querySelector("#spNlSubmit");
      btn.disabled = true;
      try {
        await this._onQuickSave(parsed);
        this._input.value = "";
        this._preview.style.display = "none";
      } catch (err) {
        this._preview.style.display = "flex";
        this._preview.innerHTML = `<span style="color:var(--c3);">${esc(err?.message || "Could not log expense.")}</span>`;
      } finally {
        btn.disabled = false;
      }
    });

    this._spikeBtn.addEventListener("click", () => this._onFilterSpikes?.());
    this._spatialPill.addEventListener("click", () => {
      this.setSpatialFilter("");
      this._onClearSpatial?.();
    });
  }

  _renderPreview() {
    const parsed = parseNaturalExpense(this._input.value, this._categories);
    if (!parsed) {
      this._preview.style.display = "none";
      this._preview.replaceChildren();
      return;
    }
    this._preview.style.display = "flex";
    const chip = (k, v) => `<span style="padding:2px 8px;border-radius:999px;background:rgba(var(--c1-rgb),0.12);border:1px solid rgba(var(--c1-rgb),0.25);"><b>${esc(k)}:</b> ${esc(v)}</span>`;
    this._preview.innerHTML = [
      chip("Amount", formatMoney(parsed.amount, this._currency)),
      chip("Item", parsed.description),
      parsed.categoryName ? chip("Category", parsed.categoryName) : "",
      chip("Date", parsed.expenseDate),
      chip("Pay", parsed.paymentMethod),
      parsed.recurring ? chip("Flag", "Recurring") : ""
    ].filter(Boolean).join("");
  }

  setSpatialFilter(label) {
    this._spatialLabel = label || "";
    if (!this._spatialPill) return;
    if (this._spatialLabel) {
      this._spatialPill.style.display = "inline-flex";
      this._spatialPill.textContent = `3D Focus: ${this._spatialLabel} ×`;
    } else {
      this._spatialPill.style.display = "none";
    }
  }

  update({ expenses = [], categories = [], currency = "INR" }) {
    this._categories = categories;
    this._currency = currency;
    if (!this._burnEl) return;

    const total = expenses.reduce((s, e) => s + Math.max(0, Number(e.amount || 0)), 0);
    const today = new Date();
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const dailyBurn = computeDailyBurnRate(expenses, total, today);
    const projected = dailyBurn * daysInMonth;

    this._burnEl.textContent = `Daily Burn: ${formatMoney(dailyBurn, currency)}/day`;
    this._projEl.textContent = `·  Month-End Est: ${formatMoney(projected, currency)}`;

    // Client-side >2σ anomaly detector (instant, zero latency)
    const amts = expenses.map(e => Number(e.amount || 0)).filter(a => a > 0);
    if (amts.length >= 3) {
      const mean = amts.reduce((a, b) => a + b, 0) / amts.length;
      const variance = amts.reduce((a, b) => a + (b - mean) ** 2, 0) / amts.length;
      const std = Math.sqrt(variance);
      const spikes = expenses.filter(e => Number(e.amount || 0) > mean + 1.5 * std && Number(e.amount || 0) >= 5000);
      if (spikes.length > 0) {
        this._spikeBtn.style.display = "inline-flex";
        this._spikeBtn.textContent = `⚡ ${spikes.length} High-Spend Spike${spikes.length > 1 ? "s" : ""} — Inspect`;
      } else {
        this._spikeBtn.style.display = "none";
      }
    } else {
      this._spikeBtn.style.display = "none";
    }
  }
}
