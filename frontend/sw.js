/* Network-First Service Worker */
const CACHE_NAME = "expense-tracker-flagship-v114";
const CACHE_PREFIX = "expense-tracker-";
const MAX_STATIC_CACHE_ENTRIES = 120;

function isStaticAsset(request, url) {
  return request.method === "GET"
    && url.origin === self.location.origin
    && !request.headers?.has("range")
    && !url.search
    && /\.(?:css|js|mjs|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|otf)$/i.test(url.pathname);
}

async function cacheStaticResponse(request, response) {
  const cacheControl = response.headers?.get("cache-control") || "";
  if (!response?.ok || response.status !== 200 || response.type !== "basic" || /(?:private|no-store)/i.test(cacheControl)) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_STATIC_CACHE_ENTRIES))) {
    await cache.delete(key);
  }
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try { url = new URL(req.url); } catch { return; }

  // Only intercept http(s) same-origin static assets; ignore chrome-extension://, blob:, data:, and /api/
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || req.mode === "navigate") return;
  if (!isStaticAsset(req, url)) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        event.waitUntil(cacheStaticResponse(req, res).catch(() => {}));
        return res;
      })
      .catch(async () => (await caches.open(CACHE_NAME)).match(req).then((cached) => cached || Response.error()))
  );
});
