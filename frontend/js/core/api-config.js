/**
 * @module core/api-config
 * @description Smart backend URL auto-discovery that resolves the active API origin
 * across Spring Boot (`:8080`), Hugging Face Spaces (`*.hf.space`), Netlify same-origin
 * proxies (`*.netlify.app`), local dev servers (`localhost`), and static hosts.
 *
 * @exports resolveApiBase
 * @exports setApiBase
 * @exports buildApiUrl
 * @exports LOCAL_BACKEND
 * @exports CLOUD_FALLBACK
 *
 * @example
 *
 * const url = buildApiUrl("/api/expenses/user/1");
 * // Override backend target during local debugging:
 * setApiBase("http://localhost:8080");
 */
const CLOUD_FALLBACK = "https://yoge-2004-expense-tracker-backend.hf.space";
const LOCAL_BACKEND  = "http://localhost:8080";
const STORAGE_KEY    = "et_api_base_url";
const TRUSTED_API_ORIGINS = new Set([new URL(CLOUD_FALLBACK).origin, new URL(LOCAL_BACKEND).origin]);

function isLoopback(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function parseHttpUrl(value) {
  try {
    const base = typeof window !== "undefined"
      ? (window.location?.href || window.location?.origin || "http://localhost")
      : "http://localhost";
    const url = new URL(value, base);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function isAllowedApiBase(value) {
  const url = parseHttpUrl(value);
  return Boolean(url && url.pathname === "/" && !url.search && !url.hash
    && (TRUSTED_API_ORIGINS.has(url.origin) || isLoopback(url.hostname)));
}

/**
 * Strips one or more trailing forward slashes from a base URL string.
 *
 * @param {string} value - Raw URL string.
 * @returns {string} URL without trailing slashes.
 */
function trimTrailingSlashes(value) {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end--;
  return value.slice(0, end);
}

/**
 * Resolves the active backend base URL using explicit `localStorage` overrides first,
 * followed by host/port auto-detection.
 *
 * @returns {string} Empty string (`""`) for same-origin deployments, or an absolute
 * `http(s)://...` origin with no trailing slash.
 * @example
 * const base = resolveApiBase();
 * // Returns "" when served by Spring Boot :8080 or Netlify proxy,
 * // or "http://localhost:8080" when opened via Live Server :5500.
 */
export function resolveApiBase() {
  try {
    const custom = localStorage.getItem(STORAGE_KEY);
    if (custom !== null && custom.trim() !== "") {
      const clean = trimTrailingSlashes(custom.trim());
      if (isAllowedApiBase(clean)) return clean;
    }
  } catch {}

  const { protocol, hostname, port } = window.location;
  // Already served directly by Spring Boot (:8080) or Hugging Face Space (:7860 / *.hf.space)
  if (port === "8080" || port === "7860" || hostname.endsWith(".hf.space")) {
    return "";
  }
  // Opened via Live Server (:5500), IntelliJ (:63342), Vite (:5173), Python http.server, or file://
  if (protocol === "file:" || hostname === "localhost" || hostname === "127.0.0.1") {
    return LOCAL_BACKEND;
  }
  // Hosted on Netlify: netlify.toml proxies /api/* to the backend, so call it same-origin. Calling the Space
  // directly turns every request into a cross-site one, which depends on the Space's CORS settings and shows up as
  // a bare "Failed to fetch" whenever the Space is still waking up (its loading page carries no CORS headers).
  if (hostname.endsWith(".netlify.app") || hostname.endsWith(".netlify.live")) {
    return "";
  }
  // Any other static host (GitHub Pages, Vercel) has no proxy, so it has to talk to the backend directly.
  return CLOUD_FALLBACK;
}

/**
 * Persists a custom backend origin override in `localStorage`, or clears it when blank.
 *
 * @param {string} url - Full `http(s)://` origin or empty string to reset to auto-discovery.
 * @example
 * setApiBase("http://localhost:8080");
 * // Reset to automatic detection:
 * setApiBase("");
 */
export function setApiBase(url) {
  try {
    const clean = trimTrailingSlashes(String(url || "").trim());
    if (!clean) localStorage.removeItem(STORAGE_KEY);
    else if (isAllowedApiBase(clean)) localStorage.setItem(STORAGE_KEY, clean);
  } catch {}
}

/**
 * Builds a fully qualified or same-origin API request URL from a relative path.
 * Already-absolute `http(s)://` URLs are returned unchanged.
 *
 * @param {string} path - Relative API path (e.g. `"/api/health"`) or absolute URL.
 * @returns {string} Resolved request URL ready for `fetch()`.
 * @example
 * const endpoint = buildApiUrl("/api/reports/monthly/user/1?year=2026&month=12");
 */
export function buildApiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  const base = resolveApiBase();
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Returns whether a request URL is safe to use with authenticated API transport.
 * Same-origin application requests, the configured backend, and local development
 * servers are trusted; arbitrary absolute URLs are not.
 */
export function isTrustedApiUrl(path) {
  const url = parseHttpUrl(buildApiUrl(path));
  if (!url) return false;
  try {
    if (url.origin === new URL(window.location.href).origin) return true;
  } catch {}
  return TRUSTED_API_ORIGINS.has(url.origin) || isLoopback(url.hostname);
}

export function supportsBrowserCookieSession() {
  try {
    if (typeof window === "undefined") return false;
    const page = new URL(window.location?.href || window.location?.origin);
    const api = new URL(buildApiUrl("/api"), page.href);
    return page.origin === api.origin || (isLoopback(page.hostname) && isLoopback(api.hostname));
  } catch {
    return false;
  }
}

export { LOCAL_BACKEND, CLOUD_FALLBACK };
