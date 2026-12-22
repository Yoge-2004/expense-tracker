// Dynamically resolve API URL: origin-relative when served over HTTP/HTTPS,
// supports explicit localStorage configuration, with safe file:// protocol fallback.
// Detect if running from local static dev server (IntelliJ port 63342, VS Code port 5500, etc.)
// where the Spring Boot backend runs on localhost:8080.
const isDevStaticPort = typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") &&
    window.location.port !== "" &&
    window.location.port !== "8080";

function sanitizeApiBaseOverride(candidate) {
    if (!candidate || typeof candidate !== "string" || typeof window === "undefined") return "";
    try {
        const parsed = new URL(candidate.trim(), window.location.origin);
        const hostname = window.location.hostname;
        const targetHost = parsed.hostname;
        const loopback = targetHost === "localhost" || targetHost === "127.0.0.1" || targetHost === "::1";
        const allowedBackend = targetHost === "yoge-2004-expense-tracker-backend.hf.space";
        const sameOrigin = targetHost === hostname
            && parsed.protocol === window.location.protocol
            && (!parsed.port || parsed.port === window.location.port);
        const safeProtocol = parsed.protocol === "https:" || (loopback && parsed.protocol === "http:");
        if (!safeProtocol || parsed.username || parsed.password || parsed.search || parsed.hash
                || (!loopback && !allowedBackend && !sameOrigin)) {
            return "";
        }
        return parsed.href.replace(/\/$/, "");
    } catch {
        return "";
    }
}

const storedApiUrlOverride = typeof localStorage !== "undefined"
    ? sanitizeApiBaseOverride(localStorage.getItem("expense_api_url"))
    : "";

const API_BASE_URL = (typeof window !== "undefined" && window.BrowserSession?.apiBaseUrl)
    || (typeof window !== "undefined" && window.API_BASE_URL)
    || storedApiUrlOverride
    || (isDevStaticPort ? "http://localhost:8080/api" : null)
    || (typeof window !== "undefined" && window.location.protocol !== "file:"
        ? `${window.location.origin}/api`
        : "http://localhost:8080/api");
if (typeof window !== "undefined") {
    window.API_BASE_URL = API_BASE_URL;
}

let activeRequests = 0;
let loadingTimer;
let isServerOnline = true;
let wasOffline = false;
let healthCheckTimer = null;

function scheduleHealthCheck(delayMs) {
    if (healthCheckTimer) clearTimeout(healthCheckTimer);
    healthCheckTimer = setTimeout(async () => {
        if (typeof document !== "undefined" && !document.hidden) {
            await checkHealth();
        } else {
            scheduleHealthCheck(Math.max(delayMs, 10000));
        }
    }, delayMs);
}

function ensureFeedbackUi() {
    const allPresent = document.getElementById("appToastRegion")
        && document.getElementById("appLoading")
        && document.getElementById("serverStatusBadge");
    if (allPresent) return;

    document.getElementById("appLoading")?.remove();
    document.getElementById("serverStatusBadge")?.remove();
    document.getElementById("appToastRegion")?.remove();
    document.body.insertAdjacentHTML("beforeend", `
        <div id="appLoading" class="app-loading" aria-live="polite" aria-busy="true">
            <div class="immersive-loader-card">
                <div class="immersive-halo-wrap">
                    <div class="immersive-radiant-glow"></div>
                    <div class="immersive-ring-outer"></div>
                    <div class="immersive-ring-inner"></div>
                    <div class="immersive-core">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                            <polygon points="6 3 18 3 22 9 12 22 2 9 6 3"></polygon>
                        </svg>
                    </div>
                </div>
                <div class="loading-body api-loading-body">
                    <span id="loadingText" class="immersive-loading-text">Connecting to the server…</span>
                    <span class="immersive-loading-sub">Secured Ledger Synchronization</span>
                    <div id="loadingProgressTrack" class="loading-progress-track">
                        <div id="loadingProgressBar" class="loading-progress-bar"></div>
                    </div>
                </div>
            </div>
        </div>
        <div id="serverStatusBadge" class="server-status-badge online" title="Server Status">
            <span class="status-dot"></span><span id="statusText">Connected</span>
        </div>
        <div id="appToastRegion" class="toast-region" aria-live="polite" aria-atomic="true"></div>`);
}

function updateServerStatus(online, message = "Connected") {
    ensureFeedbackUi();
    const badge = document.getElementById("serverStatusBadge");
    const text = document.getElementById("statusText");
    if (badge && text) {
        if (online) {
            badge.className = "server-status-badge online";
            text.textContent = "Connected";
        } else {
            badge.className = "server-status-badge offline";
            text.textContent = message;
        }
    }
    if (online) {
        document.body.classList.remove("server-offline");
    } else {
        document.body.classList.add("server-offline");
        const healthBadge = document.getElementById("insightsHealthScoreText");
        if (healthBadge) {
            healthBadge.textContent = "Offline";
        }
    }
}

function setProgress(percent, customText) {
    ensureFeedbackUi();
    const loader = document.getElementById("appLoading");
    const loadingText = document.getElementById("loadingText");
    const track = document.getElementById("loadingProgressTrack");
    const bar = document.getElementById("loadingProgressBar");

    clearTimeout(loadingTimer);
    if (!loader) return;

    if (customText && loadingText) {
        loadingText.textContent = customText;
    }

    if (percent != null && percent >= 0) {
        if (track) track.style.display = "block";
        const clamped = Math.min(100, Math.max(0, Math.round(percent)));
        if (bar) bar.style.width = `${clamped}%`;
        loader.classList.add("visible");
    } else {
        if (track) track.style.display = "none";
        if (bar) bar.style.width = "0%";
    }
}
if (typeof window !== "undefined") {
    window.setProgress = setProgress;
}

function setLoading(isLoading, customText = "Connecting to the server…") {
    ensureFeedbackUi();
    const loader = document.getElementById("appLoading");
    const loadingText = document.getElementById("loadingText");
    const track = document.getElementById("loadingProgressTrack");
    const bar = document.getElementById("loadingProgressBar");

    if (loadingText) loadingText.textContent = customText;
    clearTimeout(loadingTimer);
    if (!loader) return;
    if (isLoading) {
        loadingTimer = setTimeout(() => loader.classList.add("visible"), 200);
    } else {
        if (track) track.style.display = "none";
        if (bar) bar.style.width = "0%";
        loader.classList.remove("visible");
    }
}

let _lastToastMsg = "";
let _lastToastTime = 0;

function showToast(message, type = "info") {
    const now = Date.now();
    const strMsg = message == null ? "" : String(message);
    const isNetworkErr = strMsg.toLowerCase().includes("connect to the server") ||
                         strMsg.toLowerCase().includes("couldn't reach the server") ||
                         strMsg.toLowerCase().includes("failed to load") ||
                         strMsg.toLowerCase().includes("network error") ||
                         strMsg.toLowerCase().includes("failed to fetch");
    // Suppress rapid duplicate toasts or multiple network/offline toasts within 2.5s
    if ((strMsg === _lastToastMsg || (isNetworkErr && _lastToastMsg && (now - _lastToastTime < 2500))) && now - _lastToastTime < 2500) {
        return;
    }
    _lastToastMsg = strMsg;
    _lastToastTime = now;

    ensureFeedbackUi();
    const toast = document.createElement("div");
    toast.className = `toast toast-${type} toast-visible`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    const messageEl = document.createElement("span");
    messageEl.className = "toast-message";
    messageEl.textContent = message == null ? "" : String(message);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("aria-label", "Close notification");
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", () => toast.remove());
    toast.append(messageEl, closeBtn);
    document.getElementById("appToastRegion").appendChild(toast);
    setTimeout(() => {
        if (toast.parentElement) {
            toast.classList.add("leaving");
            const remove = () => toast.remove();
            toast.addEventListener("animationend", remove, { once: true });
            toast.addEventListener("transitionend", remove, { once: true });
            setTimeout(remove, 500);
        }
    }, 5000);
}

const apiCache = new Map();
const CACHE_TTL_MS = 60000;

function clearApiCache() {
    apiCache.clear();
}
if (typeof window !== "undefined") {
    window.clearApiCache = clearApiCache;
}

/**
 * Targeted cache invalidation: when a mutating request (POST/PUT/DELETE) is issued,
 * invalidate only cache entries that share the same top-level resource stem as the
 * mutating endpoint. This avoids the previous behavior where writing one expense
 * also wiped the categories, savings goals, and incomes caches.
 *
 * Examples:
 *   POST /expenses/user/1            -> deletes /expenses/* entries
 *   PUT  /incomes/5/user/1           -> deletes /incomes/* entries
 *   DELETE /savings/goals/3/user/1   -> deletes /savings/goals/* entries
 *   POST /categories/user/1          -> deletes /categories/* entries
 *   POST /auth/login                 -> deletes /auth/* entries (rarely cached, but safe)
 */
function invalidateCacheForEndpoint(endpoint) {
    if (!endpoint || typeof endpoint !== "string") return;
    if (/^\/auth\/(login|oauth\/google|session)(?:\/|$)/.test(endpoint)) {
        apiCache.clear();
        return;
    }
    // Extract the top-level resource stem: leading slash + first path segment.
    // e.g. "/expenses/user/1" -> "/expenses"
    const match = endpoint.match(/^\/[^/]+/);
    if (!match) {
        // Couldn't determine the stem — fall back to clearing everything to preserve
        // the old safety guarantee (better over-invalidate than serve stale data).
        apiCache.clear();
        return;
    }
    const stem = match[0];
    for (const key of Array.from(apiCache.keys())) {
        if (key === stem || key.startsWith(stem + "/") || key.startsWith(stem + "?")) {
            apiCache.delete(key);
        }
    }
}

async function checkHealth() {
    try {
        let signal;
        if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
            signal = AbortSignal.timeout(6000);
        }
        const res = await fetch(`${API_BASE_URL}/health`, { cache: 'no-store', signal });
        if (res.ok) {
            const data = await res.json();
            if (data.status === "UP" || data.database === "UP") {
                const hadBeenOffline = !isServerOnline || wasOffline;
                isServerOnline = true;
                wasOffline = false;
                updateServerStatus(true, "Connected");
                scheduleHealthCheck(45000);

                if (hadBeenOffline) {
                    console.log("[HealthCheck] Proactively detected server recovery. Dispatching reconnect event...");
                    document.dispatchEvent(new CustomEvent("serverreconnected", { detail: { online: true } }));
                }
                return true;
            }
        }
        wasOffline = true;
        isServerOnline = false;
        updateServerStatus(false, "Waking up server...");
        scheduleHealthCheck(4000);
        return false;
    } catch {
        wasOffline = true;
        isServerOnline = false;
        updateServerStatus(false, "Waking up server...");
        scheduleHealthCheck(4000);
        return false;
    }
}

const PUBLIC_AUTH_PATH_RE = /^\/auth\/(?:login|register|signup(?:\/|$)|forgot-password|reset-password|verify-email|oauth\/|config)(?:$|[/?#])/;

function isPublicAuthEndpoint(endpoint) {
    if (!endpoint || typeof endpoint !== "string") return false;
    return PUBLIC_AUTH_PATH_RE.test(endpoint.split("?")[0]);
}

function isAuthPagePath() {
    if (typeof window === "undefined") return false;
    const path = (window.location.pathname || "").toLowerCase();
    return path.endsWith("index.html")
        || path.endsWith("register.html")
        || path.endsWith("forgot-password.html")
        || path.endsWith("legacy-mobile.html")
        || path === "/"
        || path === "";
}

let sessionExpiryPromise = null;
function handleSessionExpired(reasonMessage = "Your session has expired. Please sign in again.") {
    if (sessionExpiryPromise) return sessionExpiryPromise;
    sessionExpiryPromise = (async () => {
        try {
            clearApiCache();
            ["token", "userId", "userName", "userEmail", "userRole", "userUsername", "userProfilePicture"].forEach((key) => {
                try { localStorage.removeItem(key); } catch {}
                try { sessionStorage.removeItem(key); } catch {}
            });
            try {
                sessionStorage.setItem("flash_toast", JSON.stringify({ message: reasonMessage, type: "error" }));
            } catch {}
            if (window.BrowserSession && typeof window.BrowserSession.logout === "function") {
                await Promise.race([
                    Promise.resolve(window.BrowserSession.logout()).catch(() => {}),
                    new Promise(r => setTimeout(r, 300))
                ]);
            }
            try { localStorage.setItem("expense_session_logout", String(Date.now())); } catch {}
        } finally {
            if (!isAuthPagePath() && typeof window !== "undefined") {
                window.location.replace("index.html");
            }
            setTimeout(() => { sessionExpiryPromise = null; }, 1000);
        }
    })();
    return sessionExpiryPromise;
}

if (typeof window !== "undefined") {
    window.handleSessionExpired = handleSessionExpired;
}

function checkPendingFlashToast() {
    try {
        const flash = sessionStorage.getItem("flash_toast");
        if (flash) {
            sessionStorage.removeItem("flash_toast");
            const parsed = JSON.parse(flash);
            if (parsed && parsed.message) {
                setTimeout(() => showToast(parsed.message, parsed.type || "success"), 200);
            }
        }
    } catch { /* flash toast parse skipped */ }
}

// Check once on page load, then once per day. Regular API requests still wake
// the backend immediately when the user actually interacts with the app.
const HEALTH_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", () => {
            void checkHealth();
            checkPendingFlashToast();
        });
    } else {
        void checkHealth();
        checkPendingFlashToast();
    }
    const healthPollTimer = setInterval(() => { if (!document.hidden) void checkHealth(); }, HEALTH_CHECK_INTERVAL_MS);
    window.addEventListener("pagehide", () => clearInterval(healthPollTimer), { once: true });

    window.addEventListener("online", () => {
        console.log("[Network] Browser online. Checking server health...");
        void checkHealth();
    });

    window.addEventListener("focus", () => {
        if (!isServerOnline || wasOffline) {
            void checkHealth();
        }
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && (!isServerOnline || wasOffline)) {
            void checkHealth();
        }
    });
}

async function apiRequest(endpoint, options = {}) {
    const method = (options.method || "GET").toUpperCase();
    const showRequestLoading = options.showLoading === true || method !== "GET";
    const isIdempotent = method === "GET" || method === "HEAD" || method === "OPTIONS";
    const initialRetries = options.retry === false
        ? 0
        : (Number.isInteger(options.retries) ? Math.max(0, options.retries) : (isIdempotent ? 2 : 0));

    if (showRequestLoading) {
        activeRequests += 1;
        setLoading(true, "Connecting to server...");
    }

    try {
        return await executeApiRequest(endpoint, options, initialRetries);
    } finally {
        if (showRequestLoading) {
            activeRequests = Math.max(0, activeRequests - 1);
            if (activeRequests === 0) setLoading(false);
        }
    }
}

async function executeApiRequest(endpoint, options = {}, retriesLeft = 0) {
    const method = (options.method || "GET").toUpperCase();
    const skipCache = options.skipCache === true || options.cache === "no-store";

    if (method !== "GET") {
        invalidateCacheForEndpoint(endpoint);
    }

    if (method === "GET" && !skipCache) {
        const cached = apiCache.get(endpoint);
        if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) return cached.data;
    }

    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers = {
        ...(isFormData ? {} : { "Content-Type": "application/json" }),
        ...options.headers
    };

    const showRequestLoading = options.showLoading === true || method !== "GET";
    let response;
    let fetchSignal = options.signal;
    let timeoutTimer = null;
    if (!fetchSignal) {
        if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
            fetchSignal = AbortSignal.timeout(options.timeout || 25000);
        } else {
            const controller = new AbortController();
            timeoutTimer = setTimeout(() => controller.abort(), options.timeout || 25000);
            fetchSignal = controller.signal;
        }
    } else if (typeof AbortSignal !== "undefined" && typeof AbortSignal.any === "function" && typeof AbortSignal.timeout === "function") {
        fetchSignal = AbortSignal.any([fetchSignal, AbortSignal.timeout(options.timeout || 25000)]);
    }

    try {
        const request = window.BrowserSession?.request || fetch;
        response = await request(`${API_BASE_URL}${endpoint}`, { ...options, headers, signal: fetchSignal });
    } catch (err) {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        if (options.signal?.aborted) {
            if (err && typeof err === "object") {
                err.isAborted = true;
            }
            throw err;
        }
        if (retriesLeft > 0) {
            updateServerStatus(false, "Connecting to server...");
            if (showRequestLoading) {
                setLoading(true, retriesLeft < 2 ? "Waking up server (cold start)..." : "Connecting to server...");
            }
            await new Promise(r => setTimeout(r, 2000));
            return executeApiRequest(endpoint, options, retriesLeft - 1);
        }
        if (method === "GET") {
            const staleCache = apiCache.get(endpoint);
            if (staleCache && staleCache.data) {
                console.warn("[API] Network offline, returning cached data fallback for:", endpoint);
                return staleCache.data;
            }
        }
        updateServerStatus(false, "Offline / Server Disconnected");
        const netErr = new Error("Unable to connect to the server. Please check your connection and try again.");
        netErr.isNetworkError = true;
        netErr.status = 0;
        throw netErr;
    } finally {
        if (timeoutTimer) clearTimeout(timeoutTimer);
    }

    if (response.status === 503) {
        let parsedMsg = null;
        try {
            const raw503 = await response.clone().text();
            if (raw503) {
                const parsed = JSON.parse(raw503);
                parsedMsg = parsed?.message || parsed?.error || null;
            }
        } catch {
            parsedMsg = null;
        }
        const isReachableServiceError = Boolean(
            parsedMsg && !/database|waking up|starting|maintenance/i.test(parsedMsg)
        );
        if (retriesLeft > 0 && !isReachableServiceError) {
            updateServerStatus(false, "Connecting to server...");
            if (showRequestLoading) {
                setLoading(true, "Server is initializing, waiting a moment...");
            }
            await new Promise(r => setTimeout(r, 2000));
            return executeApiRequest(endpoint, options, retriesLeft - 1);
        }
        if (isReachableServiceError) {
            updateServerStatus(true, "Connected");
            const serviceErr = new Error(parsedMsg);
            serviceErr.status = 503;
            serviceErr.isNetworkError = false;
            throw serviceErr;
        }
        updateServerStatus(false, "Offline / Server Disconnected");
        const servErr = new Error(parsedMsg || "The server is temporarily unavailable. Please try again in a few moments.");
        servErr.isNetworkError = true;
        servErr.status = 503;
        throw servErr;
    }

    updateServerStatus(true, "Connected");

    const isDeleteAccount = method === "DELETE" && endpoint.includes("/users/");
    const isVerifyPin = endpoint.includes("/verify-security-pin");
    const shouldSkipAuthRedirect = options.skipAuthRedirect === true || isDeleteAccount || isVerifyPin;

    if (response.status === 401 && !isPublicAuthEndpoint(endpoint) && !shouldSkipAuthRedirect) {
        void handleSessionExpired("Your session has expired. Please sign in again.");
        const expiredErr = new Error("Your session has expired. Please sign in again.");
        expiredErr.status = 401;
        expiredErr.isSessionExpired = true;
        throw expiredErr;
    }

    if (response.status === 204) return null;

    const text = await response.text();
    if (!response.ok) {
        let parsed = null;
        let msg = null;
        let fieldSummary = "";
        try {
            parsed = text ? JSON.parse(text) : null;
            if (parsed && typeof parsed === "object") {
                const rawMsg = parsed.detail || parsed.message || parsed.error || parsed.title || "";
                msg = typeof rawMsg === "string" ? rawMsg.trim() : null;
                if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
                    fieldSummary = parsed.errors
                        .map(e => (typeof e === "string" ? e : (e?.message || e?.defaultMessage || "")))
                        .filter(Boolean)
                        .join("; ");
                } else if (parsed.errors && typeof parsed.errors === "object") {
                    fieldSummary = Object.entries(parsed.errors)
                        .map(([field, val]) => (typeof val === "string" && val.trim() ? `${field}: ${val.trim()}` : ""))
                        .filter(Boolean)
                        .join("; ");
                }
                if (fieldSummary) {
                    const genericMsg = !msg || /^(validation failed|bad request|invalid request|constraint violation)$/i.test(msg);
                    msg = genericMsg ? fieldSummary : `${msg} (${fieldSummary})`;
                }
            }
        } catch {
            parsed = null;
            msg = null;
        }

        if (response.status >= 500 && msg && msg.toLowerCase().includes("database")) {
            msg = "Unable to connect to the server. Please try again in a moment.";
        }

        if (!msg || msg.trim().toLowerCase() === "unauthorized" || msg.trim().toLowerCase() === "bad credentials") {
            const isAuthEndpoint = isPublicAuthEndpoint(endpoint) || endpoint.includes("/auth/");
            const statusMessages = {
                400: "That request wasn't valid. Please check your input and try again.",
                401: isDeleteAccount
                    ? "Incorrect password. Account deletion requires valid password confirmation."
                    : (isAuthEndpoint
                        ? "Invalid email or password. Please check your credentials and try again."
                        : "Your session has expired. Please sign in again."),
                403: "You don't have permission to do that.",
                404: "The requested resource couldn't be found.",
                409: "This conflicts with existing data.",
                422: "That request wasn't valid. Please check your input and try again.",
                429: "Too many attempts. Please wait a moment and try again.",
                500: "Something went wrong on the server. Please try again.",
                502: "The server is temporarily unavailable. Please try again shortly.",
                503: "The server is temporarily unavailable. Please try again shortly.",
            };
            msg = statusMessages[response.status] || `Request failed (${response.status}).`;
        }
        const err = new Error(msg);
        err.status = response.status;
        err.isNetworkError = (response.status >= 502 && response.status <= 504);
        err.validationErrors = parsed?.errors || null;
        err.rawPayload = parsed;
        throw err;
    }

    let data = null;
    if (text) {
        try {
            data = JSON.parse(text);
        } catch {
            // Server returned a 2xx response with non-JSON body (proxy error page, empty string, etc.)
            throw new Error("The server returned an unexpected response. Please try again.");
        }
    }
    if (method === "GET") apiCache.set(endpoint, { data, timestamp: Date.now() });
    return data;
}

// Global Theme Handler
const THEME_COLOR_MAP = { dark: "#10120E", light: "#F8F9FA" };

function updateThemeColorMeta(theme) {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("name", "theme-color");
        document.head.appendChild(meta);
    }
    meta.setAttribute("content", THEME_COLOR_MAP[theme] || THEME_COLOR_MAP.dark);
}

function initGlobalTheme() {
    const savedTheme = localStorage.getItem("theme") || "dark";
    if (document.documentElement.getAttribute("data-theme") !== savedTheme) {
        document.documentElement.setAttribute("data-theme", savedTheme);
    }
    if (document.body.getAttribute("data-theme") !== savedTheme) {
        document.body.setAttribute("data-theme", savedTheme);
    }
    updateThemeColorMeta(savedTheme);
    updateAllThemeIcons(savedTheme);
}

function updateAllThemeIcons(theme) {
    document.querySelectorAll(".theme-toggle-btn, #themeToggle").forEach(btn => {
        const sun = btn.querySelector(".sun-icon");
        const moon = btn.querySelector(".moon-icon");
        if (sun && moon) {
            sun.classList.remove("d-none", "theme-icon-hidden");
            moon.classList.remove("d-none", "theme-icon-hidden");
            if (theme === "dark") {
                sun.style.display = "block";
                moon.style.display = "none";
                btn.setAttribute("title", "Switch to Light Theme");
                btn.setAttribute("aria-label", "Switch to Light Theme");
            } else {
                sun.style.display = "none";
                moon.style.display = "block";
                btn.setAttribute("title", "Switch to Dark Theme");
                btn.setAttribute("aria-label", "Switch to Dark Theme");
            }
        }
    });
}

function toggleGlobalTheme() {
    if (typeof beginThemeSwitch === "function") {
        beginThemeSwitch();
    } else {
        document.documentElement.classList.add("theme-switching");
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                document.documentElement.classList.remove("theme-switching");
            });
        });
    }
    const currentTheme = (document.documentElement.getAttribute("data-theme") || "dark") === "light" ? "light" : "dark";
    const nextTheme = currentTheme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", nextTheme);
    document.body.setAttribute("data-theme", nextTheme);
    localStorage.setItem("theme", nextTheme);
    updateThemeColorMeta(nextTheme);
    updateAllThemeIcons(nextTheme);

    if (!window.__etWebStudioHandlesTheme && typeof window.restoreStoredAppearance === "function") {
        window.restoreStoredAppearance();
    }

    requestAnimationFrame(() => {
        document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: nextTheme, fromToggle: true } }));
    });
}

const WORLD_CURRENCIES = [
    { code: 'USD', symbol: '$', name: 'US Dollar', flag: '🇺🇸', locale: 'en-US' },
    { code: 'EUR', symbol: '€', name: 'Euro', flag: '🇪🇺', locale: 'de-DE' },
    { code: 'GBP', symbol: '£', name: 'British Pound', flag: '🇬🇧', locale: 'en-GB' },
    { code: 'INR', symbol: '₹', name: 'Indian Rupee', flag: '🇮🇳', locale: 'en-IN' },
    { code: 'JPY', symbol: '¥', name: 'Japanese Yen', flag: '🇯🇵', locale: 'ja-JP' },
    { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', flag: '🇨🇦', locale: 'en-CA' },
    { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', flag: '🇦🇺', locale: 'en-AU' },
    { code: 'CHF', symbol: 'Fr', name: 'Swiss Franc', flag: '🇨🇭', locale: 'de-CH' },
    { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', flag: '🇨🇳', locale: 'zh-CN' },
    { code: 'BRL', symbol: 'R$', name: 'Brazilian Real', flag: '🇧🇷', locale: 'pt-BR' },
    { code: 'AED', symbol: 'AED', name: 'UAE Dirham', flag: '🇦🇪', locale: 'ar-AE' },
    { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', flag: '🇸🇬', locale: 'en-SG' },
    { code: 'KRW', symbol: '₩', name: 'South Korean Won', flag: '🇰🇷', locale: 'ko-KR' },
    { code: 'RUB', symbol: '₽', name: 'Russian Ruble', flag: '🇷🇺', locale: 'ru-RU' },
    { code: 'MXN', symbol: '$', name: 'Mexican Peso', flag: '🇲🇽', locale: 'es-MX' },
    { code: 'ZAR', symbol: 'R', name: 'South African Rand', flag: '🇿🇦', locale: 'en-ZA' },
    { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', flag: '🇳🇿', locale: 'en-NZ' },
    { code: 'SEK', symbol: 'kr', name: 'Swedish Krona', flag: '🇸🇪', locale: 'sv-SE' },
    { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone', flag: '🇳🇴', locale: 'no-NO' },
    { code: 'DKK', symbol: 'kr', name: 'Danish Krone', flag: '🇩🇰', locale: 'da-DK' },
    { code: 'PLN', symbol: 'zł', name: 'Polish Zloty', flag: '🇵🇱', locale: 'pl-PL' },
    { code: 'THB', symbol: '฿', name: 'Thai Baht', flag: '🇹🇭', locale: 'th-TH' },
    { code: 'IDR', symbol: 'Rp', name: 'Indonesian Rupiah', flag: '🇮🇩', locale: 'id-ID' },
    { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', flag: '🇲🇾', locale: 'ms-MY' },
    { code: 'PHP', symbol: '₱', name: 'Philippine Peso', flag: '🇵🇭', locale: 'en-PH' },
    { code: 'VND', symbol: '₫', name: 'Vietnamese Dong', flag: '🇻🇳', locale: 'vi-VN' },
    { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', flag: '🇭🇰', locale: 'zh-HK' },
    { code: 'TWD', symbol: 'NT$', name: 'New Taiwan Dollar', flag: '🇹🇼', locale: 'zh-TW' },
    { code: 'SAR', symbol: 'SR', name: 'Saudi Riyal', flag: '🇸🇦', locale: 'ar-SA' },
    { code: 'QAR', symbol: 'QR', name: 'Qatari Riyal', flag: '🇶🇦', locale: 'ar-QA' },
    { code: 'KWD', symbol: 'KD', name: 'Kuwaiti Dinar', flag: '🇰🇼', locale: 'ar-KW' },
    { code: 'BHD', symbol: 'BD', name: 'Bahraini Dinar', flag: '🇧🇭', locale: 'ar-BH' },
    { code: 'OMR', symbol: 'OMR', name: 'Omani Rial', flag: '🇴🇲', locale: 'ar-OM' },
    { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound', flag: '🇪🇬', locale: 'ar-EG' },
    { code: 'TRY', symbol: '₺', name: 'Turkish Lira', flag: '🇹🇷', locale: 'tr-TR' },
    { code: 'ILS', symbol: '₪', name: 'Israeli New Shekel', flag: '🇮🇱', locale: 'he-IL' },
    { code: 'CLP', symbol: '$', name: 'Chilean Peso', flag: '🇨🇱', locale: 'es-CL' },
    { code: 'COP', symbol: '$', name: 'Colombian Peso', flag: '🇨🇴', locale: 'es-CO' },
    { code: 'ARS', symbol: '$', name: 'Argentine Peso', flag: '🇦🇷', locale: 'es-AR' },
    { code: 'PEN', symbol: 'S/', name: 'Peruvian Sol', flag: '🇵🇪', locale: 'es-PE' },
    { code: 'PKR', symbol: 'Rs', name: 'Pakistani Rupee', flag: '🇵🇰', locale: 'en-PK' },
    { code: 'BDT', symbol: '৳', name: 'Bangladeshi Taka', flag: '🇧🇩', locale: 'bn-BD' },
    { code: 'LKR', symbol: 'Rs', name: 'Sri Lankan Rupee', flag: '🇱🇰', locale: 'si-LK' },
    { code: 'NPR', symbol: 'Rs', name: 'Nepalese Rupee', flag: '🇳🇵', locale: 'ne-NP' },
    { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', flag: '🇳🇬', locale: 'en-NG' },
    { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling', flag: '🇰🇪', locale: 'sw-KE' },
    { code: 'GHS', symbol: 'GH₵', name: 'Ghanaian Cedi', flag: '🇬🇭', locale: 'en-GH' },
    { code: 'CZK', symbol: 'Kč', name: 'Czech Koruna', flag: '🇨🇿', locale: 'cs-CZ' },
    { code: 'HUF', symbol: 'Ft', name: 'Hungarian Forint', flag: '🇭🇺', locale: 'hu-HU' },
    { code: 'RON', symbol: 'lei', name: 'Romanian Leu', flag: '🇷🇴', locale: 'ro-RO' },
    { code: 'UAH', symbol: '₴', name: 'Ukrainian Hryvnia', flag: '🇺🇦', locale: 'uk-UA' },
    { code: 'BGN', symbol: 'лв', name: 'Bulgarian Lev', flag: '🇧🇬', locale: 'bg-BG' },
    { code: 'ISK', symbol: 'kr', name: 'Icelandic Krona', flag: '🇮🇸', locale: 'is-IS' },
    { code: 'RSD', symbol: 'дин', name: 'Serbian Dinar', flag: '🇷🇸', locale: 'sr-RS' },
    { code: 'HRK', symbol: 'kn', name: 'Croatian Kuna', flag: '🇭🇷', locale: 'hr-HR' },
    { code: 'BAM', symbol: 'KM', name: 'Bosnia-Herzegovina Mark', flag: '🇧🇦', locale: 'bs-BA' },
    { code: 'ALL', symbol: 'L', name: 'Albanian Lek', flag: '🇦🇱', locale: 'sq-AL' },
    { code: 'MKD', symbol: 'ден', name: 'Macedonian Denar', flag: '🇲🇰', locale: 'mk-MK' },
    { code: 'MDL', symbol: 'L', name: 'Moldovan Leu', flag: '🇲🇩', locale: 'ro-MD' },
    { code: 'BYN', symbol: 'Br', name: 'Belarusian Ruble', flag: '🇧🇾', locale: 'be-BY' },
    { code: 'GEL', symbol: '₾', name: 'Georgian Lari', flag: '🇬🇪', locale: 'ka-GE' },
    { code: 'AMD', symbol: '֏', name: 'Armenian Dram', flag: '🇦🇲', locale: 'hy-AM' },
    { code: 'AZN', symbol: '₼', name: 'Azerbaijani Manat', flag: '🇦🇿', locale: 'az-AZ' },
    { code: 'KZT', symbol: '₸', name: 'Kazakhstani Tenge', flag: '🇰🇿', locale: 'kk-KZ' },
    { code: 'UZS', symbol: "so'm", name: 'Uzbekistani Som', flag: '🇺🇿', locale: 'uz-UZ' },
    { code: 'MNT', symbol: '₮', name: 'Mongolian Tugrik', flag: '🇲🇳', locale: 'mn-MN' },
    { code: 'JOD', symbol: 'JD', name: 'Jordanian Dinar', flag: '🇯🇴', locale: 'ar-JO' },
    { code: 'LBP', symbol: 'L£', name: 'Lebanese Pound', flag: '🇱🇧', locale: 'ar-LB' },
    { code: 'IQD', symbol: 'ID', name: 'Iraqi Dinar', flag: '🇮🇶', locale: 'ar-IQ' },
    { code: 'MAD', symbol: 'DH', name: 'Moroccan Dirham', flag: '🇲🇦', locale: 'ar-MA' },
    { code: 'DZD', symbol: 'DA', name: 'Algerian Dinar', flag: '🇩🇿', locale: 'ar-DZ' },
    { code: 'TND', symbol: 'DT', name: 'Tunisian Dinar', flag: '🇹🇳', locale: 'ar-TN' },
    { code: 'AFN', symbol: '؋', name: 'Afghan Afghani', flag: '🇦🇫', locale: 'fa-AF' },
    { code: 'MMK', symbol: 'K', name: 'Myanmar Kyat', flag: '🇲🇲', locale: 'my-MM' },
    { code: 'KHR', symbol: '៛', name: 'Cambodian Riel', flag: '🇰🇭', locale: 'km-KH' },
    { code: 'LAK', symbol: '₭', name: 'Lao Kip', flag: '🇱🇦', locale: 'lo-LA' },
    { code: 'FJD', symbol: 'FJ$', name: 'Fijian Dollar', flag: '🇫🇯', locale: 'en-FJ' },
    { code: 'XOF', symbol: 'CFA', name: 'West African CFA Franc', flag: '🇸🇳', locale: 'fr-SN' },
    { code: 'XAF', symbol: 'FCFA', name: 'Central African CFA Franc', flag: '🇨🇲', locale: 'fr-CM' },
    { code: 'ETB', symbol: 'Br', name: 'Ethiopian Birr', flag: '🇪🇹', locale: 'am-ET' },
    { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling', flag: '🇹🇿', locale: 'sw-TZ' },
    { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling', flag: '🇺🇬', locale: 'en-UG' },
    { code: 'RWF', symbol: 'FRw', name: 'Rwandan Franc', flag: '🇷🇼', locale: 'rw-RW' },
    { code: 'ZMW', symbol: 'ZK', name: 'Zambian Kwacha', flag: '🇿🇲', locale: 'en-ZM' },
    { code: 'MZN', symbol: 'MT', name: 'Mozambican Metical', flag: '🇲🇿', locale: 'pt-MZ' },
    { code: 'BWP', symbol: 'P', name: 'Botswana Pula', flag: '🇧🇼', locale: 'en-BW' },
    { code: 'NAD', symbol: 'N$', name: 'Namibian Dollar', flag: '🇳🇦', locale: 'en-NA' },
    { code: 'MUR', symbol: '₨', name: 'Mauritian Rupee', flag: '🇲🇺', locale: 'en-MU' },
    { code: 'DOP', symbol: 'RD$', name: 'Dominican Peso', flag: '🇩🇴', locale: 'es-DO' },
    { code: 'GTQ', symbol: 'Q', name: 'Guatemalan Quetzal', flag: '🇬🇹', locale: 'es-GT' },
    { code: 'HNL', symbol: 'L', name: 'Honduran Lempira', flag: '🇭🇳', locale: 'es-HN' },
    { code: 'NIO', symbol: 'C$', name: 'Nicaraguan Cordoba', flag: '🇳🇮', locale: 'es-NI' },
    { code: 'CRC', symbol: '₡', name: 'Costa Rican Colon', flag: '🇨🇷', locale: 'es-CR' },
    { code: 'PAB', symbol: 'B/.', name: 'Panamanian Balboa', flag: '🇵🇦', locale: 'es-PA' },
    { code: 'BOB', symbol: 'Bs', name: 'Bolivian Boliviano', flag: '🇧🇴', locale: 'es-BO' },
    { code: 'PYG', symbol: '₲', name: 'Paraguayan Guarani', flag: '🇵🇾', locale: 'es-PY' },
    { code: 'UYU', symbol: '$U', name: 'Uruguayan Peso', flag: '🇺🇾', locale: 'es-UY' },
    { code: 'JMD', symbol: 'J$', name: 'Jamaican Dollar', flag: '🇯🇲', locale: 'en-JM' },
    { code: 'TTD', symbol: 'TT$', name: 'Trinidad & Tobago Dollar', flag: '🇹🇹', locale: 'en-TT' },
    { code: 'BSD', symbol: 'B$', name: 'Bahamian Dollar', flag: '🇧🇸', locale: 'en-BS' }
];

function detectLikelyCurrencyCode() {
    try {
        const timeZone = (Intl.DateTimeFormat && Intl.DateTimeFormat().resolvedOptions().timeZone) || '';
        if (timeZone) {
            if (timeZone.startsWith('Asia/Kolkata') || timeZone.startsWith('Asia/Calcutta')) return 'INR';
            if (timeZone.startsWith('Europe/London')) return 'GBP';
            if (timeZone.startsWith('Asia/Tokyo')) return 'JPY';
            if (timeZone.startsWith('Asia/Singapore')) return 'SGD';
            if (timeZone.startsWith('Asia/Dubai')) return 'AED';
            if (timeZone.startsWith('Australia/')) return 'AUD';
            if (timeZone.startsWith('America/Toronto') || timeZone.startsWith('America/Vancouver') || timeZone.startsWith('America/Montreal') || timeZone.startsWith('America/Edmonton')) return 'CAD';
            if (timeZone.startsWith('America/')) return 'USD';
            if (timeZone.startsWith('Europe/Paris') || timeZone.startsWith('Europe/Berlin') || timeZone.startsWith('Europe/Rome') || timeZone.startsWith('Europe/Madrid') || timeZone.startsWith('Europe/Amsterdam') || timeZone.startsWith('Europe/Brussels') || timeZone.startsWith('Europe/Vienna') || timeZone.startsWith('Europe/Dublin') || timeZone.startsWith('Europe/Helsinki')) return 'EUR';
        }
        const browserLocale = (navigator.languages && navigator.languages[0]) || navigator.language || (Intl.NumberFormat && Intl.NumberFormat().resolvedOptions().locale) || '';
        const region = browserLocale.split(/[-_]/)[1]?.toUpperCase();
        if (region) {
            const match = WORLD_CURRENCIES.find(c => c.locale && c.locale.split('-')[1]?.toUpperCase() === region);
            if (match) return match.code;
        }
        return null;
    } catch { return null; }
}

async function detectClientLocationCurrency() {
    const fastCode = detectLikelyCurrencyCode();
    if (fastCode) return fastCode;
    try {
        const res = await fetch('https://ipapi.co/currency/', { signal: AbortSignal.timeout(2000) });
        if (res.ok) {
            const code = (await res.text()).trim().toUpperCase();
            if (code && typeof WORLD_CURRENCIES !== 'undefined' && WORLD_CURRENCIES.some(c => c.code === code)) return code;
        }
    } catch (e) { console.debug("[CurrencyDetect] IP location fallback:", e.message); }
    return null;
}

function getCurrenciesSortedByLikelihood() {
    const detected = detectLikelyCurrencyCode();
    if (!detected) return WORLD_CURRENCIES;
    const detectedItem = WORLD_CURRENCIES.find(c => c.code === detected);
    if (!detectedItem) return WORLD_CURRENCIES;
    return [detectedItem, ...WORLD_CURRENCIES.filter(c => c.code !== detected)];
}

function getSelectedCurrency() { return localStorage.getItem("userCurrency") || "INR"; }
function getCurrencyInfo(code) {
    const c = code || getSelectedCurrency();
    return WORLD_CURRENCIES.find(item => item.code === c) || WORLD_CURRENCIES.find(item => item.code === "INR") || WORLD_CURRENCIES[0];
}
function getCurrencySymbol() { return getCurrencyInfo().symbol; }
function formatGlobalCurrency(amt) {
    const info = getCurrencyInfo();
    try {
        const str = new Intl.NumberFormat(info.locale, { style: 'currency', currency: info.code, maximumFractionDigits: 2 }).format(amt || 0);
        return str.replace(/([^\w\s])\s+([\d,.-]+)/, '$1$2');
    } catch {
        const isAlpha = /^[A-Z]{3}$/.test(info.symbol);
        const value = new Intl.NumberFormat(info.locale, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(Number(amt || 0));
        return isAlpha ? `${info.symbol} ${value}` : `${info.symbol}${value}`;
    }
}
function formatGlobalCompactCurrency(amt) {
    const info = getCurrencyInfo();
    try {
        const str = new Intl.NumberFormat(info.locale, { style: 'currency', currency: info.code, notation: 'compact', maximumFractionDigits: 1 }).format(amt || 0);
        return str.replace(/([^\w\s])\s+([\d,.-]+)/, '$1$2');
    } catch {
        const isAlpha = /^[A-Z]{3}$/.test(info.symbol);
        const value = new Intl.NumberFormat(info.locale, { maximumFractionDigits: 0 })
            .format(Number(amt || 0));
        return isAlpha ? `${info.symbol} ${value}` : `${info.symbol}${value}`;
    }
}

initGlobalTheme();

document.addEventListener("DOMContentLoaded", () => {
    initGlobalTheme();

    document.addEventListener("click", (e) => {
        if (!(e.target instanceof Element)) return;
        const toggleBtn = e.target.closest(".theme-toggle-btn, #themeToggle");
        if (toggleBtn) toggleGlobalTheme();
    });

    document.addEventListener("click", (e) => {
        if (!(e.target instanceof Element)) return;
        const targetBtn = e.target.closest(".btn-primary, .btn-secondary, .btn-oauth, .preset-btn, .btn-icon, button[type='submit']:not(.pill-chip)");
        if (!targetBtn) return;

        const rect = targetBtn.getBoundingClientRect();
        const ripple = document.createElement("span");
        ripple.className = "ripple-effect";
        const size = Math.max(rect.width, rect.height);
        ripple.style.width = ripple.style.height = `${size}px`;
        ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
        ripple.style.top = `${e.clientY - rect.top - size / 2}px`;

        const oldPos = window.getComputedStyle(targetBtn).position;
        if (oldPos === 'static') targetBtn.style.position = 'relative';
        targetBtn.style.overflow = 'hidden';
        targetBtn.style.overflow = 'clip';

        targetBtn.appendChild(ripple);
        ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
        setTimeout(() => ripple.remove(), 600);
    });

    // Universal smooth horizontal wheel scrolling for tabs, taskbars, and slicer ribbons
    document.addEventListener("wheel", (e) => {
        if (!e.target || !(e.target instanceof Element)) return;
        const ribbon = e.target.closest(".ledger-stream-tabs, .admin-nav-stream, .bi-slicers-row, .stream-tabs, #adminStreamTabs");
        if (ribbon && e.deltaY !== 0 && ribbon.scrollWidth > ribbon.clientWidth) {
            const canScrollRight = e.deltaY > 0 && (ribbon.scrollLeft + ribbon.clientWidth < ribbon.scrollWidth - 2);
            const canScrollLeft = e.deltaY < 0 && (ribbon.scrollLeft > 2);
            if (canScrollRight || canScrollLeft) {
                e.preventDefault();
                ribbon.scrollLeft += (e.deltaY * 1.25);
            }
        }
    }, { passive: false });
});

// --- GLOBAL ERROR & UNHANDLED REJECTION HANDLERS ---
window.addEventListener("unhandledrejection", (event) => {
    if (event.reason?.name === "AbortError") {
        event.preventDefault();
        return;
    }
    console.warn("Handled Promise Rejection:", event.reason);
    if (typeof showToast === "function" && event.reason?.message) {
        if (!window._lastGlobalToastTime || Date.now() - window._lastGlobalToastTime > 4000) {
            window._lastGlobalToastTime = Date.now();
            if (event.reason?.isNetworkError || event.reason?.message?.includes("connect to the server")) {
                showToast("Server connection error. Please verify your connection.", "error");
            }
        }
    }
    event.preventDefault();
});

window.addEventListener("error", (event) => {
    console.warn("Handled Window Error:", event.error || event.message);
});

// Synchronize authentication and appearance changes across multiple browser tabs
if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
        if (e.key === "expense_session_logout" && e.newValue) {
            clearApiCache();
            ["token", "userId", "userName", "userEmail", "userRole", "userUsername", "userProfilePicture"].forEach((key) => {
                try { localStorage.removeItem(key); } catch {}
                try { sessionStorage.removeItem(key); } catch {}
            });
            if (!isAuthPagePath()) {
                window.location.replace("index.html");
            }
        } else if (e.key === "theme" && e.newValue) {
            document.documentElement.setAttribute("data-theme", e.newValue);
            document.body?.setAttribute("data-theme", e.newValue);
        }
    });
}

if (typeof window !== "undefined") {
    window.apiRequest = apiRequest;
    window.fetchWithAuth = (input, options = {}) => window.BrowserSession
        ? window.BrowserSession.request(input, options)
        : fetch(input, options);
    window.detectClientLocationCurrency = detectClientLocationCurrency;
    window.getCurrenciesSortedByLikelihood = getCurrenciesSortedByLikelihood;
    window.getCurrencySymbol = getCurrencySymbol;
    window.formatGlobalCurrency = formatGlobalCurrency;
    window.formatGlobalCompactCurrency = formatGlobalCompactCurrency;
}
