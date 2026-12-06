/* core/formatters.js — Pure Currency, Date & HTML Escaping Utilities */
const SYM = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED ", SGD: "S$", CAD: "C$", AUD: "A$", JPY: "¥" };

export function formatMoney(amount, currency = "INR") {
  const n = Number(amount || 0);
  const abs = Math.abs(n);
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const formatted = abs.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}${SYM[currency] || `${currency} `}${formatted}`;
}

export function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(String(iso).slice(0, 10) + "T00:00:00");
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
