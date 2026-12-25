/**
 * @module ui/custom-number
 * @description Press-and-Hold Theme-Adaptive Numeric Stepper Arrows Supports click (±10), Shift+Click (±100), and press-and-hold rapid stepping.
 * @exports initCustomNumberSteppers
 */
export function initCustomNumberSteppers() {
  if (document.getElementById("customNumberStyles")) return;

  const style = document.createElement("style");
  style.id = "customNumberStyles";
  style.textContent = `
    input[type="number"]::-webkit-inner-spin-button,
    input[type="number"]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
    input[type="number"] { -moz-appearance: textfield; appearance: textfield; }
    .cnum-wrap { position: relative; display: flex; align-items: stretch; width: 100%; }
    .cnum-wrap input[type="number"] { padding-right: 34px !important; width: 100%; }
    .cnum-steps { position: absolute; top: 3px; right: 3px; bottom: 3px; width: 24px; display: flex; flex-direction: column; gap: 2px; }
    .cnum-btn {
      flex: 1; display: grid; place-items: center; padding: 0;
      border: 1px solid var(--line-soft); border-radius: 6px;
      background: var(--surface-2); color: var(--ink-2); cursor: pointer;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }
    .cnum-btn:hover { background: rgba(var(--c1-rgb), 0.22); border-color: var(--c1); color: var(--c1); }
    .cnum-btn:active { transform: scale(0.92); }
  `;
  document.head.appendChild(style);

  const upSvg = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>`;
  const dnSvg = `<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;

  document.querySelectorAll('input[type="number"].input').forEach((inp) => {
    if (inp.dataset.cnumInit || inp.id === "minAmtFilter" || inp.id === "maxAmtFilter") return;
    inp.dataset.cnumInit = "1";

    const wrap = document.createElement("div");
    wrap.className = "cnum-wrap";
    inp.parentNode.insertBefore(wrap, inp);
    wrap.appendChild(inp);

    const steps = document.createElement("div");
    steps.className = "cnum-steps";
    steps.innerHTML = `<button type="button" class="cnum-btn" data-step="1" title="Increase (Shift = +100)" aria-label="Increase">${upSvg}</button><button type="button" class="cnum-btn" data-step="-1" title="Decrease (Shift = -100)" aria-label="Decrease">${dnSvg}</button>`;
    wrap.appendChild(steps);

    const nudge = (dir, shift) => {
      const rawStep = Number.parseFloat(inp.step);
      const base = (!Number.isNaN(rawStep) && rawStep >= 1) ? rawStep : 10;
      const delta = shift ? base * 10 : base;
      const cur = Number.parseFloat(inp.value) || 0;
      const min = inp.min !== "" ? Number.parseFloat(inp.min) : 0;
      const max = inp.max !== "" ? Number.parseFloat(inp.max) : Infinity;
      const next = Number((cur + dir * delta).toFixed(2));
      inp.value = String(Math.min(max, Math.max(min, next)));
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.dispatchEvent(new Event("change", { bubbles: true }));
    };

    let holdTimer = null, holdInterval = null;
    const stopHold = () => { clearTimeout(holdTimer); clearInterval(holdInterval); };

    steps.addEventListener("pointerdown", (e) => {
      const btn = e.target.closest("[data-step]");
      if (!btn) return;
      e.preventDefault();
      const dir = Number(btn.dataset.step);
      nudge(dir, e.shiftKey);
      holdTimer = setTimeout(() => { holdInterval = setInterval(() => nudge(dir, e.shiftKey), 75); }, 360);
    });
    window.addEventListener("pointerup", stopHold);
    window.addEventListener("pointercancel", stopHold);
  });
}
