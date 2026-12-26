/**
 * @module pages/auth-page
 * @description Handles sign-in, registration, forgot-password flows, Google OAuth GSI rendering, passkey WebAuthn auth, and keep-me-logged-in persistence.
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

async function loadGoogleGsiScript() {
  if (window.google?.accounts?.id) return;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) { existing.addEventListener("load", resolve, { once: true }); existing.addEventListener("error", reject, { once: true }); return; }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true; s.defer = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Could not load Google Sign-In SDK"));
    document.head.appendChild(s);
  });
}

let _gsiResizeTimer = 0;
function renderGoogleFallbackButton() {
  const grid = document.getElementById("googleLoginBtn")?.closest(".auth-alt-grid");
  if (!grid || !window.google?.accounts?.id?.renderButton) return;
  grid.classList.add("has-gsi-fallback");

  let host = document.getElementById("googleGsiFallback");
  if (!host) {
    host = document.createElement("div");
    host.id = "googleGsiFallback";
    host.className = "google-gsi-fallback";
    grid.after(host);
    window.addEventListener("resize", () => {
      clearTimeout(_gsiResizeTimer);
      _gsiResizeTimer = setTimeout(() => {
        if (document.getElementById("googleGsiFallback")) renderGoogleFallbackButton();
      }, 150);
    }, { passive: true });
  }
  host.replaceChildren();
  const shell = document.createElement("div");
  shell.className = "google-gsi-shell";
  host.appendChild(shell);

  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const measuredWidth = Math.floor((grid.getBoundingClientRect().width || grid.parentElement?.clientWidth || 300) - 4);
  const targetWidth = Math.min(400, Math.max(200, measuredWidth));

  window.google.accounts.id.renderButton(shell, {
    theme: isLight ? "outline" : "filled_black",
    size: "large",
    shape: "pill",
    width: targetWidth,
    text: "continue_with",
    logo_alignment: "left",
  });
}

let _googleReadyPromise = null;
let _googleInitializedClientId = "";
let _googleInitializedApi = null;

function handleGoogleCredential(response) {
  const gBtn = document.getElementById("googleLoginBtn");
  if (!response?.credential) {
    setBtnBusy(gBtn, false);
    return toast.error("Google did not return a valid credential");
  }
  setBtnBusy(gBtn, true, "Verifying Google account…");
  toast.show("Verifying your Google account…");
  auth.googleOAuth(response.credential, shouldRememberLogin())
    .then(() => {
      setBtnBusy(gBtn, true, "Opening cockpit…");
      toast.show("Signed in with Google — unlocking cockpit");
      window.location.href = "dashboard.html";
    })
    .catch((err) => {
      setBtnBusy(gBtn, false);
      toast.error(err.message || "Google OAuth login failed");
    });
}

function warmUpGoogleSignIn() {
  if (_googleReadyPromise) return _googleReadyPromise;
  _googleReadyPromise = Promise.all([
    auth.getConfig().catch(() => null),
    loadGoogleGsiScript().catch(() => null),
  ]).then(([cfg]) => {
    const clientId = cfg?.googleClientId || cfg?.googleOAuthClientId || "";
    if (clientId && window.google?.accounts?.id && (_googleInitializedClientId !== clientId || _googleInitializedApi !== window.google.accounts.id)) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredential,
        use_fedcm_for_prompt: true,
      });
      _googleInitializedClientId = clientId;
      _googleInitializedApi = window.google.accounts.id;
    }
    return clientId;
  }).catch(() => {
    _googleReadyPromise = null;
    return "";
  });
  return _googleReadyPromise;
}

// Pre-warm Google OAuth config + GSI SDK in parallel on page load so clicking Sign in with Google is instant
if (document.getElementById("googleLoginBtn")) {
  const startWarmup = () => { void warmUpGoogleSignIn(); };
  if ("requestIdleCallback" in window) requestIdleCallback(startWarmup, { timeout: 1200 });
  else setTimeout(startWarmup, 150);
}

document.getElementById("googleLoginBtn")?.addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  setBtnBusy(btn, true, "Connecting to Google…");
  try {
    let clientId = await warmUpGoogleSignIn();
    if (!clientId) {
      _googleReadyPromise = null;
      const cfg = await auth.getConfig();
      clientId = cfg?.googleClientId || cfg?.googleOAuthClientId || "";
      if (!clientId) {
        setBtnBusy(btn, false);
        return toast.error("Google OAuth Client ID is not configured on the backend");
      }
    }
    await loadGoogleGsiScript();
    if (!window.google?.accounts?.id) {
      throw new Error("Could not load Google Sign-In SDK");
    }
    if (_googleInitializedClientId !== clientId || _googleInitializedApi !== window.google.accounts.id) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredential,
        use_fedcm_for_prompt: true,
      });
      _googleInitializedClientId = clientId;
      _googleInitializedApi = window.google.accounts.id;
    }

    setBtnBusy(btn, true, "Waiting for Google…");
    let promptSettled = false;
    const safetyReset = setTimeout(() => {
      if (!promptSettled) setBtnBusy(btn, false);
    }, 6000);

    window.google.accounts.id.prompt((notification) => {
      if (notification?.isNotDisplayed?.() || notification?.isSkippedMoment?.()) {
        promptSettled = true;
        clearTimeout(safetyReset);
        setBtnBusy(btn, false);
        renderGoogleFallbackButton();
        toast.show("Tap the Google button below to continue");
      } else if (notification?.isDismissedMoment?.()) {
        promptSettled = true;
        clearTimeout(safetyReset);
        if (notification.getDismissedReason?.() !== "credential_returned") {
          setBtnBusy(btn, false);
        }
      }
    });
  } catch (err) {
    setBtnBusy(btn, false);
    toast.error(err.message || "Google Sign-In failed");
  }
});

document.addEventListener("click", (e) => {
  if (e.target?.closest?.("[data-toggle-theme]") && document.getElementById("googleGsiFallback")) {
    requestAnimationFrame(() => renderGoogleFallbackButton());
  }
});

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


// v50: Zero-Friction Auth UX (Password Reveal Toggle, Strength Meter, OTP Countdown & Step Sync)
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


// v69: Non-Blocking Inline + Submit-Capture Validation (Never silently disables Submit buttons)
(function initStrictAuthValidation() {
  const emailRx = {
    test(value) {
      const s = String(value || "");
      if (/\s/.test(s)) return false;
      const at = s.indexOf("@");
      if (at <= 0 || at !== s.lastIndexOf("@") || at === s.length - 1) return false;
      const domain = s.slice(at + 1);
      const dot = domain.indexOf(".");
      return dot > 0 && domain.lastIndexOf(".") < domain.length - 1;
    },
  };
  const userRx  = /^[a-zA-Z0-9._]{3,30}$/;
  const pinRx   = /^\d{6}$/;

  const setHint = (inp, msg, forceShow = false) => {
    if (!inp) return;
    if (forceShow) inp.dataset.touched = "1";
    const field = inp.closest(".field");
    if (!field) return;
    let h = field.querySelector(".auth-hint");
    if (!h && msg) {
      h = document.createElement("span");
      h.className = "auth-hint";
      h.id = `${inp.id || "field"}-hint-err`;
      h.style.cssText = "display:block;margin-top:4px;font-size:0.74rem;font-weight:500;color:#ff6b7a;";
      field.appendChild(h);
    }
    const touched = inp.dataset.touched === "1";
    const showErr = Boolean(touched && msg);
    if (h) {
      if (!h.id) h.id = `${inp.id || "field"}-hint-err`;
      h.textContent = showErr ? msg : "";
      const ids = (inp.getAttribute("aria-describedby") || "").split(/\s+/).filter(id => id && id !== h.id);
      if (showErr) ids.push(h.id);
      if (ids.length) inp.setAttribute("aria-describedby", ids.join(" "));
      else inp.removeAttribute("aria-describedby");
    }
    inp.setAttribute("aria-invalid", showErr ? "true" : "false");
    inp.classList.toggle("is-invalid", showErr);
    inp.classList.toggle("is-valid", Boolean(touched && !msg && inp.value.trim()));
  };

  // 1) LOGIN FORM
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.setAttribute("novalidate", "novalidate");
    const idInp = document.getElementById("loginEmail") || document.getElementById("loginIdentity") || loginForm.querySelector('input[type="text"], input[type="email"]');
    const pwInp = document.getElementById("loginPassword") || loginForm.querySelector('input[type="password"]');
    const subBtn = loginForm.querySelector('button[type="submit"]');
    if (subBtn) subBtn.disabled = false;

    const validateLogin = (forceShow = false) => {
      const idVal = (idInp?.value || "").trim();
      const pwVal = pwInp?.value || "";
      const idErr = idVal.length >= 3 ? "" : "Enter your email or username (min 3 characters)";
      const pwErr = pwVal.length >= 8 ? "" : "Password must be at least 8 characters";
      setHint(idInp, idErr, forceShow);
      setHint(pwInp, pwErr, forceShow);
      const firstErr = idErr ? { el: idInp, msg: idErr } : (pwErr ? { el: pwInp, msg: pwErr } : null);
      return firstErr;
    };

    [idInp, pwInp].forEach(el => {
      el?.addEventListener("input", () => { el.dataset.touched = "1"; validateLogin(false); });
      el?.addEventListener("blur",  () => { el.dataset.touched = "1"; validateLogin(false); });
    });

    loginForm.addEventListener("submit", (e) => {
      const err = validateLogin(true);
      if (err) {
        e.preventDefault();
        e.stopImmediatePropagation();
        err.el?.focus();
        toast.error(err.msg);
      }
    }, true);
  }

  // 2) REGISTER FORM (Matches RegisterRequest.java strictly)
  const regForm = document.getElementById("registerForm");
  if (regForm) {
    regForm.setAttribute("novalidate", "novalidate");
    const nameInp = document.getElementById("regName");
    const userInp = document.getElementById("regUsername");
    const emailInp = document.getElementById("regEmail");
    const passInp = document.getElementById("regPassword") || regForm.querySelector('input[type="password"]');
    const pinInp = document.getElementById("regPin");
    const curSel = document.getElementById("regCurrency");
    const otpBtn = document.getElementById("sendOtpBtn");
    const subBtn = regForm.querySelector('button[type="submit"]');
    if (subBtn) subBtn.disabled = false;
    if (otpBtn) otpBtn.disabled = false;

    const validateReg = (forceShow = false) => {
      const nErr = (nameInp?.value || "").trim().length >= 2 ? "" : "Enter your full name (min 2 characters)";
      const uErr = userRx.test((userInp?.value || "").trim()) ? "" : "Username must be 3–30 chars (letters, numbers, dots, or underscores)";
      const eErr = emailRx.test((emailInp?.value || "").trim()) ? "" : "Enter a valid email address";
      const pErr = (passInp?.value || "").length >= 8 ? "" : "Password must be at least 8 characters";
      const pinVal = (pinInp?.value || "").trim();
      const pinErr = (!pinVal || pinRx.test(pinVal)) ? "" : "Security PIN must be exactly 6 digits (or leave blank)";
      const curErr = /^[A-Za-z]{3}$/.test((curSel?.value || "INR").trim()) ? "" : "Select a valid 3-letter currency";

      setHint(nameInp, nErr, forceShow);
      setHint(userInp, uErr, forceShow);
      setHint(emailInp, eErr, forceShow);
      setHint(passInp, pErr, forceShow);
      setHint(pinInp, pinErr, forceShow);

      const checks = [
        { el: nameInp, msg: nErr },
        { el: userInp, msg: uErr },
        { el: emailInp, msg: eErr },
        { el: passInp, msg: pErr },
        { el: pinInp, msg: pinErr },
        { el: curSel, msg: curErr }
      ];
      return checks.find(c => c.msg) || null;
    };

    [nameInp, userInp, emailInp, passInp, pinInp, curSel].forEach(el => {
      el?.addEventListener("input", () => { el.dataset.touched = "1"; validateReg(false); });
      el?.addEventListener("change", () => { el.dataset.touched = "1"; validateReg(false); });
      el?.addEventListener("blur",  () => { el.dataset.touched = "1"; validateReg(false); });
    });

    otpBtn?.addEventListener("click", (e) => {
      const eErr = emailRx.test((emailInp?.value || "").trim()) ? "" : "Enter a valid email address before requesting OTP";
      if (eErr) {
        setHint(emailInp, eErr, true);
        emailInp?.focus();
        toast.error(eErr);
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    regForm.addEventListener("submit", (e) => {
      const err = validateReg(true);
      if (err) {
        e.preventDefault();
        e.stopImmediatePropagation();
        err.el?.focus();
        toast.error(err.msg);
      }
    }, true);
  }

  // 3) FORGOT / RESET PASSWORD FORM (Matches ResetPasswordRequest.java strictly)
  const resetForm = document.getElementById("resetForm") || document.querySelector("form#forgotForm") || (document.getElementById("stepReq") ? document.querySelector("form") : null);
  if (document.getElementById("stepReq") && resetForm) {
    resetForm.setAttribute("novalidate", "novalidate");
    const emailInp = document.getElementById("fpEmail") || document.getElementById("resetEmail") || resetForm.querySelector('input[type="email"]');
    const otpInp = document.getElementById("fpOtp") || document.getElementById("resetOtp");
    const pinInp = document.getElementById("fpPin") || document.getElementById("resetPin");
    const newPwInp = document.getElementById("fpNewPassword") || document.getElementById("resetNewPassword") || resetForm.querySelectorAll('input[type="password"]')[1] || resetForm.querySelector('input[type="password"]');
    const sendBtn = document.getElementById("sendResetOtpBtn") || document.getElementById("fpSendOtpBtn");
    const subBtn = resetForm.querySelector('button[type="submit"]');
    if (subBtn) subBtn.disabled = false;
    if (sendBtn) sendBtn.disabled = false;

    const validateReset = (forceShow = false) => {
      const eErr = emailRx.test((emailInp?.value || "").trim()) ? "" : "Enter a valid account email";
      const codeOk = (otpInp?.value || "").trim().length >= 4 || pinRx.test((pinInp?.value || "").trim());
      const codeErr = codeOk ? "" : "Enter your 6-digit Security PIN or email OTP";
      const pwErr = (newPwInp?.value || "").length >= 8 ? "" : "New password must be at least 8 characters";

      setHint(emailInp, eErr, forceShow);
      setHint(pinInp || otpInp, codeErr, forceShow);
      setHint(newPwInp, pwErr, forceShow);

      const checks = [
        { el: emailInp, msg: eErr },
        { el: pinInp || otpInp, msg: codeErr },
        { el: newPwInp, msg: pwErr }
      ];
      return checks.find(c => c.msg) || null;
    };

    [emailInp, otpInp, pinInp, newPwInp].forEach(el => {
      el?.addEventListener("input", () => { el.dataset.touched = "1"; validateReset(false); });
      el?.addEventListener("blur",  () => { el.dataset.touched = "1"; validateReset(false); });
    });

    resetForm.addEventListener("submit", (e) => {
      const err = validateReset(true);
      if (err) {
        e.preventDefault();
        e.stopImmediatePropagation();
        err.el?.focus();
        toast.error(err.msg);
      }
    }, true);
  }
})();


// v54: Query GET /api/auth/config so Email OTP fields hide cleanly when SMTP/Email is not configured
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


// v59: Live Username Availability Check (/api/users/check-username) & 1-Tap Suggestions (/api/users/suggest-usernames)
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

// v95: Passkey Password Recovery (/api/webauthn/recovery/options & /finish)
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
