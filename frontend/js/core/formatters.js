/**
 * @module core/formatters
 * @description Pure Currency, Date & HTML Escaping Utilities
 * @exports formatMoney
 * @exports formatDate
 * @exports esc
 * @exports todayISO
 * @exports b64uToBytes
 * @exports bytesToB64u
 * @exports parseWebAuthnOptions
 * @exports serializeWebAuthnAssertion
 */
const SYM = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED ", SGD: "S$", CAD: "C$", AUD: "A$", JPY: "¥" };

export function formatMoney(amount, currency = "INR") {
  const raw = Number(amount);
  const n = Number.isFinite(raw) ? raw : 0;
  const abs = Math.abs(n);
  const locale = currency === "INR" ? "en-IN" : "en-US";
  const formatted = abs.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}${SYM[currency] || `${currency} `}${formatted}`;
}

/**
 * Formats an ISO date string into a concise locale-aware display label (e.g., `"Dec 26, 2026"`).
 *
 * @param {string|Date|null|undefined} iso - ISO-8601 date string or `Date` object.
 * @returns {string} Formatted date string, or `"—"` when empty/invalid.
 */
export function formatDate(iso) {
  if (!iso) return "";
  const raw = Array.isArray(iso) && iso.length >= 3
    ? `${iso[0]}-${String(iso[1]).padStart(2, "0")}-${String(iso[2]).padStart(2, "0")}`
    : String(iso).slice(0, 10);
  const d = new Date(raw + "T00:00:00");
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Escapes HTML metacharacters (`&`, `<`, `>`, `"`, `'`) to neutralize XSS payloads before DOM insertion.
 *
 * @param {unknown} str - Raw value to escape.
 * @returns {string} HTML-safe string.
 */
export function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
}

/**
 * Returns today's local calendar date formatted as `YYYY-MM-DD`.
 *
 * @returns {string} Local ISO date string.
 */
export function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Decodes a Base64URL string into a Uint8Array for WebAuthn challenges and credential IDs. */
export function b64uToBytes(str) {
  const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
  return Uint8Array.from(atob(b64 + pad), c => c.charCodeAt(0));
}

/** Encodes an ArrayBuffer or Uint8Array as an unpadded Base64URL string. */
export function bytesToB64u(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  let encoded = btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
  while (encoded.endsWith("=")) encoded = encoded.slice(0, -1);
  return encoded;
}

/**
 * Unwraps & decodes a WebAuthn ceremony payload returned by the backend
 * (supports both parsed objects and Yubico stringified `publicKey` JSON).
 */
export function parseWebAuthnOptions(resp) {
  const fromJson = (v) => {
    if (typeof v !== "string") return v;
    try { return JSON.parse(v); } catch { return null; }
  };
  const candidate = resp?.optionsJson != null
    ? fromJson(resp.optionsJson)
    : (resp?.publicKey != null ? fromJson(resp.publicKey) : resp);
  const pub = { ...(candidate?.publicKey || candidate || {}) };
  if (!pub.challenge) {
    throw new Error("Passkey challenge is missing from the server response.");
  }
  if (typeof pub.challenge === "string") pub.challenge = b64uToBytes(pub.challenge);
  if (pub.user && typeof pub.user.id === "string") {
    pub.user = { ...pub.user, id: b64uToBytes(pub.user.id) };
  }
  if (Array.isArray(pub.allowCredentials)) {
    pub.allowCredentials = pub.allowCredentials.map(c => ({
      ...c,
      id: typeof c.id === "string" ? b64uToBytes(c.id) : c.id
    }));
  }
  if (Array.isArray(pub.excludeCredentials)) {
    pub.excludeCredentials = pub.excludeCredentials.map(c => ({
      ...c,
      id: typeof c.id === "string" ? b64uToBytes(c.id) : c.id
    }));
  }
  return pub;
}

/** Serializes a navigator.credentials.get() PublicKeyCredential into Yubico JSON format. */
export function serializeWebAuthnAssertion(cred) {
  return JSON.stringify({
    id: cred.id,
    rawId: bytesToB64u(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bytesToB64u(cred.response.clientDataJSON),
      authenticatorData: bytesToB64u(cred.response.authenticatorData),
      signature: bytesToB64u(cred.response.signature),
      userHandle: cred.response.userHandle ? bytesToB64u(cred.response.userHandle) : null
    },
    clientExtensionResults: typeof cred.getClientExtensionResults === "function" ? cred.getClientExtensionResults() : {}
  });
}
