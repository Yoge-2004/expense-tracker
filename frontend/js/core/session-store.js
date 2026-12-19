/**
 * @module core/session-store
 * @description Single-Responsibility User Session State with JWT Expiry Detection (v72)
 * @exports SessionStore
 */
const K = { id: "userId", name: "userName", email: "userEmail", role: "userRole", cur: "userCurrency", tok: "authToken" };

export class SessionStore {
  _get(k)      { return sessionStorage.getItem(k) ?? localStorage.getItem(k); }
  get userId()   { return this._get(K.id); }
  get userName() { return this._get(K.name) || "User"; }
  get email()    { return this._get(K.email) || ""; }
  get role()     { return (this._get(K.role) || "USER").toUpperCase(); }
  get currency() { return this._get(K.cur) || "INR"; }
  get token()    { return this._get(K.tok) || sessionStorage.getItem("jwtToken") || localStorage.getItem("jwtToken") || sessionStorage.getItem("token") || localStorage.getItem("token") || ""; }
  get isAdmin()  { return this.role === "ADMIN" || this.role === "SUPER_ADMIN" || this.role === "ROLE_ADMIN" || this.role === "ROLE_SUPER_ADMIN"; }

  get isTokenExpired() {
    const t = this.token;
    if (!t) return false; // May be using HttpOnly cookie mode; HttpClient 401 handler verifies live
    try {
      const parts = t.split(".");
      if (parts.length !== 3) return false;
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, "=");
      const payload = JSON.parse(atob(padded));
      return typeof payload.exp === "number" && Date.now() >= (payload.exp * 1000 - 15000);
    } catch {
      return false;
    }
  }

  get isAuthed() {
    if (!this.userId) return false;
    if (this.token && this.isTokenExpired) {
      this.clear();
      return false;
    }
    return true;
  }

  _clearFrom(store) {
    Object.values(K).forEach(k => store.removeItem(k));
    store.removeItem("jwtToken");
    store.removeItem("token");
  }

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

  setCurrency(c) {
    try {
      const store = (sessionStorage.getItem(K.id) != null && localStorage.getItem(K.id) == null)
        ? sessionStorage : localStorage;
      store.setItem(K.cur, c);
    } catch {}
  }

  clear() {
    this._clearFrom(localStorage);
    this._clearFrom(sessionStorage);
  }
}
