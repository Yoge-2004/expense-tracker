/* ==========================================================================
   SERVICE WORKER FOR EXPENSE TRACKER PRO
   Enables Web Push notifications, immediate offline caching, and background
   debit transaction alerts.
   ========================================================================== */

const CACHE_NAME = "expense-tracker-cache-v6";
const DATA_CACHE_NAME = "expense-tracker-data-v1";
const CACHE_PREFIX = "expense-tracker-";
const MAX_STATIC_CACHE_ENTRIES = 120;
const ASSETS_TO_CACHE = [
    "css/style.css",
    "css/motion-extended.css",
    "css/dashboard-powerbi.css",
    "css/ai-intelligence.css",
    "js/api.js",
    "js/modules/dashboard-ml.js",
    "js/modules/dashboard-notifications.js",
    "favicon.ico",
    "assets/icon-192.png",
    "assets/badge-72.png",
    "assets/custom_chime.wav"
];

function isStaticAsset(request, url) {
    return request.method === "GET"
        && url.origin === self.location.origin
        && !request.headers?.has("range")
        && !url.search
        && /\.(?:css|js|mjs|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|otf)$/i.test(url.pathname);
}

async function cacheStaticResponse(cache, request, response) {
    const cacheControl = response.headers?.get("cache-control") || "";
    if (!response?.ok || response.status !== 200 || response.type !== "basic" || /(?:private|no-store)/i.test(cacheControl)) return;
    await cache.put(request, response.clone());
    const keys = await cache.keys();
    for (const key of keys.slice(0, Math.max(0, keys.length - MAX_STATIC_CACHE_ENTRIES))) {
        await cache.delete(key);
    }
}

// Helper to guarantee safe, fully-qualified HTTP(S) URLs for notification icons and badges
function toAbsoluteUrl(path) {
    try {
        if (!path || typeof path !== "string") return "";
        const trimmed = path.trim();
        const resolved = new URL(trimmed, self.location.origin);
        if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
            return "";
        }
        return resolved.href;
    } catch (_) {
        return "";
    }
}

function toSafeSameOriginUrl(path, fallback = "/dashboard.html") {
    try {
        if (!path || typeof path !== "string") return fallback;
        const resolved = new URL(path.trim(), self.location.origin);
        if (resolved.origin !== self.location.origin || (resolved.protocol !== "http:" && resolved.protocol !== "https:")) {
            return fallback;
        }
        return `${resolved.pathname}${resolved.search}${resolved.hash}` || fallback;
    } catch (_) {
        return fallback;
    }
}

// Install event - Pre-cache core shell resiliently (safe across root, subpaths, and IDE preview servers)
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            const cachePromises = ASSETS_TO_CACHE.map(async (asset) => {
                try {
                    const request = new Request(new URL(asset, self.location.origin), { cache: "reload" });
                    if (!isStaticAsset(request, new URL(request.url))) return;
                    const response = await fetch(request);
                    await cacheStaticResponse(cache, request, response);
                } catch (_) {
                    // Non-blocking: safe fallback for IDE preview servers like localhost:63342
                }
            });
            await Promise.allSettled(cachePromises);
        })
    );
    self.skipWaiting();
});

// Activate event - Cleanup obsolete caches
self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME) {
                        return caches.delete(key);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

// Handle explicit cache clear messages (e.g. on user logout from browser-session.js)
self.addEventListener("message", (event) => {
    if (event.data && event.data.type === "CLEAR_API_CACHE") {
        event.waitUntil(caches.delete(DATA_CACHE_NAME).catch(() => {}));
    }
});

// Fetch event - Cache bounded public static assets; keep navigation and API data network-only.
self.addEventListener("fetch", (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // Let the browser handle cross-origin API/CDN requests directly (CORS, cookies, live sync, test routing)
    if (url.origin !== self.location.origin) return;

    // Let navigation, API, and dynamic content use the browser's normal network path.
    if (request.method !== "GET" || url.protocol !== "http:" && url.protocol !== "https:"
            || url.origin !== self.location.origin || url.pathname.startsWith("/api/")
            || request.mode === "navigate" || !isStaticAsset(request, url)) return;

    event.respondWith(
        caches.open(CACHE_NAME).then(async (cache) => {
            try {
                const response = await fetch(request);
                await cacheStaticResponse(cache, request, response);
                return response;
            } catch {
                return (await cache.match(request)) || Response.error();
            }
        })
    );
});

// Push event - Trigger instant system notification
self.addEventListener("push", (event) => {
    const defaultIcon = toAbsoluteUrl("/assets/icon-192.png");
    const defaultBadge = toAbsoluteUrl("/assets/badge-72.png");
    let data = {
        title: "Immediate Debit Alert",
        body: "A new debit transaction has occurred.",
        icon: defaultIcon,
        badge: defaultBadge,
        url: "/dashboard.html",
        data: {}
    };
    if (event.data) {
        try {
            const json = event.data.json();
            if (json && typeof json === "object") {
                data = Object.assign(data, json);
            }
        } catch (e) {
            data.body = event.data.text();
        }
    }
    const safeUrl = toSafeSameOriginUrl(data.url, "/dashboard.html");
    const options = {
        body: String(data.body || ""),
        icon: toAbsoluteUrl(data.icon) || defaultIcon,
        badge: toAbsoluteUrl(data.badge) || defaultBadge,
        vibrate: [100, 50, 100],
        data: {
            ...(data.data && typeof data.data === "object" ? data.data : {}),
            url: safeUrl
        },
        actions: [
            { action: "open_record", title: "Record / Categorize" },
            { action: "dismiss", title: "Dismiss" }
        ]
    };
    event.waitUntil(
        self.registration.showNotification(String(data.title || "Immediate Debit Alert"), options)
    );
});

// Notification Click event
self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    if (event.action === "dismiss") {
        return;
    }
    const targetUrl = toSafeSameOriginUrl(
        event.notification.data && event.notification.data.url,
        "/dashboard.html"
    );
    event.waitUntil(
        clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
            for (const client of clientList) {
                if (client.url.includes("dashboard.html") && "focus" in client) {
                    client.postMessage({
                        type: "DEBIT_NOTIFICATION_CLICKED",
                        data: event.notification.data
                    });
                    return client.focus();
                }
            }
            if (clients.openWindow) {
                return clients.openWindow(targetUrl);
            }
        })
    );
});
