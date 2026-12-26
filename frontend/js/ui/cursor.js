/**
 * @module ui/cursor
 * @description Lightweight Precision Cursor (v1.4.0 GPU-Friendly): strictly on-demand RAF (0% idle CPU/GPU), zero mix-blend-mode aura, zero infinite SVG spin, cached target checks. Auto-disables on touch/coarse pointers and prefers-reduced-motion.
 * @exports initLuxuryCursor
 */
export function initLuxuryCursor() {
  if (window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  if (document.getElementById("luxeCursorCore")) return;

  const style = document.createElement("style");
  style.id = "luxeCursorStyles";
  style.textContent = `
    body.custom-cursor, body.custom-cursor * { cursor: none !important; }

    .luxe-cursor-core {
      position: fixed; top: 0; left: 0; width: 8px; height: 8px;
      margin: -4px 0 0 -4px; pointer-events: none; z-index: 9999;
      transform: translate3d(-100px, -100px, 0);
      transition: opacity 0.18s ease;
    }
    .luxe-cursor-core-gem {
      width: 100%; height: 100%; border-radius: 2px;
      background: var(--c4, #d4ae6d);
      box-shadow: 0 0 8px rgba(var(--c4-rgb, 212,174,109), 0.7);
      transform: rotate(45deg);
      transition: transform 0.2s cubic-bezier(0.16,1,0.3,1), width 0.18s ease, height 0.18s ease, background 0.18s ease;
    }
    .luxe-cursor-core.is-pointer .luxe-cursor-core-gem {
      transform: rotate(135deg) scale(1.22);
      background: var(--c1, #4b9aab);
      box-shadow: 0 0 10px rgba(var(--c1-rgb, 75,154,171), 0.8);
    }
    .luxe-cursor-core.is-down .luxe-cursor-core-gem {
      transform: rotate(45deg) scale(0.65);
    }
    .luxe-cursor-core.is-text .luxe-cursor-core-gem {
      width: 2.5px; height: 20px; margin: -6px 0 0 2.5px;
      border-radius: 2px; transform: rotate(0deg);
      background: var(--c1, #4b9aab);
    }

    .luxe-cursor-reticle {
      position: fixed; top: 0; left: 0; width: 38px; height: 38px;
      margin: -19px 0 0 -19px; pointer-events: none; z-index: 9998;
      display: grid; place-items: center;
      transform: translate3d(-100px, -100px, 0);
      transition: width 0.22s cubic-bezier(0.16,1,0.3,1), height 0.22s cubic-bezier(0.16,1,0.3,1),
                  margin 0.22s cubic-bezier(0.16,1,0.3,1), opacity 0.18s ease;
    }
    .luxe-reticle-svg {
      position: absolute; inset: 0; width: 100%; height: 100%;
      transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.16,1,0.3,1);
    }
    .luxe-reticle-arc-1 { stroke: var(--c1, #4b9aab); stroke-width: 1.5; fill: none; stroke-linecap: round; }
    .luxe-reticle-arc-2 { stroke: var(--c4, #d4ae6d); stroke-width: 1.5; fill: none; stroke-linecap: round; }
    .luxe-reticle-tick  { stroke: var(--ink, #f3eee4); stroke-width: 1.2; opacity: 0.55; }

    .luxe-reticle-badge {
      position: relative; z-index: 2;
      padding: 0; border-radius: 999px;
      font-family: var(--font-mono, monospace); font-size: 0.54rem; font-weight: 700;
      letter-spacing: 0.1em; text-transform: uppercase;
      color: var(--ink, #f3eee4);
      opacity: 0; transform: scale(0.6);
      transition: opacity 0.18s ease, transform 0.2s cubic-bezier(0.16,1,0.3,1);
      white-space: nowrap;
    }

    .luxe-cursor-reticle.is-pointer {
      width: 48px; height: 48px; margin: -24px 0 0 -24px;
    }
    .luxe-cursor-reticle.is-pointer .luxe-reticle-svg {
      transform: rotate(45deg);
    }
    .luxe-cursor-reticle.has-label {
      width: 60px; height: 60px; margin: -30px 0 0 -30px;
    }
    .luxe-cursor-reticle.has-label .luxe-reticle-badge {
      opacity: 1; transform: scale(1);
      padding: 3px 8px;
      background: rgba(var(--c1-rgb, 75,154,171), 0.85);
      border: 1px solid rgba(var(--c1-rgb, 75,154,171), 0.9);
    }
    .luxe-cursor-reticle.is-drag {
      width: 68px; height: 68px; margin: -34px 0 0 -34px;
    }
    .luxe-cursor-reticle.is-drag .luxe-reticle-badge {
      opacity: 1; transform: scale(1);
      padding: 4px 10px;
      background: rgba(var(--c4-rgb, 212,174,109), 0.88);
      color: #0f1619;
      border: 1px solid var(--c4, #d4ae6d);
    }
    .luxe-cursor-reticle.is-text { opacity: 0.16; width: 24px; height: 24px; margin: -12px 0 0 -12px; }
    .luxe-cursor-reticle.is-down .luxe-reticle-svg { transform: scale(0.82); }
    .luxe-cursor-hidden { opacity: 0 !important; }
  `;
  document.head.appendChild(style);

  const core = document.createElement("div");
  core.id = "luxeCursorCore";
  core.className = "luxe-cursor-core luxe-cursor-hidden";
  core.innerHTML = `<div class="luxe-cursor-core-gem"></div>`;

  const reticle = document.createElement("div");
  reticle.id = "luxeCursorReticle";
  reticle.className = "luxe-cursor-reticle luxe-cursor-hidden";
  reticle.innerHTML = `
    <svg class="luxe-reticle-svg" viewBox="0 0 48 48" aria-hidden="true">
      <path class="luxe-reticle-arc-1" d="M 10 14 A 18 18 0 0 1 38 14" />
      <path class="luxe-reticle-arc-2" d="M 38 34 A 18 18 0 0 1 10 34" />
      <line class="luxe-reticle-tick" x1="24" y1="2" x2="24" y2="6" />
      <line class="luxe-reticle-tick" x1="24" y1="42" x2="24" y2="46" />
      <line class="luxe-reticle-tick" x1="2" y1="24" x2="6" y2="24" />
      <line class="luxe-reticle-tick" x1="42" y1="24" x2="46" y2="24" />
    </svg>
    <span class="luxe-reticle-badge" id="luxeReticleBadge"></span>
  `;

  document.body.append(core, reticle);
  document.body.classList.add("custom-cursor");

  const badge = reticle.querySelector("#luxeReticleBadge");

  let mx = -200, my = -200;
  let rx = -200, ry = -200;
  let visible = false;
  let rafId = 0;
  let lastTarget = null;
  let pendingTarget = null;

  const setHidden = (hide) => {
    core.classList.toggle("luxe-cursor-hidden", hide);
    reticle.classList.toggle("luxe-cursor-hidden", hide);
  };

  function inspectTarget(t) {
    if (!t || t === lastTarget || !(t instanceof Element)) return;
    lastTarget = t;
    const isText  = Boolean(t.closest("input[type='text'],input[type='email'],input[type='password'],input[type='search'],input[type='number'],input[type='url'],textarea"));
    const isRange = !isText && Boolean(t.closest("input[type='range']"));
    const isDrag  = !isText && Boolean(t.closest("#ringCanvas, #spatialCanvas, #cashflow3dCanvas"));
    const isAdd   = !isText && !isDrag && Boolean(t.closest("[data-new-expense], [data-open-modal='incomeModal']"));
    const isPtr   = !isText && !isDrag && Boolean(t.closest("a, button, select, label, .tx-row, .preset-btn, .cselect-trigger, .cnum-btn, .slicer-pill, .tab-btn, [role='button']"));

    let label = "";
    if (isDrag) label = "360°";
    else if (isRange) label = "SLIDE";
    else if (isAdd) label = "ADD";

    core.classList.toggle("is-text", isText);
    core.classList.toggle("is-pointer", isPtr || isRange || isAdd);
    reticle.classList.toggle("is-text", isText);
    reticle.classList.toggle("is-drag", isDrag);
    reticle.classList.toggle("is-pointer", isPtr || isRange || isAdd);
    reticle.classList.toggle("has-label", Boolean(label) && !isDrag);
    if (badge && badge.textContent !== label) badge.textContent = label;
  }

  function tick() {
    rafId = 0;
    if (!visible || document.hidden) return;

    if (pendingTarget) {
      inspectTarget(pendingTarget);
      pendingTarget = null;
    }

    const vx = mx - rx;
    const vy = my - ry;
    rx += vx * 0.24;
    ry += vy * 0.24;

    if (Math.abs(mx - rx) < 0.35 && Math.abs(my - ry) < 0.35) {
      rx = mx;
      ry = my;
      reticle.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
      return; // Sleep! 0% idle CPU/GPU when pointer is stationary
    }

    reticle.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
    rafId = requestAnimationFrame(tick);
  }

  window.addEventListener("pointermove", (e) => {
    mx = e.clientX;
    my = e.clientY;
    pendingTarget = e.target;
    if (!visible) {
      visible = true;
      rx = mx;
      ry = my;
      setHidden(false);
    }
    core.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
    if (!rafId) rafId = requestAnimationFrame(tick);
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    visible = false;
    lastTarget = null;
    pendingTarget = null;
    setHidden(true);
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  });

  window.addEventListener("pointerdown", () => {
    core.classList.add("is-down");
    reticle.classList.add("is-down");
  }, { passive: true });

  window.addEventListener("pointerup", () => {
    core.classList.remove("is-down");
    reticle.classList.remove("is-down");
  }, { passive: true });
}
