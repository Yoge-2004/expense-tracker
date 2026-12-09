/* services/auth-service.js — Full Auth, Google OAuth, Passkey WebAuthn & Recovery */
import { b64uToBytes, bytesToB64u, parseWebAuthnOptions, serializeWebAuthnAssertion } from "../core/formatters.js";

export class AuthService {
  constructor(http, session) { this._http = http; this._session = session; }

  getConfig() { return this._http.get("/api/auth/config"); }
  getSession() { return this._http.get("/api/auth/session"); }
  checkUsername(username) { return this._http.get(`/api/users/check-username?username=${encodeURIComponent(username)}`); }

  async login(identifier, password) {
    const res = await this._http.post("/api/auth/login", { email: identifier, password });
    this._session.save(res);
    return res;
  }

  async googleOAuth(credential) {
    const res = await this._http.post("/api/auth/oauth/google", { credential, idToken: credential });
    this._session.save(res);
    return res;
  }

  _b64uToBytes(str) { return b64uToBytes(str); }
  _bytesToB64u(buf) { return bytesToB64u(buf); }

  async passkeyLogin(identifier = "") {
    if (!window.PublicKeyCredential || !navigator.credentials?.get) {
      throw new Error("Passkeys are not supported on this browser");
    }
    const body = identifier ? { email: identifier, identifier } : {};
    const start = await this._http.post("/api/webauthn/login/options", body);
    const pub = parseWebAuthnOptions(start);
    let cred;
    try {
      cred = await navigator.credentials.get({ publicKey: pub });
    } catch (err) {
      if (err?.name === "NotAllowedError") {
        throw new Error("Passkey sign-in cancelled or no passkey registered for this site yet (sign in and add one in Profile -> Security).");
      }
      throw err;
    }
    if (!cred) throw new Error("Passkey verification was cancelled");
    const res = await this._http.post("/api/webauthn/login/finish", {
      transactionId: start.transactionId || "",
      credential: serializeWebAuthnAssertion(cred)
    });
    this._session.save(res);
    return res;
  }

  async register(payload) {
    const res = await this._http.post("/api/auth/register", payload);
    if (!res?.token && !res?.jwt && !res?.accessToken) {
      const loginId = res?.email || payload?.email || payload?.username;
      if (loginId && payload?.password) {
        return this.login(loginId, payload.password);
      }
    }
    if (res?.userId || res?.id) this._session.save(res);
    return res;
  }

  sendSignupOtp(email) { return this._http.post("/api/auth/signup/send-otp", { email }); }
  forgotPassword(email) { return this._http.post("/api/auth/forgot-password", { email }); }
  resetPassword(token, newPassword) { return this._http.put("/api/auth/reset-password", { token, newPassword }); }

  passkeyRecoveryStart() { return this._http.post("/api/webauthn/recovery/options", {}); }
  passkeyRecoveryFinish(transactionId, credential, newPassword) {
    return this._http.post("/api/webauthn/recovery/finish", { transactionId, credential, newPassword });
  }

  async logout() {
    try { await this._http.post("/api/auth/logout", {}); } catch {}
    this._session.clear();
  }
}
