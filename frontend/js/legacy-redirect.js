/* Legacy & Feature Mobile Auto-Redirect Check (executes early in <head>, strict ES3/ES5) */
(function () {
  "use strict";
  var href = String(window.location.href || "");
  var pathName = String((window.location && window.location.pathname) || "").toLowerCase();
  var search = String((window.location && window.location.search) || "");

  // Skip already-legacy or admin/OAuth utility pages
  if (/legacy-(mobile|login|register|forgot-password)\.html/i.test(pathName) ||
      /admin\.html|oauth2-callback\.html/i.test(pathName)) {
    return;
  }

  // Query overrides: ?legacy=1 forces lite edition; ?nomobile=1 or ?full=1 locks full edition
  if (/[?&]legacy=1(?:&|$)/.test(search)) {
    try { sessionStorage.removeItem("pref_nomobile"); } catch (e) {}
    try { localStorage.removeItem("pref_nomobile"); } catch (e) {}
  } else if (/[?&](?:nomobile|full)=1(?:&|$)/.test(search)) {
    try { sessionStorage.setItem("pref_nomobile", "1"); } catch (e) {}
    try { localStorage.setItem("pref_nomobile", "1"); } catch (e) {}
    return;
  } else {
    try {
      if (sessionStorage.getItem("pref_nomobile") === "1" ||
          localStorage.getItem("pref_nomobile") === "1") {
        return;
      }
    } catch (e) {}
  }

  var ua = String((navigator && navigator.userAgent) || "");
  var screenW = (window.screen && window.screen.width) || window.innerWidth || 1024;
  var screenH = (window.screen && window.screen.height) || window.innerHeight || 768;
  var minDimension = Math.min(screenW, screenH);
  var hasTouch = ("ontouchstart" in window) || ((navigator && navigator.maxTouchPoints) || 0) > 0;

  var isForcedLegacy = /[?&]legacy=1(?:&|$)/.test(search);

  // 1. Keypad / Feature phone platforms (KaiOS, JioPhone, Symbian, BlackBerry, Windows Phone, microbrowsers)
  var isFeaturePhoneUA =
    /Symbian|Series60|S60|Nokia|SymbOS|Asha/i.test(ua) ||
    /BlackBerry|BB10|PlayBook|RIM Tablet/i.test(ua) ||
    /Windows CE|Pocket PC|IEMobile|Windows Phone/i.test(ua) ||
    /webOS|PalmOS|Blazer/i.test(ua) ||
    /Bada|Tizen/i.test(ua) ||
    /MeeGo|Maemo/i.test(ua) ||
    /KaiOS|KAIOS|Jio|FeaturePhone/i.test(ua) ||
    /MAUI|MTK|MediaTek|BREW/i.test(ua) ||
    /Opera Mini|Opera Mobi|UCWEB|UCBrowser/i.test(ua) ||
    /NetFront|UP\.Browser|Openwave|Obigo|Teleca|SEMC-Browser/i.test(ua) ||
    /PlayStation Portable|PSP|PlayStation Vita|Nintendo 3DS|Nintendo DSi/i.test(ua);

  // 2. Legacy touch-display smartphones (iOS 1-12, Android 1-6, old WebKit/Chrome/Samsung browsers)
  var isLegacyTouchUA =
    /(?:iPhone OS|CPU iPhone OS|iPad.*OS|CPU OS)\s*(?:[1-9]|1[012])_/i.test(ua) ||
    /Android\s*[1-6](?:(?:\.[0-9]+)+|(?![0-9]))/i.test(ua) ||
    /AppleWebKit\/(?:4[0-9]{2}|52[0-9]|53[0-6])\b.*Mobile|Mobile.*AppleWebKit\/(?:4[0-9]{2}|52[0-9]|53[0-6])\b/i.test(ua) ||
    /Android.*Chrome\/(?:[1-5]?[0-9]|6[0-9])\./i.test(ua) ||
    /SamsungBrowser\/[1-8]\./i.test(ua);

  // 3. Capability & low-memory checks strictly scoped to mobile / touch UAs
  //    (never fires on modern desktop Chromium tested at 240x320)
  var isTouchMobile = (hasTouch && /Mobile|Android|iPhone|iPad|iPod/i.test(ua)) ||
    /Android|iPhone|iPad|iPod|Mobile|Handheld|MIDP|CLDC/i.test(ua);
  var lacksModernJS = (!window.fetch || !window.Promise || !window.Symbol || !document.querySelector);
  var lacksModernWebUI = lacksModernJS ||
    !window.AbortController ||
    !window.Intl ||
    !window.CSS ||
    !window.CSS.supports ||
    !window.CSS.supports("display", "grid") ||
    !window.CSS.supports("--et-v", "0");
  var isUltraLowRamTouch = isTouchMobile && typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 1;

  var isLegacy = isForcedLegacy ||
    isFeaturePhoneUA ||
    isLegacyTouchUA ||
    isUltraLowRamTouch ||
    (isTouchMobile && lacksModernWebUI) ||
    (lacksModernJS && minDimension <= 320);

  if (isLegacy) {
    var target = "legacy-mobile.html";
    if (/register\.html/i.test(pathName) || /register\.html/i.test(href)) {
      target = "legacy-register.html";
    } else if (/forgot-password\.html/i.test(pathName) || /forgot-password\.html/i.test(href)) {
      target = "legacy-forgot-password.html";
    }
    try {
      sessionStorage.setItem("et_legacy_mode", (isFeaturePhoneUA && !isLegacyTouchUA) ? "keypad" : "touch");
    } catch (e) {}
    window.location.replace(target);
  }
})();
