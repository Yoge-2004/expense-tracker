/**
 * @file legacy-auth.js
 * @description Shared ES3-compatible auth, softkey, and D-pad controller for
 * legacy-login.html, legacy-register.html, and legacy-forgot-password.html.
 */
(function () {
  var sessionApi = window.BrowserSession;
  var API = sessionApi && sessionApi.apiBaseUrl ? sessionApi.apiBaseUrl : "/api";

  function trimStr(str) {
    return String(str === null || str === undefined ? "" : str).replace(/^\s+|\s+$/g, "");
  }

  function hasClass(el, cls) {
    if (!el || !el.className) return false;
    return (" " + el.className + " ").indexOf(" " + cls + " ") !== -1;
  }

  function addClass(el, cls) {
    if (!el || hasClass(el, cls)) return;
    el.className = trimStr((el.className || "") + " " + cls);
  }

  function removeClass(el, cls) {
    if (!el || !el.className) return;
    el.className = trimStr(String(el.className).replace(new RegExp("\\b" + cls + "\\b", "g"), ""));
  }

  function setText(el, msg) {
    if (!el) return;
    if ("textContent" in el) el.textContent = msg;
    else el.innerText = msg;
  }

  function createXhr() {
    if (window.XMLHttpRequest) return new XMLHttpRequest();
    if (window.ActiveXObject) {
      try { return new ActiveXObject("Microsoft.XMLHTTP"); } catch (e) {}
    }
    return null;
  }

  // Theme Adaptation Engine (Dark by default, unless explicitly set to 'light')
  try {
    var storedTheme = localStorage.getItem("theme");
    document.documentElement.setAttribute("data-theme", storedTheme === "light" ? "light" : "dark");
  } catch (e) {}

  // Feature Mobile vs Legacy Touch-Display Platform Detection
  function syncFeatureMobileClass() {
    var hasTouch = "ontouchstart" in window || (navigator.maxTouchPoints || 0) > 0;
    var screenWidth = (window.screen && window.screen.width) || window.innerWidth || 1024;
    var minW = Math.min(window.innerWidth || 1024, screenWidth);
    var ua = navigator.userAgent || "";
    var isKeypadOS = /KaiOS|KAIOS|Jio|FeaturePhone|Nokia8110|Nokia2720|Symbian|Series60|S60|BlackBerry|IEMobile|Windows CE|Bada|BREW|Opera Mini|MAUI|MTK|MediaTek|NetFront|Openwave/i.test(ua);
    var isTouchMobile = /iPhone|iPad|iPod|Android|Windows Phone|BB10|PlayBook|webOS/i.test(ua) && !/KaiOS|KAIOS|Jio/i.test(ua);
    var isFeature = (isKeypadOS && !isTouchMobile) || (!isTouchMobile && !hasTouch && minW <= 320);
    var isLegacyTouch = !isFeature && (hasTouch || isTouchMobile);
    removeClass(document.body, "is-feature-device");
    removeClass(document.body, "is-legacy-touch");
    if (isFeature) addClass(document.body, "is-feature-device");
    else if (isLegacyTouch) addClass(document.body, "is-legacy-touch");
  }
  syncFeatureMobileClass();
  if (window.addEventListener) {
    window.addEventListener("resize", syncFeatureMobileClass, false);
  }

  function detectLegacyPlatform(ua) {
    var str = ua || navigator.userAgent || "";
    if (/(?:iPhone OS|CPU iPhone OS|iPad.*OS)\s*1_0/i.test(str) || /iPhone.*WebKit\/42/i.test(str)) return "iOS 1.0";
    if (/(?:iPhone OS|CPU iPhone OS)\s*([0-9._]+)/i.test(str)) return "iOS " + RegExp.$1.replace(/_/g, ".");
    if (/Android\s*1\.0/i.test(str) || /Android.*WebKit\/525/i.test(str)) return "Android 1.0";
    if (/Android\s*([0-9.]+)/i.test(str)) return "Android " + RegExp.$1;
    if (/Symbian|Series60|S60/i.test(str)) return "Symbian";
    if (/BlackBerry|BB10/i.test(str)) return "BlackBerry";
    if (/Windows Phone|IEMobile/i.test(str)) return "Windows Phone";
    if (/KaiOS|KAIOS/i.test(str)) return "KaiOS";
    if (/Opera Mini/i.test(str)) return "Opera Mini";
    return "Mobile Web";
  }

  var badgeEl = document.getElementById("deviceBadge");
  if (badgeEl) {
    setText(badgeEl, detectLegacyPlatform(navigator.userAgent));
  }

  function bindMessageHelper(errId, successId) {
    var errEl = document.getElementById(errId);
    var successEl = document.getElementById(successId);
    return function showMessage(msg, isError) {
      if (isError) {
        if (successEl) successEl.style.display = "none";
        if (errEl) {
          setText(errEl, msg);
          errEl.style.display = "block";
        }
      } else {
        if (errEl) errEl.style.display = "none";
        if (successEl) {
          setText(successEl, msg);
          successEl.style.display = "block";
        }
      }
    };
  }

  function wireKeypadAndSoftkeys(options) {
    var softLsk = document.getElementById("fpLsk");
    var softCsk = document.getElementById("fpCsk");
    var softRsk = document.getElementById("fpRsk");

    if (softLsk && options.lskHref) {
      softLsk.onclick = function () { window.location.href = options.lskHref; };
    }
    if (softCsk && options.onSubmit) {
      softCsk.onclick = options.onSubmit;
    }
    if (softRsk && options.rskHref) {
      softRsk.onclick = function () { window.location.href = options.rskHref; };
    }

    var focusableTags = ["input", "select", "button", "a"];
    var focusables = [];
    var i, j;
    for (i = 0; i < focusableTags.length; i++) {
      var found = document.getElementsByTagName(focusableTags[i]);
      for (j = 0; j < found.length; j++) {
        if (found[j].offsetWidth > 0 || found[j].offsetHeight > 0) {
          focusables.push(found[j]);
        }
      }
    }

    var focusIndex = -1;
    function setSpatialFocus(idx) {
      if (focusables.length === 0) return;
      if (idx < 0) idx = focusables.length - 1;
      if (idx >= focusables.length) idx = 0;
      focusIndex = idx;
      for (var k = 0; k < focusables.length; k++) {
        removeClass(focusables[k], "fp-focused");
      }
      var target = focusables[focusIndex];
      if (target) {
        addClass(target, "fp-focused");
        try { target.focus(); } catch (e) {}
      }
    }

    function handleKeydown(e) {
      var evt = e || window.event;
      var code = evt.keyCode || evt.which;
      var key = evt.key || "";

      if (key === "SoftLeft" || key === "F1" || code === 112 || code === 403) {
        if (options.lskHref) {
          if (evt.preventDefault) evt.preventDefault();
          window.location.href = options.lskHref;
          return;
        }
      }
      if (key === "SoftRight" || key === "F2" || code === 113 || code === 404) {
        if (options.rskHref) {
          if (evt.preventDefault) evt.preventDefault();
          window.location.href = options.rskHref;
          return;
        }
      }

      if (code === 13 && options.onSubmit) {
        if (evt.preventDefault) evt.preventDefault();
        options.onSubmit();
        return;
      }

      if (code === 38) {
        if (evt.preventDefault) evt.preventDefault();
        setSpatialFocus(focusIndex - 1);
        return;
      }
      if (code === 40) {
        if (evt.preventDefault) evt.preventDefault();
        setSpatialFocus(focusIndex + 1);
        return;
      }

      var active = document.activeElement;
      var inInput = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT");
      if (!inInput) {
        if (code === 49 && options.key1Href) {
          window.location.href = options.key1Href;
        } else if (code === 50 && options.key2Href) {
          window.location.href = options.key2Href;
        }
      }
    }

    if (document.addEventListener) {
      document.addEventListener("keydown", handleKeydown, false);
    } else {
      document.onkeydown = handleKeydown;
    }
  }

  function initLoginPage() {
    try {
      if (window.localStorage && window.localStorage.getItem("userId")) {
        window.location.href = "legacy-mobile.html";
        return;
      }
    } catch (e) {}

    var showMessage = bindMessageHelper("loginError", "loginSuccess");
    var emailInput = document.getElementById("loginEmail");
    var passInput = document.getElementById("loginPassword");
    var submitBtn = document.getElementById("btnSubmitLogin");
    var loginForm = document.getElementById("loginForm");
    if (loginForm) loginForm.onsubmit = function () { return false; };

    function doLogin() {
      var who = trimStr(emailInput ? emailInput.value : "");
      var pass = passInput ? passInput.value : "";
      if (!who || !pass) {
        showMessage("Please enter your email or username and password.", true);
        return;
      }

      showMessage("Authenticating with server...", false);
      if (submitBtn) submitBtn.disabled = true;

      var xhr = createXhr();
      if (!xhr) {
        showMessage("Browser does not support HTTP requests.", true);
        if (submitBtn) submitBtn.disabled = false;
        return;
      }

      xhr.open("POST", API + "/auth/login", true);
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.setRequestHeader("Accept", "application/json");
      if (sessionApi && sessionApi.configureXhr) {
        sessionApi.configureXhr(xhr, "POST", API + "/auth/login");
      }

      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (submitBtn) submitBtn.disabled = false;

        var data = null;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch (ex) {
          data = null;
        }

        if (xhr.status === 200 && data && data.userId) {
          if (sessionApi && sessionApi.storeProfile) sessionApi.storeProfile(data);
          showMessage("Signed in successfully! Redirecting to ledger...", false);
          setTimeout(function () {
            window.location.href = "legacy-mobile.html";
          }, 500);
        } else if (xhr.status === 401 || xhr.status === 400) {
          showMessage("Invalid email, username or password.", true);
        } else if (xhr.status === 429) {
          showMessage("Too many login attempts. Please wait a moment.", true);
        } else if (xhr.status === 0) {
          showMessage("Cannot connect to server. Check your network or try offline mode.", true);
        } else {
          showMessage("Sign-in failed (Error " + xhr.status + ").", true);
        }
      };

      try {
        xhr.send(JSON.stringify({ email: who, password: pass }));
      } catch (netErr) {
        if (submitBtn) submitBtn.disabled = false;
        showMessage("Network error: " + (netErr.message || "Failed to dispatch request"), true);
      }
    }

    if (submitBtn) submitBtn.onclick = doLogin;
    wireKeypadAndSoftkeys({
      lskHref: "legacy-register.html",
      rskHref: "legacy-forgot-password.html",
      key1Href: "legacy-register.html",
      key2Href: "legacy-forgot-password.html",
      onSubmit: doLogin
    });
  }

  function initRegisterPage() {
    var emailVerificationEnabled = false;
    var showMessage = bindMessageHelper("regError", "regSuccess");
    var nameInput = document.getElementById("regName");
    var userInput = document.getElementById("regUsername");
    var emailInput = document.getElementById("regEmail");
    var currSelect = document.getElementById("regCurrency");
    var passInput = document.getElementById("regPassword");
    var pinInput = document.getElementById("regPin");
    var otpGroup = document.getElementById("otpGroup");
    var otpInput = document.getElementById("regOtp");
    var sendOtpBtn = document.getElementById("btnSendOtp");
    var submitBtn = document.getElementById("btnSubmitRegister");
    var regForm = document.getElementById("registerForm");
    if (regForm) regForm.onsubmit = function () { return false; };

    var cfgXhr = createXhr();
    if (cfgXhr) {
      try {
        cfgXhr.open("GET", API + "/auth/config", true);
        if (sessionApi && sessionApi.configureXhr) {
          sessionApi.configureXhr(cfgXhr, "GET", API + "/auth/config");
        }
        cfgXhr.onreadystatechange = function () {
          if (cfgXhr.readyState === 4 && cfgXhr.status === 200) {
            try {
              var cfg = JSON.parse(cfgXhr.responseText);
              if (cfg && cfg.emailVerificationEnabled) {
                emailVerificationEnabled = true;
                if (otpGroup) removeClass(otpGroup, "is-hidden");
              }
            } catch (e) {}
          }
        };
        cfgXhr.send(null);
      } catch (e) {}
    }

    if (sendOtpBtn) {
      sendOtpBtn.onclick = function () {
        var email = trimStr(emailInput ? emailInput.value : "");
        var name = trimStr(nameInput ? nameInput.value : "");
        if (!email) {
          showMessage("Please enter your email address to receive an OTP code.", true);
          return;
        }
        showMessage("Sending verification code to " + email + "...", false);
        var xhr = createXhr();
        if (!xhr) return;
        xhr.open("POST", API + "/auth/signup/send-otp", true);
        if (sessionApi && sessionApi.configureXhr) {
          sessionApi.configureXhr(xhr, "POST", API + "/auth/signup/send-otp");
        }
        xhr.setRequestHeader("Content-Type", "application/json");
        xhr.onreadystatechange = function () {
          if (xhr.readyState === 4) {
            if (xhr.status === 200) {
              showMessage("Verification code sent! Check your inbox and enter the 6-digit code below.", false);
            } else {
              showMessage("Failed to send verification code (" + xhr.status + ").", true);
            }
          }
        };
        xhr.send(JSON.stringify({ email: email, name: name }));
      };
    }

    function doRegister() {
      var name = trimStr(nameInput ? nameInput.value : "");
      var username = trimStr(userInput ? userInput.value : "");
      var email = trimStr(emailInput ? emailInput.value : "");
      var currency = currSelect ? currSelect.value : "INR";
      var pass = passInput ? passInput.value : "";
      var pin = trimStr(pinInput ? pinInput.value : "");
      var otp = trimStr(otpInput ? otpInput.value : "");

      if (!name || !username || !email || !pass) {
        showMessage("Please fill in all required fields (Name, Username, Email, Password).", true);
        return;
      }
      if (pass.length < 6) {
        showMessage("Password must be at least 6 characters long.", true);
        return;
      }
      if (pin && !/^\d{6}$/.test(pin)) {
        showMessage("Security PIN must be exactly 6 digits.", true);
        return;
      }
      if (emailVerificationEnabled && !otp) {
        showMessage("Email verification is enabled. Please enter the 6-digit code.", true);
        return;
      }

      showMessage("Creating your account...", false);
      if (submitBtn) submitBtn.disabled = true;

      var xhr = createXhr();
      if (!xhr) {
        showMessage("Browser does not support HTTP requests.", true);
        if (submitBtn) submitBtn.disabled = false;
        return;
      }

      xhr.open("POST", API + "/auth/register", true);
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.setRequestHeader("Accept", "application/json");
      if (sessionApi && sessionApi.configureXhr) {
        sessionApi.configureXhr(xhr, "POST", API + "/auth/register");
      }

      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (submitBtn) submitBtn.disabled = false;

        var data = null;
        try {
          data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch (ex) {
          data = null;
        }

        if (xhr.status === 201 || xhr.status === 200) {
          showMessage("Account created successfully! Signing you in...", false);
          var loginXhr = createXhr();
          if (loginXhr) {
            loginXhr.open("POST", API + "/auth/login", true);
            loginXhr.setRequestHeader("Content-Type", "application/json");
            if (sessionApi && sessionApi.configureXhr) {
              sessionApi.configureXhr(loginXhr, "POST", API + "/auth/login");
            }
            loginXhr.onreadystatechange = function () {
              if (loginXhr.readyState === 4) {
                try {
                  var lData = JSON.parse(loginXhr.responseText);
                  if (lData && lData.userId) {
                    if (sessionApi && sessionApi.storeProfile) sessionApi.storeProfile(lData);
                    setTimeout(function () { window.location.href = "legacy-mobile.html"; }, 500);
                    return;
                  }
                } catch (e) {}
                window.location.href = "legacy-login.html";
              }
            };
            loginXhr.send(JSON.stringify({ email: email, password: pass }));
          } else {
            setTimeout(function () { window.location.href = "legacy-login.html"; }, 800);
          }
        } else if (xhr.status === 400) {
          var msg = "Validation failed. Email or username may already be in use.";
          if (data && data.message) msg = data.message;
          showMessage(msg, true);
        } else if (xhr.status === 401) {
          showMessage("Verification code is invalid or has expired.", true);
        } else if (xhr.status === 429) {
          showMessage("Too many registration attempts. Please wait.", true);
        } else {
          showMessage("Registration failed (Error " + xhr.status + ").", true);
        }
      };

      var payload = {
        name: name,
        username: username,
        email: email,
        password: pass,
        currency: currency
      };
      if (pin) payload.securityPin = pin;
      if (otp) payload.otp = otp;

      try {
        xhr.send(JSON.stringify(payload));
      } catch (netErr) {
        if (submitBtn) submitBtn.disabled = false;
        showMessage("Network error: " + (netErr.message || "Failed to dispatch request"), true);
      }
    }

    if (submitBtn) submitBtn.onclick = doRegister;
    wireKeypadAndSoftkeys({
      lskHref: "legacy-login.html",
      rskHref: "legacy-forgot-password.html",
      key1Href: "legacy-login.html",
      key2Href: "legacy-forgot-password.html",
      onSubmit: doRegister
    });
  }

  function initRecoveryPage() {
    var showMessage = bindMessageHelper("resetError", "resetSuccess");
    var emailInput = document.getElementById("resetEmail");
    var codeInput = document.getElementById("resetCode");
    var passInput = document.getElementById("resetNewPass");
    var confirmInput = document.getElementById("resetConfirmPass");
    var reqOtpBtn = document.getElementById("btnRequestOtp");
    var submitBtn = document.getElementById("btnSubmitReset");
    var forgotForm = document.getElementById("forgotForm");
    if (forgotForm) forgotForm.onsubmit = function () { return false; };

    if (reqOtpBtn) {
      reqOtpBtn.onclick = function () {
        var email = trimStr(emailInput ? emailInput.value : "");
        if (!email) {
          showMessage("Please enter your email to receive recovery instructions.", true);
          return;
        }
        showMessage("Dispatching password reset instructions to " + email + "...", false);
        var xhr = createXhr();
        if (!xhr) return;
        xhr.open("POST", API + "/auth/forgot-password", true);
        if (sessionApi && sessionApi.configureXhr) {
          sessionApi.configureXhr(xhr, "POST", API + "/auth/forgot-password");
        }
        xhr.setRequestHeader("Content-Type", "application/json");
        xhr.onreadystatechange = function () {
          if (xhr.readyState === 4) {
            if (xhr.status === 200) {
              showMessage("Instructions dispatched! If your account exists, enter the OTP or your Security PIN below.", false);
            } else {
              showMessage("Could not request reset code (Error " + xhr.status + ").", true);
            }
          }
        };
        xhr.send(JSON.stringify({ email: email }));
      };
    }

    function doResetPassword() {
      var email = trimStr(emailInput ? emailInput.value : "");
      var code = trimStr(codeInput ? codeInput.value : "");
      var newPass = passInput ? passInput.value : "";
      var confirmPass = confirmInput ? confirmInput.value : "";

      if (!email || !code || !newPass) {
        showMessage("Please fill in email, code/PIN, and your new password.", true);
        return;
      }
      if (newPass.length < 6) {
        showMessage("New password must be at least 6 characters long.", true);
        return;
      }
      if (newPass !== confirmPass) {
        showMessage("New passwords do not match. Please re-enter.", true);
        return;
      }

      showMessage("Updating your password...", false);
      if (submitBtn) submitBtn.disabled = true;

      var xhr = createXhr();
      if (!xhr) {
        showMessage("Browser does not support HTTP requests.", true);
        if (submitBtn) submitBtn.disabled = false;
        return;
      }

      xhr.open("PUT", API + "/auth/reset-password", true);
      if (sessionApi && sessionApi.configureXhr) {
        sessionApi.configureXhr(xhr, "PUT", API + "/auth/reset-password");
      }
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.setRequestHeader("Accept", "application/json");

      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) return;
        if (submitBtn) submitBtn.disabled = false;

        if (xhr.status === 200) {
          showMessage("Password updated successfully! Redirecting to sign in...", false);
          setTimeout(function () {
            window.location.href = "legacy-login.html";
          }, 1000);
        } else if (xhr.status === 401) {
          showMessage("Invalid, expired or already-used OTP code / Security PIN.", true);
        } else if (xhr.status === 429) {
          showMessage("Too many reset attempts. Please wait a moment.", true);
        } else {
          showMessage("Password reset failed (Error " + xhr.status + ").", true);
        }
      };

      var payload = { email: email, newPassword: newPass };
      if (/^\d{6}$/.test(code)) {
        payload.securityPin = code;
        payload.otp = code;
      } else {
        payload.token = code;
      }

      try {
        xhr.send(JSON.stringify(payload));
      } catch (netErr) {
        if (submitBtn) submitBtn.disabled = false;
        showMessage("Network error: " + (netErr.message || "Failed to dispatch request"), true);
      }
    }

    if (submitBtn) submitBtn.onclick = doResetPassword;
    wireKeypadAndSoftkeys({
      lskHref: "legacy-login.html",
      rskHref: "legacy-register.html",
      key1Href: "legacy-login.html",
      key2Href: "legacy-register.html",
      onSubmit: doResetPassword
    });
  }

  if (hasClass(document.body, "legacy-auth--login")) {
    initLoginPage();
  } else if (hasClass(document.body, "legacy-auth--register")) {
    initRegisterPage();
  } else if (hasClass(document.body, "legacy-auth--recovery")) {
    initRecoveryPage();
  }
})();
