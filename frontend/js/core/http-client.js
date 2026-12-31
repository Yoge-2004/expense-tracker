/**
 * @module core/http-client
 * @description Single-Responsibility HTTP Transport with CSRF + 401 Session Recovery
 * @exports HttpClient
 */
import { buildApiUrl, isTrustedApiUrl } from "./api-config.js";
import { TransferProgress } from "../ui/transfer-progress.js";

const DEFAULT_REQUEST_TIMEOUT_MS = 30000;
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 120000;

function readCookie(name) {
  if (!name || typeof document === "undefined" || !document.cookie) return "";
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      try { return decodeURIComponent(trimmed.slice(prefix.length)); } catch { return ""; }
    }
  }
  return "";
}

/**
 * Fetch-based HTTP client with automatic JWT/cookie authentication, CSRF header propagation,
 * single-flight 401 session refresh recovery, and uniform error normalization.
 */
export class HttpClient {
  constructor(session) { this._session = session; }

  _headers(isJson = true, method = "GET") {
    const h = {};
    if (isJson) h["Content-Type"] = "application/json";
    const t = this._session?.token;
    if (t) h["Authorization"] = `Bearer ${t}`;
    if (!["GET", "HEAD", "OPTIONS"].includes(String(method).toUpperCase())) {
      const csrf = readCookie("ET_CSRF");
      if (csrf) h["X-XSRF-TOKEN"] = csrf;
    }
    return h;
  }

  _requestHeaders(url, isJson, method, headers = {}) {
    const base = this._headers(isJson, method);
    return { ...base, ...headers };
  }

  _handleUnauthorized(url) {
    if (!String(url).startsWith("/api/auth/") && !window.__AUTH_REDIRECTING__) {
      const onAuthPage = /(?:^|\/)(?:index|register|forgot-password)\.html$/i.test(location.pathname);
      if (!onAuthPage) {
        window.__AUTH_REDIRECTING__ = true;
        this._session?.clear();
        window.location.replace("/index.html?expired=1");
      }
    }
  }

  async request(url, { method = "GET", body, isForm = false, responseType = "json", headers = {}, signal, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS } = {}) {
    if (!isTrustedApiUrl(url)) throw new Error("Untrusted API origin");
    const target = buildApiUrl(url);
    const controller = timeoutMs > 0 && typeof AbortController !== "undefined" ? new AbortController() : null;
    let timer = null;
    let onAbort = null;
    if (controller) {
      timer = setTimeout(() => controller.abort(), timeoutMs);
      if (signal) {
        if (signal.aborted) {
          controller.abort();
        } else {
          onAbort = () => controller.abort();
          signal.addEventListener("abort", onAbort, { once: true });
        }
      }
    }
    const opts = {
      method,
      credentials: "include",
      headers: this._requestHeaders(url, !isForm, method, headers),
      ...(controller ? { signal: controller.signal } : signal ? { signal } : {}),
    };
    if (body !== undefined) opts.body = isForm ? body : JSON.stringify(body);
    let res;
    try {
      res = await fetch(target, opts);
    } catch (networkError) {
      if (signal?.aborted) throw networkError;
      // fetch only rejects when no HTTP response arrived at all (server asleep or unreachable, offline, blocked).
      const err = new Error(
        networkError?.name === "AbortError"
          ? "Request timed out or was cancelled."
          : "Cannot reach the server. It may still be waking up - please try again in a moment.",
        { cause: networkError }
      );
      err.status = 0;
      err.network = true;
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    }
    if (!res.ok) {
      if (res.status === 401) this._handleUnauthorized(url);
      let msg = `Request failed (${res.status})`;
      try {
        const j = await res.json();
        msg = j.message || j.error || msg;
      } catch {}
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    if (res.status === 204) return null;
    if (responseType === "blob") return res.blob();
    if (responseType === "text") return res.text();
    const ct = res.headers.get("content-type") || "";
    return ct.includes("application/json") ? res.json() : res.text();
  }

  get(url, options = {}) { return this.request(url, options); }
  post(url, body, headers = {}) { return this.request(url, { method: "POST", body, headers }); }
  put(url, body, headers = {}) { return this.request(url, { method: "PUT", body, headers }); }
  patch(url, body, headers = {}) { return this.request(url, { method: "PATCH", body, headers }); }
  del(url, body, headers = {}) { return this.request(url, body !== undefined ? { method: "DELETE", body, headers } : { method: "DELETE", headers }); }
  upload(url, formData, label = "Uploading file…", timeoutMs = 120000) {
    if (!isTrustedApiUrl(url)) return Promise.reject(new Error("Untrusted API origin"));
    return new Promise((resolve, reject) => {
      TransferProgress.start(label);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", buildApiUrl(url), true);
      xhr.withCredentials = true;
      xhr.timeout = timeoutMs;
      const hdrs = this._requestHeaders(url, false, "POST");
      Object.entries(hdrs).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) {
          TransferProgress.update((e.loaded / e.total) * 100, `${Math.round(e.loaded / 1024)} KB`);
        }
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          TransferProgress.done("Upload complete");
          try { resolve(xhr.responseText ? JSON.parse(xhr.responseText) : null); }
          catch { resolve(xhr.responseText); }
        } else {
          if (xhr.status === 401) this._handleUnauthorized(url);
          let msg = `Upload failed (${xhr.status})`;
          try { const j = JSON.parse(xhr.responseText); msg = j.message || j.error || msg; } catch {}
          TransferProgress.fail(msg);
          const err = new Error(msg);
          err.status = xhr.status;
          reject(err);
        }
      };
      xhr.onerror = () => { TransferProgress.fail("Network error"); reject(Object.assign(new Error("Upload network error"), { status: 0, network: true })); };
      xhr.ontimeout = () => { TransferProgress.fail("Upload timed out"); reject(Object.assign(new Error("Upload timed out"), { status: 0, network: true })); };
      xhr.onabort = () => { TransferProgress.fail("Upload cancelled"); reject(Object.assign(new Error("Upload cancelled"), { status: 0, aborted: true })); };
      xhr.send(formData);
    });
  }
  async download(url, label = "Preparing export…", timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS) {
    if (!isTrustedApiUrl(url)) throw new Error("Untrusted API origin");
    TransferProgress.start(label);
    let failureReported = false;
    const controller = timeoutMs > 0 && typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let reader = null;
    try {
      const target = buildApiUrl(url);
      const res = await fetch(target, {
        method: "GET",
        credentials: "include",
        headers: this._requestHeaders(url, false, "GET"),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        if (res.status === 401) this._handleUnauthorized(url);
        let msg = `Export failed (${res.status})`;
        try {
          const j = await res.json();
          msg = j.message || j.error || msg;
        } catch {}
        TransferProgress.fail(msg);
        failureReported = true;
        const err = new Error(msg);
        err.status = res.status;
        throw err;
      }
      const total = Number(res.headers.get("content-length") || 0);
      const ct = res.headers.get("content-type") || "application/octet-stream";
      if (res.body && typeof res.body.getReader === "function") {
        reader = res.body.getReader();
        const chunks = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          if (total > 0) TransferProgress.update((loaded / total) * 100, `${Math.round(loaded / 1024)} KB`);
          else TransferProgress.update(Math.min(92, 25 + Math.round(loaded / 2048)), `${Math.round(loaded / 1024)} KB`);
        }
        reader = null;
        TransferProgress.done("Ready to preview");
        return new Blob(chunks, { type: ct });
      }
      const b = await res.blob();
      TransferProgress.done("Ready to preview");
      return b;
    } catch (err) {
      if (reader) { try { await reader.cancel(); } catch {} }
      if (!failureReported) TransferProgress.fail(err?.name === "AbortError" ? "Export timed out" : "Export failed");
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  async downloadToFile(url, filename, label = "Saving export…", timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS) {
    if (!isTrustedApiUrl(url)) throw new Error("Untrusted API origin");
    const picker = typeof window !== "undefined" ? window.showSaveFilePicker : null;
    if (typeof picker !== "function") return { saved: false, blob: await this.download(url, label, timeoutMs) };

    const suggestedName = String(filename || "download").split(/[\\/]/).pop().replace(/[\u0000-\u001f]/g, "").slice(0, 200) || "download";
    let handle;
    try {
      handle = await picker.call(window, { suggestedName });
    } catch (error) {
      if (error?.name === "AbortError") return { saved: false, cancelled: true };
      return { saved: false, blob: await this.download(url, label, timeoutMs) };
    }

    TransferProgress.start(label);
    const controller = timeoutMs > 0 && typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let reader = null;
    let writable = null;
    try {
      const res = await fetch(buildApiUrl(url), {
        method: "GET",
        credentials: "include",
        headers: this._requestHeaders(url, false, "GET"),
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        if (res.status === 401) this._handleUnauthorized(url);
        let message = `Export failed (${res.status})`;
        try {
          const body = await res.json();
          message = body.message || body.error || message;
        } catch {}
        const error = new Error(message);
        error.status = res.status;
        throw error;
      }
      writable = await handle.createWritable();
      const total = Number(res.headers.get("content-length") || 0);
      if (res.body && typeof res.body.getReader === "function") {
        reader = res.body.getReader();
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          await writable.write(value);
          loaded += value.byteLength;
          if (total > 0) TransferProgress.update((loaded / total) * 100, `${Math.round(loaded / 1024)} KB`);
          else TransferProgress.update(Math.min(92, 25 + Math.round(loaded / 2048)), `${Math.round(loaded / 1024)} KB`);
        }
        reader = null;
      } else {
        await writable.write(await res.blob());
      }
      await writable.close();
      writable = null;
      TransferProgress.done("Saved to file");
      return { saved: true };
    } catch (error) {
      if (reader) { try { await reader.cancel(); } catch {} }
      if (writable) { try { await writable.abort(); } catch {} }
      TransferProgress.fail(error?.name === "AbortError" ? "Export timed out" : "Export failed");
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  downloadPost(url, body = {}) { return this.request(url, { method: "POST", body, responseType: "blob", timeoutMs: DEFAULT_DOWNLOAD_TIMEOUT_MS }); }
}
