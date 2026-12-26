/**
 * @module pages/not-found-page
 * @description Interactive 3D spatial scene physics and recovery controller for 404.html (SRP).
 */
import { createNotFoundAudio } from "./not-found-audio.js";
import { drawTankScene } from "./not-found-renderer.js";

(() => {
  const canvas = document.getElementById("tank");
  const ctx = canvas.getContext("2d");
  const homeFloat = document.getElementById("homeFloat");
  const audio = createNotFoundAudio(document.getElementById("soundBtn"));

  let W = window.innerWidth;
  let H = window.innerHeight;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  let WATER_LINE = H * 0.50;
  let FLOOR_Y = H - 46;

  // --- 1. Spring-Column Shallow Water Wave Simulation ---
  const COLS = 96;
  const cols = [];
  function initWater() {
    cols.length = 0;
    for (let i = 0; i <= COLS; i++) {
      cols.push({ y: WATER_LINE, vy: 0, target: WATER_LINE });
    }
  }
  function splashAt(x, force, radius = 3) {
    const idx = Math.round((x / W) * COLS);
    for (let i = Math.max(0, idx - radius); i <= Math.min(COLS, idx + radius); i++) {
      const falloff = 1 - Math.abs(i - idx) / (radius + 1);
      cols[i].vy += force * falloff;
    }
    const drops = Math.min(18, Math.max(4, Math.round(Math.abs(force) * 0.45)));
    for (let k = 0; k < drops; k++) {
      droplets.push({
        x: x + (Math.random() - 0.5) * 34,
        y: waterHeightAt(x) - 2,
        vx: (Math.random() - 0.5) * 6.5,
        vy: -Math.abs(force) * (0.14 + Math.random() * 0.24) - 2.2,
        r: 1.8 + Math.random() * 3.2,
        alpha: 0.9,
      });
    }
    for (let k = 0; k < Math.min(10, Math.ceil(drops * 0.6)); k++) {
      bubbles.push({
        x: x + (Math.random() - 0.5) * 44,
        y: waterHeightAt(x) + 12 + Math.random() * 28,
        r: 1.6 + Math.random() * 4.2,
        vy: -(0.7 + Math.random() * 1.4),
        wobble: Math.random() * Math.PI * 2,
      });
    }
    audio.playSplash(Math.min(1, Math.abs(force) / 32));
  }

  function waterHeightAt(x) {
    const f = Math.max(0, Math.min(COLS - 0.001, (x / W) * COLS));
    const i = Math.floor(f);
    const t = f - i;
    return cols[i].y * (1 - t) + cols[Math.min(COLS, i + 1)].y * t;
  }

  // --- 2. Buoyant Rigid-Body Floating "4", "0", "4" Sculpted Digits ---
  const digits = [];
  function initDigits() {
    digits.length = 0;
    const chars = ["4", "0", "4"];
    const size = Math.max(105, Math.min(176, W * 0.135));
    const xs = [W * 0.25, W * 0.50, W * 0.75];
    chars.forEach((ch, i) => {
      digits.push({
        ch,
        x: xs[i],
        y: WATER_LINE + (i === 1 ? 42 : -18),
        vx: (Math.random() - 0.5) * 0.6,
        vy: 0,
        angle: (i - 1) * 0.22,
        vAngle: 0,
        r: size * 0.44,
        size,
        mass: 1.0,
        wasInWater: true,
        grabbed: false,
      });
    });
  }

  // --- 3. Swimming Fish, Kelp, Bubbles & Droplets ---
  const fish = [];
  const kelp = [];
  const bubbles = [];
  const droplets = [];

  function initEcology() {
    fish.length = 0;
    const fishCols = ["#5ec2d6", "#7bc9d6", "#d4ae6d", "#4b9aab", "#95b8d1"];
    for (let i = 0; i < 16; i++) {
      const dir = Math.random() > 0.5 ? 1 : -1;
      fish.push({
        x: Math.random() * W,
        y: WATER_LINE + 45 + Math.random() * Math.max(80, FLOOR_Y - WATER_LINE - 95),
        vx: dir * (0.45 + Math.random() * 0.85),
        vy: (Math.random() - 0.5) * 0.2,
        size: 7 + Math.random() * 10,
        col: fishCols[i % fishCols.length],
        phase: Math.random() * Math.PI * 2,
      });
    }
    kelp.length = 0;
    const kelpSpots = [0.04, 0.08, 0.13, 0.83, 0.88, 0.93, 0.97];
    kelpSpots.forEach((rx, idx) => {
      kelp.push({
        x: W * rx,
        h: 75 + (idx % 3) * 42 + Math.random() * 35,
        segs: 9,
        phase: Math.random() * Math.PI * 2,
        hue: idx % 2 === 0 ? "#2e5c4a" : "#3a6e59",
      });
    });
    bubbles.length = 0;
    for (let i = 0; i < 28; i++) {
      bubbles.push({
        x: Math.random() * W,
        y: WATER_LINE + 20 + Math.random() * Math.max(60, FLOOR_Y - WATER_LINE - 20),
        r: 1.5 + Math.random() * 3.8,
        vy: -(0.35 + Math.random() * 0.9),
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  // --- 4. Pointer Grab, Toss & Water Stir Interaction ---
  const ptr = { down: false, x: -999, y: -999, px: -999, py: -999, vx: 0, vy: 0, grabbed: null };

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    WATER_LINE = H * 0.50;
    FLOOR_Y = H - 46;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    initWater();
    initDigits();
    initEcology();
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
        stirTank(Math.max(-1, Math.min(1, dx / 40)));
        lastWinX = window.screenX;
        lastWinY = window.screenY;
      }
    }, 60);
  }
  startShakeWatch();

  function stirTank(dir = 1) {
    for (let i = 0; i <= COLS; i++) {
      cols[i].vy += Math.sin((i / COLS) * Math.PI * 3) * 14 * (dir || 1);
    }
    digits.forEach(d => {
      d.vx += (Math.random() - 0.5) * 9 + dir * 4;
      d.vy -= 5 + Math.random() * 5;
      d.vAngle += (Math.random() - 0.5) * 0.14;
    });
    audio.playSplash(0.75);
  }

  canvas.addEventListener("pointerdown", (e) => {
    ptr.down = true;
    ptr.x = ptr.px = e.clientX;
    ptr.y = ptr.py = e.clientY;
    ptr.vx = ptr.vy = 0;

    for (let i = digits.length - 1; i >= 0; i--) {
      const d = digits[i];
      if (Math.hypot(ptr.x - d.x, ptr.y - d.y) <= d.r * 1.12) {
        ptr.grabbed = d;
        d.grabbed = true;
        canvas.classList.add("grabbing");
        return;
      }
    }
    if (Math.abs(ptr.y - waterHeightAt(ptr.x)) < 140 || ptr.y > waterHeightAt(ptr.x)) {
      splashAt(ptr.x, 22, 4);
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
    } else if (ptr.down || ptr.y >= waterHeightAt(ptr.x) - 55) {
      const speed = Math.hypot(ptr.vx, ptr.vy);
      if (speed > 1.8) {
        const idx = Math.round((ptr.x / W) * COLS);
        const impulse = Math.max(-16, Math.min(16, ptr.vy * 0.55 + Math.sign(ptr.vx || 1) * Math.min(5, speed * 0.18)));
        for (let k = Math.max(0, idx - 2); k <= Math.min(COLS, idx + 2); k++) {
          cols[k].vy += impulse * (1 - Math.abs(k - idx) / 3);
        }
        for (const d of digits) {
          const dist = Math.hypot(d.x - ptr.x, d.y - ptr.y);
          if (dist < d.r * 1.9 && dist > 1) {
            d.vx += (ptr.vx * 0.06) * (1 - dist / (d.r * 1.9));
            d.vy += (ptr.vy * 0.04) * (1 - dist / (d.r * 1.9));
          }
        }
        for (const f of fish) {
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

  // --- 5. Physics & Rendering Loop ---
  const leftD = new Float32Array(COLS + 1);
  const rightD = new Float32Array(COLS + 1);
  let time = 0;
  let rafId = 0;

  function renderFrame() {
    drawTankScene(ctx, { W, H, WATER_LINE, FLOOR_Y, COLS, cols, digits, kelp, fish, bubbles, droplets, time });
  }

  function step() {
    if (document.hidden) { rafId = 0; return; }
    time += 0.016;

    const k = 0.026;
    const damp = 0.965;
    const spread = 0.22;
    for (let i = 0; i <= COLS; i++) {
      const ambient = Math.sin(time * 1.35 + i * 0.18) * 5.5 + Math.cos(time * 0.85 - i * 0.11) * 3.2;
      const target = WATER_LINE + ambient;
      const force = k * (target - cols[i].y);
      cols[i].vy = (cols[i].vy + force) * damp;
      cols[i].y += cols[i].vy;
    }
    leftD.fill(0);
    rightD.fill(0);
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i <= COLS; i++) {
        if (i > 0) { leftD[i] = spread * (cols[i].y - cols[i - 1].y); cols[i - 1].vy += leftD[i]; }
        if (i < COLS) { rightD[i] = spread * (cols[i].y - cols[i + 1].y); cols[i + 1].vy += rightD[i]; }
      }
      for (let i = 0; i <= COLS; i++) {
        if (i > 0) cols[i - 1].y += leftD[i];
        if (i < COLS) cols[i + 1].y += rightD[i];
      }
    }

    for (let i = 0; i < digits.length; i++) {
      const d = digits[i];
      if (d.grabbed) continue;
      const wy = waterHeightAt(d.x);
      const submerge = Math.max(0, Math.min(1, (d.y + d.r * 0.65 - wy) / (d.r * 1.3)));
      const inWater = submerge > 0.05;

      if (inWater && !d.wasInWater && d.vy > 3.5) {
        splashAt(d.x, Math.min(34, d.vy * 1.9), 5);
      } else if (!inWater && d.wasInWater && d.vy < -4.5) {
        splashAt(d.x, Math.max(-20, d.vy * 1.1), 4);
      }
      d.wasInWater = inWater;

      d.vy += 0.48;
      if (inWater) {
        d.vy -= submerge * 0.94;
        d.vx *= 0.955;
        d.vy *= 0.935;
        d.vAngle *= 0.93;
        const slope = waterHeightAt(d.x + 18) - waterHeightAt(d.x - 18);
        d.vAngle += (slope * 0.0014 - d.angle * 0.012);
      } else {
        d.vx *= 0.994;
        d.vAngle *= 0.99;
      }

      d.x += d.vx;
      d.y += d.vy;
      d.angle += d.vAngle;

      if (d.x < d.r) { d.x = d.r; d.vx = Math.abs(d.vx) * 0.65; }
      if (d.x > W - d.r) { d.x = W - d.r; d.vx = -Math.abs(d.vx) * 0.65; }
      if (d.y > FLOOR_Y - d.r * 0.68) {
        d.y = FLOOR_Y - d.r * 0.68;
        d.vy *= -0.35;
        d.vx *= 0.85;
      }
      if (d.y < d.r * 0.6) { d.y = d.r * 0.6; d.vy = Math.abs(d.vy) * 0.4; }
    }

    for (let i = 0; i < digits.length; i++) {
      for (let j = i + 1; j < digits.length; j++) {
        const a = digits[i];
        const b = digits[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const minD = (a.r + b.r) * 0.88;
        if (dist < minD) {
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = (minD - dist) * 0.5;
          if (!a.grabbed) { a.x -= nx * overlap; a.y -= ny * overlap; a.vx -= nx * 0.9; a.vy -= ny * 0.9; }
          if (!b.grabbed) { b.x += nx * overlap; b.y += ny * overlap; b.vx += nx * 0.9; b.vy += ny * 0.9; }
        }
      }
    }

    const fx = W * 0.78;
    const fy = waterHeightAt(fx) - 22;
    const fSlope = Math.atan2(waterHeightAt(fx + 24) - waterHeightAt(fx - 24), 48);
    homeFloat.style.left = `${Math.min(W - 190, Math.max(20, fx - 85))}px`;
    homeFloat.style.top = `${fy}px`;
    homeFloat.style.transform = `rotate(${(fSlope * 0.55).toFixed(3)}rad)`;

    for (const f of fish) {
      f.phase += 0.14;
      const dx = f.x - ptr.x;
      const dy = f.y - ptr.y;
      const d = Math.hypot(dx, dy);
      if (d < 130 && d > 1) {
        f.vx += (dx / d) * 0.42;
        f.vy += (dy / d) * 0.25;
      }
      f.vx = Math.max(-3.6, Math.min(3.6, f.vx * 0.985 + Math.sign(f.vx || 1) * 0.018));
      f.vy = Math.max(-1.6, Math.min(1.6, f.vy * 0.96 + Math.sin(time * 2 + f.phase) * 0.015));
      f.x += f.vx;
      f.y += f.vy;
      if (f.x < -30) f.x = W + 30;
      if (f.x > W + 30) f.x = -30;
      const topLim = waterHeightAt(f.x) + 28;
      if (f.y < topLim) { f.y = topLim; f.vy = Math.abs(f.vy); }
      if (f.y > FLOOR_Y - 22) { f.y = FLOOR_Y - 22; f.vy = -Math.abs(f.vy); }
    }

    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.y += b.vy;
      b.x += Math.sin(time * 2.5 + b.wobble) * 0.35;
      if (b.y < waterHeightAt(b.x) + 4) {
        b.y = FLOOR_Y - 6;
        b.x = Math.random() * W;
      }
    }
    for (let i = droplets.length - 1; i >= 0; i--) {
      const p = droplets[i];
      p.vy += 0.34;
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= 0.018;
      if (p.alpha <= 0 || p.y > waterHeightAt(p.x) + 8) droplets.splice(i, 1);
    }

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
