/**
 * @module core/api-config
 * @description Smart Backend URL Auto-Discovery (Fixes 404 on Dev Ports)
 * @exports resolveApiBase
 * @exports setApiBase
 * @exports buildApiUrl
 */
const CLOUD_FALLBACK = "https://yoge-2004-expense-tracker-backend.hf.space";
const LOCAL_BACKEND  = "http://localhost:8080";
const STORAGE_KEY    = "et_api_base_url";

function trimTrailingSlashes(value) {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end--;
  return value.slice(0, end);
}

export function resolveApiBase() {
  try {
    const custom = localStorage.getItem(STORAGE_KEY);
    if (custom !== null && custom.trim() !== "") {
      const clean = trimTrailingSlashes(custom.trim());
      if (/^https?:\/\//i.test(clean)) return clean;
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

export function setApiBase(url) {
  try {
    const clean = trimTrailingSlashes(String(url || "").trim());
    if (!clean) localStorage.removeItem(STORAGE_KEY);
    else if (/^https?:\/\//i.test(clean)) localStorage.setItem(STORAGE_KEY, clean);
  } catch {}
}

export function buildApiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  const base = resolveApiBase();
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export { LOCAL_BACKEND, CLOUD_FALLBACK };
