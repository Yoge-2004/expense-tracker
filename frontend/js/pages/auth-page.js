/**
 * @module pages/auth-page
 * @description Handles sign-in, registration, forgot-password flows, passkey WebAuthn auth,
 * and keep-me-logged-in persistence, delegating Google GSI OAuth to `auth-google.js`,
 * form validation to `auth-validation.js`, and UI polish to `auth-ui-polish.js`.
 */
import { populateCurrencySelect } from "../core/currencies.js";
import { parseWebAuthnOptions, serializeWebAuthnAssertion } from "../core/formatters.js";
import { initAmbientBackdrop } from "../spatial/ambient-backdrop.js";
import { initCustomSelects } from "../ui/inputs/custom-select.js";
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { setApiBase } from "../core/api-config.js";
import { AuthService } from "../services/auth-service.js";
import { ThemeEngine } from "../services/theme/theme-engine.js";
import { ToastService } from "../ui/toast.js";
import { initTooltips } from "../ui/chrome/tooltip.js";
import { initLuxuryCursor } from "../ui/chrome/cursor.js";
import { mountAuthSpatialScene } from "../spatial/scenes/auth-scene.js";
import { initSpatialMotion } from "../spatial/tilt-3d.js";
import { initGoogleAuth } from "./auth/auth-google.js";
import { initStrictAuthValidation } from "./auth/auth-validation.js";
import {
  ensureSpinnerKeyframes,
  initAuthEmailConfig,
  initAuthPolish,
  initUsernameAssist,
  setBtnBusy,
} from "./auth/auth-ui-polish.js";

const session = new SessionStore();
const http = new HttpClient(session);
const auth = new AuthService(http, session);
const theme = new ThemeEngine();
const toast = new ToastService();

initAmbientBackdrop();
mountAuthSpatialScene();
initSpatialMotion();
initLuxuryCursor();
initTooltips();
ensureSpinnerKeyframes();

if (new URLSearchParams(location.search).get("expired") === "1") {
  toast.show("Session expired — please sign in again");
  const sub = document.querySelector(".auth-card .auth-sub");
  if (sub && !document.getElementById("sessionExpiredBanner")) {
    const b = document.createElement("div");
    b.id = "sessionExpiredBanner";
    b.setAttribute("role", "alert");
    b.style.cssText = "margin:10px 0 12px;padding:10px 12px;border-radius:10px;border:1px solid rgba(212,174,109,0.45);background:rgba(212,174,109,0.12);color:#f3d79e;font-size:0.8rem;line-height:1.4;";
    b.textContent = "Your session expired or requires re-authentication. Please sign in again to load your vault.";
    sub.after(b);
  }
}

document.querySelectorAll("[data-toggle-theme]").forEach(b => b.addEventListener("click", () => theme.toggleMode()));

const apiSel = document.getElementById("apiTargetSelect");
if (apiSel) {
  try { apiSel.value = localStorage.getItem("et_api_base_url") || "auto"; } catch { apiSel.value = "auto"; }
  apiSel.addEventListener("change", () => {
    setApiBase(apiSel.value === "auto" ? "" : apiSel.value);
    toast.show(`API target set to ${apiSel.options[apiSel.selectedIndex].text}`);
  });
}

const shouldRememberLogin = () => document.getElementById("loginRemember")?.checked !== false;

document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  setBtnBusy(submitBtn, true, "Signing in…");
  try {
    await auth.login(
      document.getElementById("loginEmail").value.trim(),
      document.getElementById("loginPassword").value,
      shouldRememberLogin()
    );
    setBtnBusy(submitBtn, true, "Opening cockpit…");
    toast.show("Welcome back — unlocking cockpit");
    window.location.href = "dashboard.html";
  } catch (err) {
    setBtnBusy(submitBtn, false);
    toast.error(err.message || "Login failed");
  }
});

document.getElementById("passkeyLoginBtn")?.addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  const id = document.getElementById("loginEmail")?.value.trim() || "";
  setBtnBusy(btn, true, "Waiting for passkey…");
  try {
    await auth.passkeyLogin(id, shouldRememberLogin());
    setBtnBusy(btn, true, "Opening cockpit…");
    window.location.href = "dashboard.html";
  } catch (err) {
    setBtnBusy(btn, false);
    toast.error(err.message);
  }
});

initGoogleAuth({ auth, toast, shouldRememberLogin, setBtnBusy });

let uTimer;
document.getElementById("regUsername")?.addEventListener("input", (e) => {
  clearTimeout(uTimer);
  const v = e.target.value.trim();
  const hint = document.getElementById("userAvailHint");
  if (!v || v.length < 3) { if (hint) hint.textContent = ""; return; }
  uTimer = setTimeout(async () => {
    try {
      const r = await auth.checkUsername(v);
      if (hint) {
        hint.textContent = r.available ? "Username available" : (r.message || "Username taken");
        hint.style.color = r.available ? "var(--c2)" : "var(--c3)";
      }
    } catch {}
  }, 350);
});

document.getElementById("sendOtpBtn")?.addEventListener("click", async () => {
  const email = document.getElementById("regEmail")?.value.trim();
  const name = document.getElementById("regName")?.value.trim() || "User";
  if (!email) return toast.error("Enter your email first");
  try { await http.post("/api/auth/signup/send-otp", { email, name }); toast.show("Verification OTP sent"); }
  catch (err) { toast.error(err.message); }
});

document.getElementById("registerForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    name: document.getElementById("regName").value.trim(),
    username: document.getElementById("regUsername").value.trim(),
    email: document.getElementById("regEmail").value.trim(),
    password: document.getElementById("regPassword").value,
    otp: document.getElementById("regOtp")?.value.trim() || undefined,
    securityPin: document.getElementById("regPin")?.value.trim() || undefined,
    currency: document.getElementById("regCurrency")?.value || "INR",
  };
  try {
    await auth.register(payload);
    toast.show("Account created — redirecting…");
    setTimeout(() => { window.location.href = session.isAuthed ? "dashboard.html" : "index.html"; }, 400);
  } catch (err) { toast.error(err.message); }
});

document.getElementById("forgotForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  try { await auth.forgotPassword(document.getElementById("forgotEmail").value.trim()); toast.show("Recovery OTP sent to email"); }
  catch (err) { toast.error(err.message); }
});

document.getElementById("resetForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    email: document.getElementById("forgotEmail")?.value.trim(),
    otp: document.getElementById("resetOtp")?.value.trim() || undefined,
    securityPin: document.getElementById("resetPin")?.value.trim() || undefined,
    newPassword: document.getElementById("resetNewPassword").value,
  };
  try {
    await auth.resetPassword(payload);
    toast.show("Password updated — sign in now");
    setTimeout(() => { window.location.href = "index.html"; }, 550);
  } catch (err) { toast.error(err.message); }
});

populateCurrencySelect(document.getElementById("regCurrency"), "INR", false);
initCustomSelects();
initAuthPolish();
initStrictAuthValidation({ toast });
void initAuthEmailConfig();
initUsernameAssist();

document.getElementById("passkeyRecoverBtn")?.addEventListener("click", async () => {
  const newPw = document.getElementById("resetNewPassword")?.value || "";
  if (newPw.length < 8) {
    toast.error("Enter a new password (min 8 characters) before verifying with Passkey");
    document.getElementById("resetNewPassword")?.focus();
    return;
  }
  if (!window.PublicKeyCredential) return toast.error("Passkeys are not supported on this browser");
  try {
    const start = await auth.passkeyRecoveryStart();
    const pub = parseWebAuthnOptions(start);
    const cred = await navigator.credentials.get({ publicKey: pub });
    if (!cred) throw new Error("Passkey verification was cancelled");
    const credJson = serializeWebAuthnAssertion(cred);
    await auth.passkeyRecoveryFinish(start.transactionId, credJson, newPw);
    toast.show("Password reset via Passkey — you can now sign in");
    setTimeout(() => { window.location.href = "index.html"; }, 900);
  } catch (err) {
    toast.error(err.message || "Passkey recovery cancelled or failed");
  }
});
