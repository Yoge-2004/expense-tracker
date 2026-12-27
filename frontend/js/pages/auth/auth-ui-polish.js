/**
 * @module pages/auth-ui-polish
 * @description Auth form UX helpers: busy button spinners, password reveal + strength meter,
 * OTP resend countdown, server email-OTP config sync, and live username suggestions.
 * @exports setBtnBusy
 * @exports initAuthPolish
 * @exports initAuthEmailConfig
 * @exports initUsernameAssist
 */
import { buildApiUrl } from "../../core/api-config.js";
import { esc } from "../../core/formatters.js";

const EYE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';

export function ensureSpinnerKeyframes() {
  if (!document.getElementById("authSpinnerKeyframes")) {
    const st = document.createElement("style");
    st.id = "authSpinnerKeyframes";
    st.textContent = "@keyframes authBtnSpin{to{transform:rotate(360deg)}}";
    document.head.appendChild(st);
  }
}

export function setBtnBusy(btn, busy, label) {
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

export function initAuthPolish() {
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
    btn.innerHTML = EYE_SVG;
    btn.addEventListener("click", () => {
      const show = inp.type === "password";
      inp.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", show ? "true" : "false");
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.innerHTML = show ? EYE_OFF_SVG : EYE_SVG;
    });
    wrap.appendChild(btn);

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
}

export async function initAuthEmailConfig() {
  if (!document.getElementById("registerForm") && !document.getElementById("stepReq")) return;
  try {
    const res = await fetch(buildApiUrl("/api/auth/config"), { credentials: "same-origin" });
    if (!res.ok) return;
    const cfg = await res.json();
    const enabled = Boolean(cfg?.emailVerificationEnabled);
    window.__EMAIL_OTP_ENABLED__ = enabled;

    if (!enabled) {
      const sendOtp = document.getElementById("sendOtpBtn");
      if (sendOtp) sendOtp.style.display = "none";
      const regOtpField = document.getElementById("regOtp")?.closest(".field");
      if (regOtpField) regOtpField.style.display = "none";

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
}

export function initUsernameAssist() {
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
}
