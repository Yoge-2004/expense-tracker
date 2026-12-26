/**
 * @module pages/auth-validation
 * @description Non-blocking inline and submit-capture validation matching Spring Boot
 * login, registration, and password reset DTO constraints.
 */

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
const userRx = /^[a-zA-Z0-9._]{3,30}$/;
const pinRx = /^\d{6}$/;

function setHint(inp, msg, forceShow = false) {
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
}

/**
 * Attaches non-blocking inline and submit-capture validation to login, register, and reset forms.
 * @param {{ toast: { error: (msg: string) => void } }} deps
 */
export function initStrictAuthValidation({ toast }) {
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
      return idErr ? { el: idInp, msg: idErr } : (pwErr ? { el: pwInp, msg: pwErr } : null);
    };

    [idInp, pwInp].forEach(el => {
      el?.addEventListener("input", () => { el.dataset.touched = "1"; validateLogin(false); });
      el?.addEventListener("blur", () => { el.dataset.touched = "1"; validateLogin(false); });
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
        { el: curSel, msg: curErr },
      ];
      return checks.find(c => c.msg) || null;
    };

    [nameInp, userInp, emailInp, passInp, pinInp, curSel].forEach(el => {
      el?.addEventListener("input", () => { el.dataset.touched = "1"; validateReg(false); });
      el?.addEventListener("change", () => { el.dataset.touched = "1"; validateReg(false); });
      el?.addEventListener("blur", () => { el.dataset.touched = "1"; validateReg(false); });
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
        { el: newPwInp, msg: pwErr },
      ];
      return checks.find(c => c.msg) || null;
    };

    [emailInp, otpInp, pinInp, newPwInp].forEach(el => {
      el?.addEventListener("input", () => { el.dataset.touched = "1"; validateReset(false); });
      el?.addEventListener("blur", () => { el.dataset.touched = "1"; validateReset(false); });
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
}
