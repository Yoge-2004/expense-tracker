/**
 * @module ui/floating-dock
 * @description macOS-Style Zero-Click Magnification Glass Dock (v69) Floats cleanly above the living liquid horizon on desktop dashboards. Icons spring-magnify smoothly on pointer glide with zero clicks required.
 * @exports initFloatingDock
 */
export function initFloatingDock() {
  if (document.getElementById("floatingDock") || !document.querySelector(".app-shell")) return;

  const style = document.createElement("style");
  style.textContent = `
    #floatingDock {
      position: fixed;
      bottom: 18px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 48;
      display: flex;
      align-items: flex-end;
      gap: 7px;
      padding: 8px 12px;
      border-radius: 22px;
      background: color-mix(in srgb, var(--surface, #11181c) 74%, transparent);
      backdrop-filter: blur(22px) saturate(160%);
      -webkit-backdrop-filter: blur(22px) saturate(160%);
      border: 1px solid rgba(212, 174, 109, 0.26);
      box-shadow: 0 20px 50px -12px rgba(0,0,0,0.68), inset 0 1px 0 rgba(255,255,255,0.12);
    }
    .fdock-btn {
      position: relative;
      width: 42px;
      height: 42px;
      border-radius: 14px;
      border: 1px solid rgba(255,255,255,0.08);
      background: color-mix(in srgb, var(--surface-2, #182328) 82%, transparent);
      color: var(--ink, #f3eee4);
      display: grid;
      place-items: center;
      cursor: pointer;
      transform-origin: bottom center;
      transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.2s ease, background-color 0.2s ease;
      will-change: transform;
    }
    .fdock-btn:hover, .fdock-btn.active {
      border-color: rgba(212, 174, 109, 0.62);
      background: color-mix(in srgb, var(--c1, #4b9aab) 24%, var(--surface-2, #182328));
    }
    .fdock-btn.fdock-accent {
      background: linear-gradient(135deg, var(--c4, #d4ae6d), var(--c1, #4b9aab));
      color: #0e1417;
      border-color: rgba(255,255,255,0.38);
    }
    .fdock-btn::after {
      content: attr(data-tip);
      position: absolute;
      bottom: calc(100% + 10px);
      left: 50%;
      transform: translateX(-50%) translateY(4px) scale(0.92);
      padding: 4px 9px;
      border-radius: 8px;
      background: rgba(12, 18, 22, 0.94);
      color: #f4eee4;
      border: 1px solid rgba(212, 174, 109, 0.35);
      font-size: 0.7rem;
      font-weight: 600;
      white-space: nowrap;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.16s ease, transform 0.16s ease;
    }
    .fdock-btn:hover::after {
      opacity: 1;
      transform: translateX(-50%) translateY(0) scale(1);
    }
    .fdock-sep {
      width: 1px;
      height: 26px;
      align-self: center;
      background: rgba(255,255,255,0.14);
      margin: 0 2px;
    }
    @media (min-width: 901px) {
      .main-area .shell { padding-bottom: 112px; }
    }
    @media (max-width: 900px) {
      #floatingDock { display: none; }
    }
  `;
  document.head.appendChild(style);

  const dock = document.createElement("nav");
  dock.id = "floatingDock";
  dock.setAttribute("aria-label", "Quick Spatial Dock");
  dock.innerHTML = `
    <button type="button" class="fdock-btn active" data-dock-nav="all" data-tip="All Sections" aria-label="All Sections">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
    </button>
    <button type="button" class="fdock-btn" data-dock-nav="overview" data-tip="Overview & Ledger" aria-label="Overview">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>
    </button>
    <button type="button" class="fdock-btn" data-dock-nav="analytics" data-tip="Analytics & ML" aria-label="Analytics">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>
    </button>
    <button type="button" class="fdock-btn" data-dock-nav="planning" data-tip="Budgets & Goals" aria-label="Planning">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
    </button>
    <span class="fdock-sep" aria-hidden="true"></span>
    <button type="button" class="fdock-btn fdock-accent" data-new-expense data-tip="+ Record Expense" aria-label="Record Expense">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
    </button>
    <button type="button" class="fdock-btn" data-open-modal="incomeModal" data-tip="+ Record Income" aria-label="Record Income">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
    </button>
    <button type="button" class="fdock-btn" data-open-modal="reportModal" data-tip="Reports & Exports" aria-label="Reports">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
    </button>
    <button type="button" class="fdock-btn" data-open-modal="studioModal" data-tip="Theme & Wallpaper" aria-label="Theme Studio">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>
    </button>
    <button type="button" class="fdock-btn" data-open-modal="helpModal" data-tip="Help & Contact" aria-label="Help">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
    </button>
  `;
  document.body.appendChild(dock);

  const btns = Array.from(dock.querySelectorAll(".fdock-btn"));

  // Zero-click macOS Gaussian magnification curve on pointer glide
  let raf = 0, lastX = 0;
  let btnCenters = [];
  const cacheCenters = () => {
    btnCenters = btns.map((b) => {
      const r = b.getBoundingClientRect();
      return r.left + r.width * 0.5;
    });
  };
  dock.addEventListener("pointerenter", cacheCenters, { passive: true });
  window.addEventListener("resize", cacheCenters, { passive: true });
  dock.addEventListener("pointermove", (e) => {
    lastX = e.clientX;
    if (!btnCenters.length) cacheCenters();
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const radius = 128;
      btns.forEach((b, i) => {
        const cx = btnCenters[i] ?? 0;
        const dist = Math.abs(lastX - cx);
        if (dist < radius) {
          const t = Math.cos((dist / radius) * (Math.PI * 0.5));
          const scale = 1 + 0.42 * t * t;
          const lift = -10 * t * t;
          b.style.transform = `translateY(${lift.toFixed(1)}px) scale(${scale.toFixed(3)})`;
        } else {
          b.style.transform = "";
        }
      });
    });
  }, { passive: true });

  dock.addEventListener("pointerleave", () => {
    btns.forEach((b) => { b.style.transform = ""; });
  }, { passive: true });

  // Sync dock nav clicks with left rail navigation
  dock.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-dock-nav]");
    if (!nav) return;
    const grp = nav.dataset.dockNav;
    const railBtn = document.querySelector(`#railNav [data-nav-group="${grp}"]`);
    if (railBtn) railBtn.click();
    dock.querySelectorAll("[data-dock-nav]").forEach((x) => x.classList.toggle("active", x === nav));
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}
