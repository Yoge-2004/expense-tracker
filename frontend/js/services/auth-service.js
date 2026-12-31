/**
 * @module services/auth-service
 * @description Full Auth, Google OAuth, Passkey WebAuthn & Recovery
 * @exports AuthService
 */
import { b64uToBytes, bytesToB64u, parseWebAuthnOptions, serializeWebAuthnAssertion } from "../core/formatters.js";
import { supportsBrowserCookieSession } from "../core/api-config.js";

export class AuthService {
  constructor(http, session) { this._http = http; this._session = session; }

  _browserHeaders() {
    return supportsBrowserCookieSession() ? { "X-Browser-Session": "1" } : {};
  }

  async _saveAuthResponse(res, rememberMe) {
    this._session.save(res, { rememberMe, replace: true });
    if (res?.token && supportsBrowserCookieSession()) {
      try {
        const profile = await this._http.post("/api/auth/session", {}, { "X-Browser-Session": "1" });
        if (profile?.userId != null || profile?.id != null) {
          this._session.save(profile, { rememberMe, replace: true });
        }
      } catch {}
    }
    return res;
  }

  getConfig() { return this._http.get("/api/auth/config"); }
  getSession() { return this._http.get("/api/auth/session"); }
  checkUsername(username) { return this._http.get(`/api/users/check-username?username=${encodeURIComponent(username)}`); }

  async login(identifier, password, rememberMe = true) {
    const res = await this._http.post("/api/auth/login", { email: identifier, password, rememberMe }, this._browserHeaders());
    return this._saveAuthResponse(res, rememberMe);
  }

  async googleOAuth(credential, rememberMe = true) {
    const res = await this._http.post("/api/auth/oauth/google", { credential, idToken: credential, rememberMe }, this._browserHeaders());
    return this._saveAuthResponse(res, rememberMe);
  }

  async migrateLegacySession() {
    if (!this._session?.token || !supportsBrowserCookieSession()) return false;
    try {
      const profile = await this._http.post("/api/auth/session", {}, { "X-Browser-Session": "1" });
      if (profile?.userId == null && profile?.id == null) return false;
      let rememberMe = true;
      try {
        rememberMe = !(sessionStorage.getItem("userId") != null && localStorage.getItem("userId") == null);
      } catch {}
      this._session.save(profile, { rememberMe, replace: true });
      return true;
    } catch {
      return false;
    }
  }

  _b64uToBytes(str) { return b64uToBytes(str); }
  _bytesToB64u(buf) { return bytesToB64u(buf); }

  async passkeyLogin(identifier = "", rememberMe = true) {
    if (!window.PublicKeyCredential || !navigator.credentials?.get) {
      throw new Error("Passkeys are not supported on this browser");
    }
    const cleanId = String(identifier || "").trim();
    const body = cleanId ? { email: cleanId, identifier: cleanId } : {};
    const start = await this._http.post("/api/webauthn/login/options", body);
    const pub = parseWebAuthnOptions(start);
    let cred;
    try {
      cred = await navigator.credentials.get({ publicKey: pub });
    } catch (err) {
      if (err?.name === "NotAllowedError") {
        throw new Error(
          cleanId
            ? "Passkey sign-in cancelled or no registered passkey matched this account on this device."
            : "Passkey sign-in cancelled or no matching passkey found. Try entering your email first or add one in Profile → Security."
        );
      }
      if (err?.name === "SecurityError") {
        throw new Error("Passkeys cannot verify on this domain or insecure origin.");
      }
      throw err;
    }
    if (!cred) throw new Error("Passkey verification was cancelled");
    const res = await this._http.post("/api/webauthn/login/finish", {
      transactionId: start.transactionId || "",
      credential: serializeWebAuthnAssertion(cred),
      rememberMe
    }, this._browserHeaders());
    return this._saveAuthResponse(res, rememberMe);
  }

  async register(payload, rememberMe = true) {
    const res = await this._http.post("/api/auth/register", payload);
    if (!res?.token && !res?.jwt && !res?.accessToken) {
      const loginId = res?.email || payload?.email || payload?.username;
      if (loginId && payload?.password) {
        return this.login(loginId, payload.password, rememberMe);
      }
    }
    if (res?.userId || res?.id) return this._saveAuthResponse(res, rememberMe);
    return res;
  }

  sendSignupOtp(email) { return this._http.post("/api/auth/signup/send-otp", { email }); }
  forgotPassword(email) { return this._http.post("/api/auth/forgot-password", { email }); }
  resetPassword({ email, otp, securityPin, newPassword }) {
    return this._http.put("/api/auth/reset-password", { email, otp, securityPin, newPassword });
  }

  passkeyRecoveryStart() { return this._http.post("/api/webauthn/recovery/options", {}); }
  passkeyRecoveryFinish(transactionId, credential, newPassword) {
    return this._http.post("/api/webauthn/recovery/finish", { transactionId, credential, newPassword });
  }

  async logout() {
    try { await this._http.post("/api/auth/logout", {}); } catch {}
    this._session.clear();
  }
}
