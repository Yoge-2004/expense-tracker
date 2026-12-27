/**
 * @module features/dashboard-chrome-interactions
 * @description Sound FX controls, global keyboard shortcuts, spatial 3D inspect mode,
 * quick-scroll buttons, and tab/month transition motion hooks for dashboard-chrome-plugin.js.
 */

export function initDashboardChromeInteractions({
  bus,
  modal,
  toast,
  soundFx,
  getOpenNewExpense,
}) {
  function syncSoundControls() {
    const pref = document.getElementById("prefSoundFx");
    if (pref) pref.checked = soundFx.enabled;
    const btn = document.getElementById("soundToggleBtn");
    if (btn) {
      btn.style.opacity = soundFx.enabled ? "1" : "0.52";
      btn.setAttribute("aria-pressed", soundFx.enabled ? "true" : "false");
      btn.title = soundFx.enabled ? "Sound FX On (Alt+M to mute)" : "Sound FX Muted (Alt+M to unmute)";
    }
  }
  syncSoundControls();

  document.getElementById("prefSoundFx")?.addEventListener("change", (e) => {
    const on = soundFx.setEnabled(e.target.checked);
    if (on) soundFx.notify();
    syncSoundControls();
    toast.show(on ? "Alert & Sound FX enabled" : "Alert & Sound FX muted");
  });
  document.getElementById("soundToggleBtn")?.addEventListener("click", () => {
    const on = soundFx.toggle();
    syncSoundControls();
    toast.show(on ? "Tactile Sound FX enabled" : "Tactile Sound FX muted");
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest(".nav-btn, .slicer-pill, .leg-btn, .preset-btn, #calcKeys button")) soundFx.click();
  });
  document.addEventListener("keydown", (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
    if (e.altKey && e.key.toLowerCase() === "m") {
      e.preventDefault();
      const on = soundFx.toggle();
      syncSoundControls();
      toast.show(on ? "Sound FX enabled" : "Sound FX muted");
    } else if (!typing && e.key === "?") {
      e.preventDefault();
      modal.open("shortcutsModal");
    } else if (!typing && e.key.toLowerCase() === "n" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      getOpenNewExpense()?.();
    }
  });

  // Scroll Up / Down Quick-Jump Arrows & Tab Panel Glide
  document.getElementById("scrollTopBtn")?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  document.getElementById("scrollBottomBtn")?.addEventListener("click", () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }));
  document.addEventListener("click", (e) => {
    const tab = e.target.closest(".tab-btn, [data-ledger-tab], [data-plan-tab], [data-ml-mode]");
    if (!tab) return;
    const host = tab.closest(".card, section");
    if (!host) return;
    requestAnimationFrame(() => {
      host.querySelectorAll(".tab-pane:not([hidden]), .ledger-list, .plan-grid, #mlResultBox").forEach((pane) => {
        pane.classList.remove("tab-panel-enter");
        requestAnimationFrame(() => pane.classList.add("tab-panel-enter"));
      });
    });
  });

  // Spatial 3D Vault Inspect Mode
  const setSpatialInspect = (on) => {
    document.body.classList.toggle("spatial-inspect", on);
    document.body.classList.toggle("spatial-interactive", on);
    document.getElementById("spatialInspectBtn")?.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) bus.emit("spatial:burst");
  };
  document.getElementById("spatialInspectBtn")?.addEventListener("click", () => {
    setSpatialInspect(!document.body.classList.contains("spatial-inspect"));
  });
  document.getElementById("exitSpatialBtn")?.addEventListener("click", () => setSpatialInspect(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented && document.body.classList.contains("spatial-inspect") && !document.querySelector("dialog[open]")) {
      setSpatialInspect(false);
    }
    if (e.altKey && e.key.toLowerCase() === "v") {
      e.preventDefault();
      setSpatialInspect(!document.body.classList.contains("spatial-inspect"));
    }
  });

  // Directional Money Flow Month Transitions + What-If Gain Pulse
  document.getElementById("mfPrev")?.addEventListener("click", () => {
    const b = document.getElementById("mfBody");
    if (!b) return;
    b.classList.remove("mf-slide-next", "mf-slide-prev");
    requestAnimationFrame(() => b.classList.add("mf-slide-prev"));
  });
  document.getElementById("mfNext")?.addEventListener("click", () => {
    const b = document.getElementById("mfBody");
    if (!b) return;
    b.classList.remove("mf-slide-next", "mf-slide-prev");
    requestAnimationFrame(() => b.classList.add("mf-slide-next"));
  });
  ["whatIfTrim", "whatIfBoost"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", () => {
      ["whatIfMonthlyGain", "whatIfYearlyGain"].forEach((bid) => {
        const el = document.getElementById(bid);
        if (!el) return;
        el.classList.remove("badge-pulse-pop");
        requestAnimationFrame(() => el.classList.add("badge-pulse-pop"));
      });
    });
  });

  return { syncSoundControls };
}
