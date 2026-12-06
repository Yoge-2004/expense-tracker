/* services/auth-service.js — Full Auth, Google OAuth, Passkey WebAuthn & Recovery */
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

  _b64uToBytes(str) {
    const b64 = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
    return Uint8Array.from(atob(b64 + pad), c => c.charCodeAt(0));
  }

  _bytesToB64u(buf) {
    return btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async passkeyLogin(identifier) {
    if (!window.PublicKeyCredential) throw new Error("Passkeys are not supported on this browser");
    const start = await this._http.post("/api/webauthn/login/options", { email: identifier, identifier });
    const rawOpts = typeof start.optionsJson === "string" ? JSON.parse(start.optionsJson) : (start.publicKey || start);
    const pub = { ...(rawOpts.publicKey || rawOpts) };
    if (typeof pub.challenge === "string") pub.challenge = this._b64uToBytes(pub.challenge);
    if (Array.isArray(pub.allowCredentials)) {
      pub.allowCredentials = pub.allowCredentials.map(c => ({
        ...c,
        id: typeof c.id === "string" ? this._b64uToBytes(c.id) : c.id
      }));
    }
    const cred = await navigator.credentials.get({ publicKey: pub });
    if (!cred) throw new Error("Passkey verification was cancelled");
    const credentialJson = JSON.stringify({
      id: cred.id,
      rawId: this._bytesToB64u(cred.rawId),
      type: cred.type,
      response: {
        clientDataJSON: this._bytesToB64u(cred.response.clientDataJSON),
        authenticatorData: this._bytesToB64u(cred.response.authenticatorData),
        signature: this._bytesToB64u(cred.response.signature),
        userHandle: cred.response.userHandle ? this._bytesToB64u(cred.response.userHandle) : null
      }
    });
    const res = await this._http.post("/api/webauthn/login/finish", {
      transactionId: start.transactionId || "",
      credential: credentialJson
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
