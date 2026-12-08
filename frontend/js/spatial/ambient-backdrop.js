/* ==========================================================================
   spatial/ambient-backdrop.js — Living Natural-Pigment Architectural Atmosphere
   120fps-safe: pure GPU transform/opacity inside a strict-contained fixed stage.
   Reacts automatically to all 6 palettes and extracted wallpaper colors (--c1..c4).
   ========================================================================== */
export function initAmbientBackdrop() {
  if (document.getElementById("ambientStage")) return;

  const stage = document.createElement("div");
  stage.id = "ambientStage";
  stage.className = "ambient-stage";
  stage.setAttribute("aria-hidden", "true");

  const isCoarseOrSmall = window.innerWidth <= 900 || window.matchMedia?.("(pointer: coarse)").matches;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Keep mobile backdrop lightweight: render soft static radial orbs only, skip motes & SVG noise
  const motes = (isCoarseOrSmall || reducedMotion) ? "" : Array.from({ length: 14 }, (_, i) => {
    const left = (6 + ((i * 7.1 + (i % 3) * 4) % 88)).toFixed(1);
    const delay = (-i * 1.9).toFixed(1);
    const dur = (15 + (i % 5) * 3.8).toFixed(1);
    const size = (2.5 + (i % 3) * 1.6).toFixed(1);
    const tone = i % 2 === 0 ? "var(--c4)" : "var(--c1)";
    return `<span class="ambient-mote" style="left:${left}%;width:${size}px;height:${size}px;background:${tone};animation-duration:${dur}s;animation-delay:${delay}s;"></span>`;
  }).join("");

  stage.innerHTML = (isCoarseOrSmall || reducedMotion)
    ? `<div class="ambient-orb ambient-orb-1"></div><div class="ambient-orb ambient-orb-2"></div>`
    : `
      <div class="ambient-orb ambient-orb-1"></div>
      <div class="ambient-orb ambient-orb-2"></div>
      <div class="ambient-orb ambient-orb-3"></div>
      <div class="ambient-beam"></div>
      <div class="ambient-grid"></div>
      <div class="ambient-motes">${motes}</div>
      <div class="ambient-grain"></div>
    `;

  document.body.prepend(stage);

  // Subtle GPU parallax on the grid/orbs (paused during scroll and reduced-motion)
  if (reducedMotion || isCoarseOrSmall) {
    return;
  }

  let scrolling = false, scrollTimer = 0, raf = 0;
  let tx = 0, ty = 0, cx = 0, cy = 0;

  window.addEventListener("scroll", () => {
    scrolling = true;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { scrolling = false; }, 160);
  }, { passive: true });

  window.addEventListener("pointermove", (e) => {
    if (scrolling) return;
    tx = (e.clientX / window.innerWidth - 0.5) * 24;
    ty = (e.clientY / window.innerHeight - 0.5) * 18;
    if (!raf) {
      raf = requestAnimationFrame(step);
    }
  }, { passive: true });

  function step() {
    cx += (tx - cx) * 0.06;
    cy += (ty - cy) * 0.06;
    stage.style.setProperty("--px", `${cx.toFixed(1)}px`);
    stage.style.setProperty("--py", `${cy.toFixed(1)}px`);
    if (Math.abs(tx - cx) > 0.15 || Math.abs(ty - cy) > 0.15) {
      raf = requestAnimationFrame(step);
    } else {
      raf = 0;
    }
  }
}
