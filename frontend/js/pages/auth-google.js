/**
 * @module pages/auth-google
 * @description Google Identity Services (GSI) pre-warming, FedCM prompt handling,
 * responsive fallback button rendering, and OAuth credential verification for auth-page.
 */

async function loadGoogleGsiScript() {
  if (window.google?.accounts?.id) return;
  await new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error("Could not load Google Sign-In SDK"));
    document.head.appendChild(s);
  });
}

/**
 * Wires Google Sign-In pre-warming, click handling, fallback GSI button rendering, and theme re-sync.
 * @param {{ auth: object, toast: object, shouldRememberLogin: () => boolean, setBtnBusy: Function }} deps
 */
export function initGoogleAuth({ auth, toast, shouldRememberLogin, setBtnBusy }) {
  let gsiResizeTimer = 0;
  let googleReadyPromise = null;
  let googleInitializedClientId = "";
  let googleInitializedApi = null;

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
        clearTimeout(gsiResizeTimer);
        gsiResizeTimer = setTimeout(() => {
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
    if (googleReadyPromise) return googleReadyPromise;
    googleReadyPromise = Promise.all([
      auth.getConfig().catch(() => null),
      loadGoogleGsiScript().catch(() => null),
    ]).then(([cfg]) => {
      const clientId = cfg?.googleClientId || cfg?.googleOAuthClientId || "";
      if (clientId && window.google?.accounts?.id && (googleInitializedClientId !== clientId || googleInitializedApi !== window.google.accounts.id)) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleGoogleCredential,
          use_fedcm_for_prompt: true,
        });
        googleInitializedClientId = clientId;
        googleInitializedApi = window.google.accounts.id;
      }
      return clientId;
    }).catch(() => {
      googleReadyPromise = null;
      return "";
    });
    return googleReadyPromise;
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
        googleReadyPromise = null;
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
      if (googleInitializedClientId !== clientId || googleInitializedApi !== window.google.accounts.id) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleGoogleCredential,
          use_fedcm_for_prompt: true,
        });
        googleInitializedClientId = clientId;
        googleInitializedApi = window.google.accounts.id;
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
}
