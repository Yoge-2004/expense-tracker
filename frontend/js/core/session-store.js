/**
 * @module core/session-store
 * @description Single-responsibility browser session state manager supporting both
 * `localStorage` ("remember me") and `sessionStorage`, with proactive JWT `exp` expiry
 * detection and HttpOnly cookie session compatibility.
 * @exports SessionStore
 *
 * @example
 *
 * const session = new SessionStore();
 * session.save({ userId: 1, name: "Alex", email: "alex@example.com", currency: "INR" });
 * if (session.isAuthed) {
 *   console.info("Signed in as", session.userName, session.currency);
 * }
 */
const K = { id: "userId", name: "userName", email: "userEmail", role: "userRole", cur: "userCurrency", tok: "authToken" };

export class SessionStore {
  _get(k) {
    try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch { return null; }
  }

  /** @returns {string | null} Active user's numeric ID as a string, or `null` when signed out. */
  get userId()   { return this._get(K.id); }

  /** @returns {string} User display name, defaulting to `"User"`. */
  get userName() { return this._get(K.name) || "User"; }

  /** @returns {string} User email address, or empty string if absent. */
  get email()    { return this._get(K.email) || ""; }

  /** @returns {string} Uppercase role identifier (e.g. `"USER"`, `"ADMIN"`). */
  get role()     { return (this._get(K.role) || "USER").toUpperCase(); }

  /** @returns {string} Preferred 3-letter ISO-4217 currency code (defaults to `"INR"`). */
  get currency() { return this._get(K.cur) || "INR"; }

  /** @returns {string} Stored JWT bearer token, or `""` in HttpOnly cookie mode. */
  get token() {
    return this._get(K.tok) || this._get("jwtToken") || this._get("token") || "";
  }

  /** @returns {boolean} `true` when the signed-in user holds an admin or super-admin role. */
  get isAdmin()  { return this.role === "ADMIN" || this.role === "SUPER_ADMIN" || this.role === "ROLE_ADMIN" || this.role === "ROLE_SUPER_ADMIN"; }

  /**
   * Decodes the stored JWT payload and checks whether it has expired (with a 15-second skew).
   * Returns `false` when no client-side token is stored (HttpOnly cookie session mode).
   *
   * @returns {boolean} `true` if a stored JWT is malformed or past expiry.
   */
  get isTokenExpired() {
    const t = this.token;
    if (!t) return false; // May be using HttpOnly cookie mode; HttpClient 401 handler verifies live
    try {
      const parts = t.split(".");
      if (parts.length !== 3) return true;
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, "=");
      const payload = JSON.parse(atob(padded));
      return typeof payload.exp === "number" && Date.now() >= (payload.exp * 1000 - 15000);
    } catch {
      return true;
    }
  }

  /**
   * Indicates whether an active, non-expired user session exists.
   * Automatically clears storage if a client-held JWT is expired.
   *
   * @returns {boolean}
   */
  get isAuthed() {
    if (!this.userId) return false;
    if (this.token && this.isTokenExpired) {
      this.clear();
      return false;
    }
    return true;
  }

  _clearFrom(store) {
    try {
      Object.values(K).forEach(k => store.removeItem(k));
      store.removeItem("jwtToken");
      store.removeItem("token");
    } catch {}
  }

  /**
   * Persists profile and optional token fields into `localStorage` (when `rememberMe !== false`)
   * or `sessionStorage`, clearing the opposite storage bucket to avoid stale state.
   *
   * @param {Record<string, any>} [p={}] - Auth or profile payload from `/api/auth/login` or `/api/auth/session`.
   * @param {{ rememberMe?: boolean, replace?: boolean }} [opts={}] - Storage persistence flags.
   * @example
   * session.save(authResponse, { rememberMe: false, replace: true });
   */
  save(p = {}, opts = {}) {
    const rememberMe = opts?.rememberMe !== false;
    const replace = opts?.replace === true;
    const store = rememberMe ? localStorage : sessionStorage;
    const other = rememberMe ? sessionStorage : localStorage;
    try {
      this._clearFrom(other);
      if (replace) this._clearFrom(store);
      const id = p.userId ?? p.id;
      if (id != null) store.setItem(K.id, String(id));
      const nm = p.name || p.fullName || p.username;
      if (nm) store.setItem(K.name, nm);
      if (p.email) store.setItem(K.email, p.email);
      if (p.role) store.setItem(K.role, String(p.role).replace(/^ROLE_/i, "").toUpperCase());
      if (p.currency) store.setItem(K.cur, p.currency);
      const tok = p.token || p.jwt || p.accessToken;
      if (tok) store.setItem(K.tok, tok);
    } catch {}
  }

  /**
   * Updates the active display currency in whichever storage bucket currently holds the session.
   *
   * @param {string} c - 3-letter ISO-4217 currency code (e.g. `"USD"`, `"EUR"`, `"INR"`).
   */
  setCurrency(c) {
    try {
      const store = (sessionStorage.getItem(K.id) != null && localStorage.getItem(K.id) == null)
        ? sessionStorage : localStorage;
      store.setItem(K.cur, c);
    } catch {}
  }

  /** Clears all session keys from both `localStorage` and `sessionStorage`. */
  clear() {
    this._clearFrom(localStorage);
    this._clearFrom(sessionStorage);
  }
}
