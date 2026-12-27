/**
 * @module features/dashboard-chrome-plugin
 * @description Workspace navigation tabs/rail, mobile drawer, dropdown menus, and stealth toggle
 * (delegates sound FX, shortcuts, spatial inspect, and motion hooks to dashboard-chrome-interactions.js).
 */
import { initDashboardChromeInteractions } from "./dashboard-chrome-interactions.js";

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

  const { syncSoundControls } = initDashboardChromeInteractions({
    bus,
    modal,
    toast,
    soundFx,
    getOpenNewExpense,
  });

  return { toggleStealth, applyNavGroup, syncSoundControls };
}
