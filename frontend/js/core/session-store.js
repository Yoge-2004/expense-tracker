/* core/session-store.js — Single-Responsibility User Session State with JWT Expiry Detection (v72) */
const K = { id: "userId", name: "userName", email: "userEmail", role: "userRole", cur: "userCurrency", tok: "authToken" };

export class SessionStore {
  get userId()   { return localStorage.getItem(K.id); }
  get userName() { return localStorage.getItem(K.name) || "User"; }
  get email()    { return localStorage.getItem(K.email) || ""; }
  get role()     { return (localStorage.getItem(K.role) || "USER").toUpperCase(); }
  get currency() { return localStorage.getItem(K.cur) || "INR"; }
  get token()    { return localStorage.getItem(K.tok) || localStorage.getItem("jwtToken") || localStorage.getItem("token") || ""; }
  get isAdmin()  { return this.role === "ADMIN" || this.role === "SUPER_ADMIN" || this.role === "ROLE_ADMIN" || this.role === "ROLE_SUPER_ADMIN"; }

  get isTokenExpired() {
    const t = this.token;
    if (!t) return false; // May be using HttpOnly cookie mode; HttpClient 401 handler verifies live
    try {
      const parts = t.split(".");
      if (parts.length !== 3) return false;
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(b64));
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

  save(p = {}) {
    const id = p.userId ?? p.id;
    if (id != null) localStorage.setItem(K.id, String(id));
    const nm = p.name || p.fullName || p.username;
    if (nm) localStorage.setItem(K.name, nm);
    if (p.email) localStorage.setItem(K.email, p.email);
    if (p.role) localStorage.setItem(K.role, String(p.role).replace(/^ROLE_/i, "").toUpperCase());
    if (p.currency) localStorage.setItem(K.cur, p.currency);
    const tok = p.token || p.jwt || p.accessToken;
    if (tok) localStorage.setItem(K.tok, tok);
  }

  setCurrency(c) { localStorage.setItem(K.cur, c); }

  clear() {
    Object.values(K).forEach(k => localStorage.removeItem(k));
    localStorage.removeItem("jwtToken");
    localStorage.removeItem("token");
  }
}
