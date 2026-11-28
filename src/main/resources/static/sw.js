/* ==========================================================================
   SERVICE WORKER FOR EXPENSE TRACKER PRO
   Enables Web Push notifications, immediate offline caching, and background
   debit transaction alerts.
   ========================================================================== */

const CACHE_NAME = "expense-tracker-cache-v5";
const DATA_CACHE_NAME = "expense-tracker-data-v1";
const ASSETS_TO_CACHE = [
    "index.html",
    "dashboard.html",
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
                    const response = await fetch(asset, { cache: "reload" });
                    if (response && response.ok) {
                        await cache.put(asset, response);
                    }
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
                    if (key !== CACHE_NAME && key !== DATA_CACHE_NAME) {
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

// Fetch event - Serve cached static assets with network fallback and Stale-While-Revalidate API data caching
self.addEventListener("fetch", (event) => {
    const { request } = event;
    const url = new URL(request.url);

    // Let the browser handle cross-origin API/CDN requests directly (CORS, cookies, live sync, test routing)
    if (url.origin !== self.location.origin) return;

    // Invalidate API data cache on mutations (POST, PUT, DELETE)
    if (request.method !== "GET") {
        if (url.pathname.startsWith("/api/")) {
            event.waitUntil(caches.delete(DATA_CACHE_NAME).catch(() => {}));
        }
        return;
    }

    if (!url.protocol.startsWith("http")) return;

    // Handle same-origin API GET requests: Stale-While-Revalidate data caching
    if (url.pathname.startsWith("/api/")) {
        // Exclude auth, admin, live appearance sync, and explicit no-store requests
        if (
            url.pathname.includes("/auth/") ||
            url.pathname.includes("/admin/") ||
            url.pathname.includes("/appearance") ||
            request.cache === "no-store"
        ) {
            return;
        }

        event.respondWith(
            caches.open(DATA_CACHE_NAME).then((cache) => {
                return cache.match(request).then((cachedResponse) => {
                    const fetchPromise = fetch(request).then((networkResponse) => {
                        if (networkResponse && networkResponse.status === 200) {
                            cache.put(request, networkResponse.clone()).catch(() => {});
                        }
                        return networkResponse;
                    }).catch((err) => {
                        if (cachedResponse) return cachedResponse;
                        throw err;
                    });
                    return cachedResponse || fetchPromise;
                });
            })
        );
        return;
    }

    // Navigation requests (HTML pages): Network-First with cache fallback
    if (request.mode === "navigate") {
        event.respondWith(
            fetch(request).then((networkResponse) => {
                if (networkResponse && networkResponse.status === 200) {
                    const responseClone = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => { return cache.put(request, responseClone); }).catch(() => {});
                }
                return networkResponse;
            }).catch(() => caches.match(request).then((cached) => cached || caches.match("/dashboard.html")))
        );
        return;
    }

    // Static assets (CSS, JS, images, fonts): Cache-First with network fallback & stale-while-revalidate
    event.respondWith(
        caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
                fetch(request).then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        caches.open(CACHE_NAME).then((cache) => { return cache.put(request, networkResponse); }).catch(() => {});
                    }
                }).catch(() => {});
                return cachedResponse;
            }
            return fetch(request).then((networkResponse) => {
                if (networkResponse && networkResponse.status === 200 && networkResponse.type === "basic") {
                    const responseClone = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => { return cache.put(request, responseClone); }).catch(() => {});
                }
                return networkResponse;
            });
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
