/* ==========================================================================
   spatial/ambient-backdrop.js — Calm Architectural Atmospheric Field
   Pure GPU-composited radial lighting & whisper-soft grid (zero floating dots).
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

  stage.innerHTML = (isCoarseOrSmall || reducedMotion)
    ? `<div class="ambient-orb ambient-orb-1"></div><div class="ambient-orb ambient-orb-2"></div>`
    : `
      <div class="ambient-orb ambient-orb-1"></div>
      <div class="ambient-orb ambient-orb-2"></div>
      <div class="ambient-grid"></div>
      <div class="ambient-grain"></div>
    `;

  document.body.prepend(stage);
}
