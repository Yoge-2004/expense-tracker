/**
 * @module pages/auth-page
 * @description Handles sign-in, registration, forgot-password flows, passkey WebAuthn auth,
 * and keep-me-logged-in persistence, delegating Google GSI OAuth to `auth-google.js` and
 * form validation to `auth-validation.js`.
 */
import { populateCurrencySelect } from "../core/currencies.js";
import { esc, parseWebAuthnOptions, serializeWebAuthnAssertion } from "../core/formatters.js";
import { initAmbientBackdrop } from "../spatial/ambient-backdrop.js";
import { initCustomSelects } from "../ui/custom-select.js";
/* pages/auth-page.js — Auth Orchestrator Matching Exact Spring Boot Auth DTOs */
import { SessionStore } from "../core/session-store.js";
import { HttpClient } from "../core/http-client.js";
import { buildApiUrl, setApiBase } from "../core/api-config.js";
import { AuthService } from "../services/auth-service.js";
import { ThemeEngine } from "../services/theme-engine.js";
import { ToastService } from "../ui/toast.js";
import { initTooltips } from "../ui/tooltip.js";
import { initLuxuryCursor } from "../ui/cursor.js";
import { mountAuthSpatialScene } from "../spatial/auth-scene.js";
import { initSpatialMotion } from "../spatial/tilt-3d.js";
import { initGoogleAuth } from "./auth-google.js";
import { initStrictAuthValidation } from "./auth-validation.js";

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

function setBtnBusy(btn, busy, label) {
  if (!btn) return;
  if (busy) {
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.innerHTML = `<span class="auth-btn-spinner" aria-hidden="true" style="display:inline-block;width:13px;height:13px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:authBtnSpin 0.65s linear infinite;vertical-align:-2px;margin-right:7px;"></span>${esc(label)}`;
  } else {
    btn.disabled = false;
    btn.removeAttribute("aria-busy");
    if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
  }
}
if (!document.getElementById("authSpinnerKeyframes")) {
  const st = document.createElement("style");
  st.id = "authSpinnerKeyframes";
  st.textContent = "@keyframes authBtnSpin{to{transform:rotate(360deg)}}";
  document.head.appendChild(st);
}

// Login (Email or Username)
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

// Live Username Availability Check
let uTimer;
document.getElementById("regUsername")?.addEventListener("input", (e) => {
  clearTimeout(uTimer);
  const v = e.target.value.trim();
  const hint = document.getElementById("userAvailHint");
  if (!v || v.length < 3) { if (hint) hint.textContent = ""; return; }
  uTimer = setTimeout(async () => {
    try {
      const r = await auth.checkUsername(v);
      if (hint) { hint.textContent = r.available ? "Username available" : (r.message || "Username taken"); hint.style.color = r.available ? "var(--c2)" : "var(--c3)"; }
    } catch {}
  }, 350);
});

// Signup OTP & Register (Exact RegisterRequest DTO)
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

// Forgot & Reset Password (Exact ResetPasswordRequest DTO)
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

// Zero-Friction Auth UX (Password Reveal Toggle, Strength Meter, OTP Countdown & Step Sync)
(function initAuthPolish() {
  const eyeSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  const eyeOffSvg = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';

  document.querySelectorAll('input[type="password"]').forEach((inp) => {
    if (inp.closest(".pw-wrap")) return;
    const wrap = document.createElement("div");
    wrap.className = "pw-wrap";
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pw-eye-btn";
    btn.setAttribute("aria-label", "Show password");
    btn.setAttribute("aria-pressed", "false");
    btn.innerHTML = eyeSvg;
    btn.addEventListener("click", () => {
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", show ? "true" : "false");
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.innerHTML = show ? eyeOffSvg : eyeSvg;
    });
    wrap.appendChild(btn);

    // Live Strength Meter on Register & Forgot Password new-password fields
    if (/regPass|newPass|resetPass/i.test(inp.id || "")) {
      const bar = document.createElement("div");
      bar.className = "pw-strength-bar";
      bar.innerHTML = "<span></span><span></span><span></span><span></span>";
      const lbl = document.createElement("span");
      lbl.className = "pw-strength-label";
      wrap.parentNode.append(bar, lbl);

      inp.addEventListener("input", () => {
        const v = inp.value || "";
        let score = 0;
        if (v.length >= 8) score++;
        if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
        if (/\d/.test(v)) score++;
        if (/[^A-Za-z0-9]/.test(v)) score++;
        const cols = ["var(--c3)", "var(--c4)", "var(--c1)", "var(--c2)"];
        const names = ["Weak — add 8+ chars", "Fair — mix cases & numbers", "Strong", "Vault-Grade"];
        bar.querySelectorAll("span").forEach((s, i) => {
          s.style.background = i < score ? cols[Math.max(0, score - 1)] : "rgba(var(--c1-rgb), 0.16)";
        });
        lbl.textContent = v ? names[Math.max(0, score - 1)] : "";
      });
    }
  });

  // 60s OTP Resend Countdown + Step 2 Highlight on Forgot Password
  document.querySelectorAll("#sendOtpBtn, #sendResetOtpBtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const step2 = document.getElementById("stepReset");
      if (step2) step2.classList.add("active");
      const orig = btn.textContent;
      let sec = 60;
      btn.disabled = true;
      btn.textContent = `Resend (${sec}s)`;
      const t = setInterval(() => {
        sec--;
        if (sec <= 0) {
          clearInterval(t);
          btn.disabled = false;
          btn.textContent = orig;
        } else {
          btn.textContent = `Resend (${sec}s)`;
        }
      }, 1000);
    });
  });
})();

initStrictAuthValidation({ toast });

// Query GET /api/auth/config so Email OTP fields hide cleanly when SMTP/Email is not configured
void (async function initAuthEmailConfig() {
  if (!document.getElementById("registerForm") && !document.getElementById("stepReq")) return;
  try {
    const res = await fetch(buildApiUrl("/api/auth/config"), { credentials: "same-origin" });
    if (!res.ok) return;
    const cfg = await res.json();
    const enabled = Boolean(cfg?.emailVerificationEnabled);
    window.__EMAIL_OTP_ENABLED__ = enabled;

    if (!enabled) {
      // Register page: hide Send OTP button & Email OTP field
      const sendOtp = document.getElementById("sendOtpBtn");
      if (sendOtp) sendOtp.style.display = "none";
      const regOtpField = document.getElementById("regOtp")?.closest(".field");
      if (regOtpField) regOtpField.style.display = "none";

      // Forgot Password page: hide Send Recovery OTP & Email OTP field; guide to 6-digit Security PIN
      const sendReset = document.getElementById("sendResetOtpBtn") || document.getElementById("fpSendOtpBtn");
      if (sendReset) sendReset.style.display = "none";
      const fpOtpField = (document.getElementById("fpOtp") || document.getElementById("resetOtp"))?.closest(".field");
      if (fpOtpField) fpOtpField.style.display = "none";
      const stepReq = document.getElementById("stepReq");
      const stepReset = document.getElementById("stepReset");
      if (stepReq) stepReq.style.display = "none";
      if (stepReset) { stepReset.textContent = "Reset with 6-Digit Security PIN"; stepReset.classList.add("active"); }
      const sub = document.querySelector(".auth-card .auth-sub");
      if (sub && document.getElementById("stepReset")) {
        sub.textContent = "Email OTP is not configured on this server. Enter your account email and 6-digit Security PIN to set a new password.";
      }
    }
  } catch {}
})();

// Live Username Availability Check (/api/users/check-username) & 1-Tap Suggestions (/api/users/suggest-usernames)
(function initUsernameAssist() {
  const nameInp = document.getElementById("regName");
  const userInp = document.getElementById("regUsername");
  if (!userInp) return;

  const chips = document.createElement("div");
  chips.id = "usernameSuggestions";
  chips.className = "quick-chips-row";
  userInp.closest(".field")?.appendChild(chips);

  let sTimer = 0;
  nameInp?.addEventListener("input", () => {
    clearTimeout(sTimer);
    const v = nameInp.value.trim();
    if (v.length < 2) { chips.replaceChildren(); return; }
    sTimer = setTimeout(async () => {
      try {
        const r = await fetch(buildApiUrl(`/api/users/suggest-usernames?base=${encodeURIComponent(v)}`));
        if (!r.ok) return;
        const d = await r.json();
        const list = Array.isArray(d.suggestions) ? d.suggestions : [];
        chips.innerHTML = list.map(s => `<button type="button" class="quick-chip" data-pick-u="${esc(s)}">${esc(s)}</button>`).join("");
      } catch {}
    }, 350);
  });

  chips.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick-u]");
    if (!b) return;
    userInp.value = b.dataset.pickU;
    userInp.dispatchEvent(new Event("input", { bubbles: true }));
  });
})();

// Passkey Password Recovery (/api/webauthn/recovery/options & /finish)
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
