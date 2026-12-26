/**
 * @module features/dashboard-chrome-plugin
 * @description Workspace navigation tabs/rail, mobile drawer, dropdown menus, stealth toggle,
 * sound FX controls, global keyboard shortcuts, spatial inspect mode, and UI motion hooks.
 */

export function initDashboardChrome({
  bus,
  theme,
  modal,
  toast,
  soundFx,
  ring3D,
  charts,
  getOpenNewExpense,
}) {
  const glider = document.getElementById("navGlider");

  function applyNavGroup(g = "overview") {
    const activeRailBtn = document.querySelector(`#railNav [data-nav-group="${g}"]`);
    const idx = Number(activeRailBtn?.dataset.idx || 0);
    if (glider) glider.style.transform = `translateY(${idx * 44}px)`;
    document.querySelectorAll("#railNav [data-nav-group]").forEach(b => b.classList.toggle("active", b.dataset.navGroup === g));
    document.querySelectorAll("#workspaceTabs [data-nav-group]").forEach(b => {
      const on = b.dataset.navGroup === g;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.setAttribute("tabindex", on ? "0" : "-1");
    });
    let visIdx = 0;
    document.querySelectorAll("[data-group]").forEach(sec => {
      const show = (g === "all" || sec.dataset.group === g);
      sec.style.display = show ? "" : "none";
      if (show) {
        sec.classList.remove("section-glide-in");
        sec.style.animationDelay = `${Math.min(visIdx * 55, 240)}ms`;
        requestAnimationFrame(() => sec.classList.add("section-glide-in"));
        sec.classList.add("is-revealed");
        sec.querySelectorAll(".reveal-ready").forEach(c => c.classList.add("is-revealed"));
        visIdx++;
      }
    });
    if (g === "all" || g === "overview") setTimeout(() => ring3D.resize(), 60);
    if (g === "all" || g === "analytics") {
      charts.refreshIfDirty?.();
      setTimeout(() => window.dispatchEvent(new Event("resize")), 60);
    }
  }

  function switchNavGroupSmooth(group) {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (!reduced && !document.hidden && typeof document.startViewTransition === "function") {
      try {
        const vt = document.startViewTransition(() => applyNavGroup(group));
        vt?.ready?.catch(() => {});
        vt?.finished?.catch(() => {});
      } catch {
        applyNavGroup(group);
      }
    } else {
      applyNavGroup(group);
    }
  }

  document.getElementById("railNav")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-nav-group]");
    if (btn) switchNavGroupSmooth(btn.dataset.navGroup);
  });
  document.getElementById("workspaceTabs")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-nav-group]");
    if (btn) switchNavGroupSmooth(btn.dataset.navGroup);
  });
  document.getElementById("workspaceTabs")?.addEventListener("keydown", (e) => {
    const tabs = Array.from(e.currentTarget.querySelectorAll('[role="tab"]'));
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0) return;
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabs.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      tabs[nextIdx].focus();
      switchNavGroupSmooth(tabs[nextIdx].dataset.navGroup);
    }
  });
  applyNavGroup("overview");

  // Stealth & Light/Dark Toggle
  function toggleStealth() {
    const on = document.body.classList.toggle("stealth-mode");
    document.querySelectorAll("[data-toggle-stealth]").forEach(b => b.setAttribute("aria-pressed", on ? "true" : "false"));
    toast.show(on ? "Stealth Mode enabled (hover amounts to peek)" : "Stealth Mode disabled");
  }
  document.querySelectorAll("[data-toggle-stealth]").forEach(b => b.addEventListener("click", toggleStealth));
  document.querySelectorAll("[data-toggle-theme]").forEach(b => b.addEventListener("click", () => theme.toggleMode()));

  // Mobile Drawer & Menus
  const drawer = document.getElementById("mobileDrawer");
  const scrim = document.getElementById("drawerScrim");
  const openDrawerBtn = document.getElementById("openDrawerBtn");
  const appShell = document.querySelector(".app-shell");
  const setDrawer = (open) => {
    drawer?.classList.toggle("open", open);
    scrim?.classList.toggle("open", open);
    if (drawer) {
      drawer.setAttribute("aria-hidden", open ? "false" : "true");
      if (open) {
        drawer.removeAttribute("inert");
        appShell?.setAttribute("inert", "");
        drawer.querySelector("button,a")?.focus();
      } else {
        drawer.setAttribute("inert", "");
        if (!document.querySelector("dialog[open]")) {
          appShell?.removeAttribute("inert");
          openDrawerBtn?.focus();
        }
      }
    }
  };
  openDrawerBtn?.addEventListener("click", () => setDrawer(true));
  document.getElementById("closeDrawerBtn")?.addEventListener("click", () => setDrawer(false));
  scrim?.addEventListener("click", () => setDrawer(false));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !e.defaultPrevented && drawer?.classList.contains("open") && !document.querySelector("dialog[open]")) {
      setDrawer(false);
    }
  });

  const syncMenuExpanded = () => {
    document.querySelectorAll("[data-toggle-menu]").forEach(btn => {
      const panel = document.getElementById(btn.dataset.toggleMenu);
      btn.setAttribute("aria-expanded", panel?.classList.contains("open") ? "true" : "false");
    });
  };
  document.addEventListener("click", (e) => {
    const toggle = e.target.closest("[data-toggle-menu]");
    if (toggle) {
      const id = toggle.dataset.toggleMenu;
      document.querySelectorAll(".menu-panel").forEach(p => {
        const shouldOpen = p.id === id && !p.classList.contains("open");
        p.classList.toggle("open", shouldOpen);
        if (shouldOpen) {
          p.style.left = "";
          p.style.right = "0";
          const r = p.getBoundingClientRect();
          if (r.left < 10) {
            p.style.right = "auto";
            p.style.left = `${Math.max(-toggle.getBoundingClientRect().left + 10, 0)}px`;
          } else if (r.right > window.innerWidth - 10) {
            p.style.left = "auto";
            p.style.right = "0";
          }
        }
      });
      syncMenuExpanded();
      return;
    }
    if (!e.target.closest(".menu-wrap")) {
      document.querySelectorAll(".menu-panel.open").forEach(p => p.classList.remove("open"));
      syncMenuExpanded();
    }
  });

  // Sound FX controls & global keyboard shortcuts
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

  return { toggleStealth, applyNavGroup, syncSoundControls };
}
