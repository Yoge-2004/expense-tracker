/* ==========================================================================
   ui/cursor.js — Bespoke Kinetic Precision Cursor, Spotlight Aura & Silk Trail
   GPU-composited translate3d, pre-allocated trail pool, velocity stretch,
   rotating SVG dual-arc reticle, contextual micro-labels & magnetic buttons.
   Auto-disables on touch/coarse pointers and prefers-reduced-motion.
   ========================================================================== */
export function initLuxuryCursor() {
  if (window.matchMedia("(pointer: coarse)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  if (document.getElementById("luxeCursorCore")) return;

  const style = document.createElement("style");
  style.id = "luxeCursorStyles";
  style.textContent = `
    body.custom-cursor, body.custom-cursor * { cursor: none !important; }

    .luxe-cursor-aura {
      position: fixed; top: 0; left: 0; width: 260px; height: 260px;
      margin: -130px 0 0 -130px; border-radius: 50%; pointer-events: none; z-index: 1;
      background: radial-gradient(circle, rgba(var(--c1-rgb, 75,154,171), 0.14) 0%, rgba(var(--c4-rgb, 212,174,109), 0.06) 42%, transparent 72%);
      transform: translate3d(-400px, -400px, 0);
      will-change: transform, opacity;
      transition: opacity 0.35s ease;
      mix-blend-mode: screen;
    }
    [data-theme="light"] .luxe-cursor-aura {
      mix-blend-mode: multiply;
      background: radial-gradient(circle, rgba(var(--c1-rgb, 42,111,127), 0.1) 0%, rgba(var(--c4-rgb, 181,140,71), 0.05) 45%, transparent 72%);
    }

    .luxe-cursor-trail {
      position: fixed; top: 0; left: 0; width: 5px; height: 5px;
      margin: -2.5px 0 0 -2.5px; border-radius: 50%; pointer-events: none; z-index: 9996;
      background: var(--c4, #d4ae6d);
      transform: translate3d(-100px, -100px, 0) scale(0);
      will-change: transform, opacity;
      opacity: 0;
    }

    .luxe-cursor-core {
      position: fixed; top: 0; left: 0; width: 8px; height: 8px;
      margin: -4px 0 0 -4px; pointer-events: none; z-index: 9999;
      transform: translate3d(-100px, -100px, 0);
      will-change: transform, opacity;
      transition: opacity 0.22s ease;
    }
    .luxe-cursor-core-gem {
      width: 100%; height: 100%; border-radius: 2px;
      background: var(--c4, #d4ae6d);
      box-shadow: 0 0 12px rgba(var(--c4-rgb, 212,174,109), 0.85), 0 0 2px #fff;
      transform: rotate(45deg);
      transition: transform 0.24s cubic-bezier(0.16,1,0.3,1), width 0.2s ease, height 0.2s ease, border-radius 0.2s ease, background 0.2s ease;
    }
    .luxe-cursor-core.is-pointer .luxe-cursor-core-gem {
      transform: rotate(135deg) scale(1.25);
      background: var(--c1, #4b9aab);
      box-shadow: 0 0 14px rgba(var(--c1-rgb, 75,154,171), 0.9);
    }
    .luxe-cursor-core.is-down .luxe-cursor-core-gem {
      transform: rotate(45deg) scale(0.62);
    }
    .luxe-cursor-core.is-text .luxe-cursor-core-gem {
      width: 2.5px; height: 20px; margin: -6px 0 0 2.5px;
      border-radius: 2px; transform: rotate(0deg);
      background: var(--c1, #4b9aab);
      box-shadow: 0 0 10px rgba(var(--c1-rgb, 75,154,171), 0.8);
    }

    .luxe-cursor-reticle {
      position: fixed; top: 0; left: 0; width: 42px; height: 42px;
      margin: -21px 0 0 -21px; pointer-events: none; z-index: 9998;
      display: grid; place-items: center;
      transform: translate3d(-100px, -100px, 0);
      will-change: transform, opacity;
      transition: width 0.28s cubic-bezier(0.16,1,0.3,1), height 0.28s cubic-bezier(0.16,1,0.3,1),
                  margin 0.28s cubic-bezier(0.16,1,0.3,1), opacity 0.22s ease;
    }
    .luxe-reticle-svg {
      position: absolute; inset: 0; width: 100%; height: 100%;
      animation: luxeOrbitSpin 9s linear infinite;
      transition: opacity 0.22s ease, transform 0.28s cubic-bezier(0.16,1,0.3,1);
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
      transition: opacity 0.2s ease, transform 0.24s cubic-bezier(0.16,1,0.3,1), padding 0.22s ease, background 0.22s ease;
      white-space: nowrap;
    }

    .luxe-cursor-reticle.is-pointer {
      width: 54px; height: 54px; margin: -27px 0 0 -27px;
    }
    .luxe-cursor-reticle.is-pointer .luxe-reticle-svg {
      animation-duration: 3.6s;
      filter: drop-shadow(0 0 6px rgba(var(--c4-rgb, 212,174,109), 0.5));
    }
    .luxe-cursor-reticle.has-label {
      width: 66px; height: 66px; margin: -33px 0 0 -33px;
    }
    .luxe-cursor-reticle.has-label .luxe-reticle-badge {
      opacity: 1; transform: scale(1);
      padding: 3px 8px;
      background: rgba(var(--c1-rgb, 75,154,171), 0.24);
      border: 1px solid rgba(var(--c1-rgb, 75,154,171), 0.6);
      backdrop-filter: blur(6px);
    }
    .luxe-cursor-reticle.is-drag {
      width: 74px; height: 74px; margin: -37px 0 0 -37px;
    }
    .luxe-cursor-reticle.is-drag .luxe-reticle-badge {
      opacity: 1; transform: scale(1);
      padding: 4px 10px;
      background: rgba(var(--c4-rgb, 212,174,109), 0.26);
      border: 1px solid var(--c4, #d4ae6d);
      backdrop-filter: blur(6px);
    }
    .luxe-cursor-reticle.is-text { opacity: 0.16; width: 26px; height: 26px; margin: -13px 0 0 -13px; }
    .luxe-cursor-reticle.is-down .luxe-reticle-svg { transform: scale(0.8); }

    .luxe-cursor-hidden { opacity: 0 !important; }

    .luxe-ripple, .luxe-ripple-inner {
      position: fixed; border-radius: 50%; pointer-events: none; z-index: 9997;
    }
    .luxe-ripple {
      width: 14px; height: 14px; margin: -7px 0 0 -7px;
      border: 1.5px solid var(--c4, #d4ae6d);
      animation: luxeRippleOuter 0.56s cubic-bezier(0.16,1,0.3,1) forwards;
    }
    .luxe-ripple-inner {
      width: 8px; height: 8px; margin: -4px 0 0 -4px;
      border: 1.5px solid var(--c1, #4b9aab);
      animation: luxeRippleInner 0.42s cubic-bezier(0.16,1,0.3,1) forwards;
    }
    @keyframes luxeOrbitSpin { to { transform: rotate(360deg); } }
    @keyframes luxeRippleOuter { to { transform: scale(4.8); opacity: 0; } }
    @keyframes luxeRippleInner { to { transform: scale(3.2); opacity: 0; } }
  `;
  document.head.appendChild(style);

  const aura = document.createElement("div");
  aura.className = "luxe-cursor-aura";

  const core = document.createElement("div");
  core.id = "luxeCursorCore";
  core.className = "luxe-cursor-core";
  core.innerHTML = `<div class="luxe-cursor-core-gem"></div>`;

  const reticle = document.createElement("div");
  reticle.id = "luxeCursorReticle";
  reticle.className = "luxe-cursor-reticle";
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

  // Pre-allocated 6-node velocity trail pool
  const trailCount = 6;
  const trails = Array.from({ length: trailCount }, (_, i) => {
    const el = document.createElement("div");
    el.className = "luxe-cursor-trail";
    if (i % 2 === 1) el.style.background = "var(--c1, #4b9aab)";
    document.body.appendChild(el);
    return { el, x: -100, y: -100 };
  });

  document.body.append(aura, core, reticle);
  document.body.classList.add("custom-cursor");

  const badge = reticle.querySelector("#luxeReticleBadge");

  let mx = -200, my = -200;
  let rx = -200, ry = -200;
  let ax = -200, ay = -200;
  let activeMag = null;
  let visible = false;

  const setHidden = (hide) => {
    [aura, core, reticle].forEach(el => el.classList.toggle("luxe-cursor-hidden", hide));
    if (hide) trails.forEach(t => { t.el.style.opacity = "0"; });
  };

  window.addEventListener("pointermove", (e) => {
    mx = e.clientX;
    my = e.clientY;
    if (!visible) {
      visible = true;
      rx = ax = mx;
      ry = ay = my;
      trails.forEach(t => { t.x = mx; t.y = my; });
      setHidden(false);
    }
    core.style.transform = `translate3d(${mx}px, ${my}px, 0)`;

    const t = e.target;
    const isText  = Boolean(t.closest("input[type='text'],input[type='email'],input[type='password'],input[type='search'],input[type='number'],input[type='url'],textarea"));
    const isRange = Boolean(t.closest("input[type='range']"));
    const isDrag  = Boolean(t.closest("#ringCanvas, #spatialCanvas"));
    const isAdd   = Boolean(t.closest("[data-new-expense], [data-open-modal='incomeModal']"));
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

    // Magnetic attraction on primary buttons, icon buttons & rail nav
    const mag = t.closest(".btn-primary, .btn-icon, .nav-btn");
    if (activeMag && activeMag !== mag) {
      activeMag.style.transform = "";
      activeMag = null;
    }
    if (mag) {
      activeMag = mag;
      const r = mag.getBoundingClientRect();
      const dx = (mx - (r.left + r.width / 2)) * 0.16;
      const dy = (my - (r.top + r.height / 2)) * 0.18;
      mag.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    }
  }, { passive: true });

  document.addEventListener("pointerleave", () => {
    visible = false;
    setHidden(true);
    if (activeMag) { activeMag.style.transform = ""; activeMag = null; }
  });

  window.addEventListener("pointerdown", (e) => {
    core.classList.add("is-down");
    reticle.classList.add("is-down");
    const r1 = document.createElement("span");
    r1.className = "luxe-ripple";
    r1.style.left = `${e.clientX}px`;
    r1.style.top = `${e.clientY}px`;
    const r2 = document.createElement("span");
    r2.className = "luxe-ripple-inner";
    r2.style.left = `${e.clientX}px`;
    r2.style.top = `${e.clientY}px`;
    document.body.append(r1, r2);
    setTimeout(() => { r1.remove(); r2.remove(); }, 580);
  });

  window.addEventListener("pointerup", () => {
    core.classList.remove("is-down");
    reticle.classList.remove("is-down");
  });

  (function tick() {
    requestAnimationFrame(tick);
    if (!visible) return;

    const vx = mx - rx;
    const vy = my - ry;
    rx += vx * 0.19;
    ry += vy * 0.19;

    ax += (mx - ax) * 0.085;
    ay += (my - ay) * 0.085;

    const speed = Math.hypot(vx, vy);
    const stretch = Math.min(0.28, speed * 0.0055);
    const angle = speed > 1.5 ? (Math.atan2(vy, vx) * 180) / Math.PI : 0;

    if (stretch > 0.025 && !reticle.classList.contains("has-label") && !reticle.classList.contains("is-drag")) {
      reticle.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg) scale(${(1 + stretch).toFixed(3)}, ${(1 - stretch * 0.55).toFixed(3)})`;
    } else {
      reticle.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0)`;
    }
    aura.style.transform = `translate3d(${ax.toFixed(1)}px, ${ay.toFixed(1)}px, 0)`;

    // Update pre-allocated silk trail beads (visible only on brisk motion)
    let px = mx, py = my;
    const trailAlpha = Math.min(0.75, Math.max(0, (speed - 3.5) / 28));
    for (let i = 0; i < trailCount; i++) {
      const node = trails[i];
      node.x += (px - node.x) * (0.42 - i * 0.03);
      node.y += (py - node.y) * (0.42 - i * 0.03);
      const scale = Math.max(0.25, 1 - i * 0.14);
      const op = trailAlpha * (1 - i / trailCount);
      node.el.style.transform = `translate3d(${node.x.toFixed(1)}px, ${node.y.toFixed(1)}px, 0) scale(${scale.toFixed(2)})`;
      node.el.style.opacity = op > 0.02 ? op.toFixed(2) : "0";
      px = node.x;
      py = node.y;
    }
  })();
}
