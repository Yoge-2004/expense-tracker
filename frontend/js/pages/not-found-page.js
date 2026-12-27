/**
 * @module pages/not-found-page
 * @description Interactive 404 aquarium controller: pointer grab/toss, window-shake stir,
 * reduced-motion lifecycle, and RAF render loop delegating physics to `./not-found-physics.js` (SRP).
 */
import { createNotFoundAudio } from "./not-found/not-found-audio.js";
import { drawTankScene } from "./not-found/not-found-renderer.js";
import {
  COLS,
  createTankState,
  resetTankEntities,
  splashAt,
  stepTankSimulation,
  stirTank,
  waterHeightAt,
} from "./not-found/not-found-physics.js";

(() => {
  const canvas = document.getElementById("tank");
  const ctx = canvas.getContext("2d");
  const homeFloat = document.getElementById("homeFloat");
  const audio = createNotFoundAudio(document.getElementById("soundBtn"));

  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const state = createTankState(window.innerWidth, window.innerHeight);
  const ptr = { down: false, x: -999, y: -999, px: -999, py: -999, vx: 0, vy: 0, grabbed: null };

  function resize() {
    state.W = window.innerWidth;
    state.H = window.innerHeight;
    state.WATER_LINE = state.H * 0.50;
    state.FLOOR_Y = state.H - 46;
    canvas.width = Math.round(state.W * DPR);
    canvas.height = Math.round(state.H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    resetTankEntities(state);
  }
  window.addEventListener("resize", resize);
  resize();

  const reducedMotionMq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let prefersReducedMotion = Boolean(reducedMotionMq?.matches);
  let lastWinX = window.screenX;
  let lastWinY = window.screenY;
  let shakeTimer = 0;

  function startShakeWatch() {
    if (shakeTimer || prefersReducedMotion) return;
    shakeTimer = setInterval(() => {
      if (document.hidden) return;
      const dx = window.screenX - lastWinX;
      const dy = window.screenY - lastWinY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        stirTank(state, audio, Math.max(-1, Math.min(1, dx / 40)));
        lastWinX = window.screenX;
        lastWinY = window.screenY;
      }
    }, 60);
  }
  startShakeWatch();

  canvas.addEventListener("pointerdown", (e) => {
    ptr.down = true;
    ptr.x = ptr.px = e.clientX;
    ptr.y = ptr.py = e.clientY;
    ptr.vx = ptr.vy = 0;

    for (let i = state.digits.length - 1; i >= 0; i--) {
      const d = state.digits[i];
      if (Math.hypot(ptr.x - d.x, ptr.y - d.y) <= d.r * 1.12) {
        ptr.grabbed = d;
        d.grabbed = true;
        canvas.classList.add("grabbing");
        return;
      }
    }
    const wy = waterHeightAt(state, ptr.x);
    if (Math.abs(ptr.y - wy) < 140 || ptr.y > wy) {
      splashAt(state, audio, ptr.x, 22, 4);
    }
  });

  window.addEventListener("pointermove", (e) => {
    ptr.vx = e.clientX - ptr.x;
    ptr.vy = e.clientY - ptr.y;
    ptr.px = ptr.x;
    ptr.py = ptr.y;
    ptr.x = e.clientX;
    ptr.y = e.clientY;

    if (ptr.grabbed) {
      ptr.grabbed.x = ptr.x;
      ptr.grabbed.y = ptr.y;
      ptr.grabbed.vx = ptr.vx * 0.85;
      ptr.grabbed.vy = ptr.vy * 0.85;
      ptr.grabbed.vAngle = ptr.vx * 0.004;
    } else if (ptr.down || ptr.y >= waterHeightAt(state, ptr.x) - 55) {
      const speed = Math.hypot(ptr.vx, ptr.vy);
      if (speed > 1.8) {
        const idx = Math.round((ptr.x / state.W) * COLS);
        const impulse = Math.max(-16, Math.min(16, ptr.vy * 0.55 + Math.sign(ptr.vx || 1) * Math.min(5, speed * 0.18)));
        for (let k = Math.max(0, idx - 2); k <= Math.min(COLS, idx + 2); k++) {
          state.cols[k].vy += impulse * (1 - Math.abs(k - idx) / 3);
        }
        for (const d of state.digits) {
          const dist = Math.hypot(d.x - ptr.x, d.y - ptr.y);
          if (dist < d.r * 1.9 && dist > 1) {
            d.vx += (ptr.vx * 0.06) * (1 - dist / (d.r * 1.9));
            d.vy += (ptr.vy * 0.04) * (1 - dist / (d.r * 1.9));
          }
        }
        for (const f of state.fish) {
          const dist = Math.hypot(f.x - ptr.x, f.y - ptr.y);
          if (dist < 110 && dist > 1) {
            f.vx += ((f.x - ptr.x) / dist) * 0.45;
            f.vy += ((f.y - ptr.y) / dist) * 0.25;
          }
        }
      }
    }
  }, { passive: true });

  window.addEventListener("pointerup", () => {
    if (ptr.grabbed) {
      ptr.grabbed.grabbed = false;
      ptr.grabbed.vx = Math.max(-24, Math.min(24, ptr.vx * 1.1));
      ptr.grabbed.vy = Math.max(-24, Math.min(24, ptr.vy * 1.1));
      ptr.grabbed = null;
      canvas.classList.remove("grabbing");
    }
    ptr.down = false;
  });

  let rafId = 0;

  function renderFrame() {
    drawTankScene(ctx, state);
  }

  function step() {
    if (document.hidden) { rafId = 0; return; }
    stepTankSimulation(state, ptr, homeFloat, audio);
    renderFrame();
    if (!prefersReducedMotion) rafId = requestAnimationFrame(step);
  }

  reducedMotionMq?.addEventListener?.("change", (ev) => {
    prefersReducedMotion = ev.matches;
    if (prefersReducedMotion) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (shakeTimer) { clearInterval(shakeTimer); shakeTimer = 0; }
      renderFrame();
    } else {
      startShakeWatch();
      if (!rafId && !document.hidden) rafId = requestAnimationFrame(step);
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } }
    else if (!rafId && !prefersReducedMotion) { rafId = requestAnimationFrame(step); }
  });
  window.addEventListener("pagehide", () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (shakeTimer) { clearInterval(shakeTimer); shakeTimer = 0; }
    audio.close();
  }, { once: true });
  rafId = requestAnimationFrame(step);
})();
