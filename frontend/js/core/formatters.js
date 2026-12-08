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

/** Decodes a Base64URL string into a Uint8Array for WebAuthn challenges and credential IDs. */
export function b64uToBytes(str) {
  const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
  return Uint8Array.from(atob(b64 + pad), c => c.charCodeAt(0));
}

/** Encodes an ArrayBuffer or Uint8Array as an unpadded Base64URL string. */
export function bytesToB64u(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
