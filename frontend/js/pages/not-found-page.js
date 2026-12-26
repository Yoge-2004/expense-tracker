/**
 * @module pages/not-found-page
 * @description Interactive 3D spatial scene and recovery controller for 404.html (SRP).
 */
(() => {
  const canvas = document.getElementById("tank");
  const ctx = canvas.getContext("2d");
  const homeFloat = document.getElementById("homeFloat");

  let W = window.innerWidth, H = window.innerHeight, DPR = Math.min(window.devicePixelRatio || 1, 2);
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
    // Spawn water droplets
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
    // Spawn underwater bubbles
    for (let k = 0; k < Math.min(10, Math.ceil(drops * 0.6)); k++) {
      bubbles.push({
        x: x + (Math.random() - 0.5) * 44,
        y: waterHeightAt(x) + 12 + Math.random() * 28,
        r: 1.6 + Math.random() * 4.2,
        vy: -(0.7 + Math.random() * 1.4),
        wobble: Math.random() * Math.PI * 2,
      });
    }
    playSplashSound(Math.min(1, Math.abs(force) / 32));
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

  // --- 3. Swimming Fish, Kelp, Bubbles, Droplets & Sunken Card ---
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

  // --- 4. Generative Web Audio Underwater Ambience & Splash SFX ---
  let audioCtx = null, ambientGain = null, audioOn = false;
  function toggleAudio() {
    const btn = document.getElementById("soundBtn");
    if (!audioOn) {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = new AC();
        // Low-passed pink-ish noise for gentle underwater ocean murmur
        const bufSize = audioCtx.sampleRate * 2;
        const buf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < bufSize; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          data[i] = (b0 + b1 + b2) * 0.35;
        }
        const src = audioCtx.createBufferSource();
        src.buffer = buf; src.loop = true;
        const lp = audioCtx.createBiquadFilter();
        lp.type = "lowpass"; lp.frequency.value = 340;
        ambientGain = audioCtx.createGain();
        ambientGain.gain.value = 0.22;
        src.connect(lp).connect(ambientGain).connect(audioCtx.destination);
        src.start();
      } else {
        audioCtx.resume?.().catch(() => {});
        ambientGain.gain.setTargetAtTime(0.22, audioCtx.currentTime, 0.15);
      }
      audioOn = true;
      btn.setAttribute("aria-pressed", "true");
      btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg><span>Mute Water</span>';
    } else {
      if (ambientGain && audioCtx) ambientGain.gain.setTargetAtTime(0.0001, audioCtx.currentTime, 0.15);
      audioOn = false;
      btn.setAttribute("aria-pressed", "false");
      btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg><span>Unmute Water</span>';
    }
  }
  function playSplashSound(intensity = 0.5) {
    if (!audioOn || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(220 + intensity * 180, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.16);
    g.gain.setValueAtTime(0.09 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(audioCtx.destination);
    osc.start(now); osc.stop(now + 0.19);
  }
  document.getElementById("soundBtn").addEventListener("click", toggleAudio);

  // --- 5. Pointer Grab, Toss & Water Stir Interaction ---
  const ptr = { down: false, x: -999, y: -999, px: -999, py: -999, vx: 0, vy: 0, grabbed: null };

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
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

  // Detect browser window movement ("Give the window a shake to stir the water")
  const reducedMotionMq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let prefersReducedMotion = Boolean(reducedMotionMq?.matches);
  let lastWinX = window.screenX, lastWinY = window.screenY;
  let shakeTimer = 0;
  function startShakeWatch() {
    if (shakeTimer || prefersReducedMotion) return;
    shakeTimer = setInterval(() => {
      if (document.hidden) return;
      const dx = window.screenX - lastWinX;
      const dy = window.screenY - lastWinY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        stirTank(Math.max(-1, Math.min(1, dx / 40)));
        lastWinX = window.screenX; lastWinY = window.screenY;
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
    playSplashSound(0.75);
  }

  canvas.addEventListener("pointerdown", (e) => {
    ptr.down = true;
    ptr.x = ptr.px = e.clientX;
    ptr.y = ptr.py = e.clientY;
    ptr.vx = ptr.vy = 0;

    // Hit-test digits (topmost first)
    for (let i = digits.length - 1; i >= 0; i--) {
      const d = digits[i];
      if (Math.hypot(ptr.x - d.x, ptr.y - d.y) <= d.r * 1.12) {
        ptr.grabbed = d;
        d.grabbed = true;
        canvas.classList.add("grabbing");
        return;
      }
    }
    // Otherwise splash directly at pointer
    if (Math.abs(ptr.y - waterHeightAt(ptr.x)) < 140 || ptr.y > waterHeightAt(ptr.x)) {
      splashAt(ptr.x, 22, 4);
    }
  });

  window.addEventListener("pointermove", (e) => {
    ptr.vx = e.clientX - ptr.x;
    ptr.vy = e.clientY - ptr.y;
    ptr.px = ptr.x; ptr.py = ptr.y;
    ptr.x = e.clientX; ptr.y = e.clientY;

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
        // Zero-click wake gently nudges nearby floating digits & scatters nearby fish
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

  // --- 6. Physics & Rendering Loop ---
  const leftD = new Float32Array(COLS + 1);
  const rightD = new Float32Array(COLS + 1);
  let time = 0;
  let rafId = 0;
  function step() {
    if (document.hidden) { rafId = 0; return; }
    time += 0.016;

    // Gentle ambient swell + spring-column wave propagation
    const k = 0.026, damp = 0.965, spread = 0.22;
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

    // Update rigid-body floating digits
    for (let i = 0; i < digits.length; i++) {
      const d = digits[i];
      if (d.grabbed) continue;
      const wy = waterHeightAt(d.x);
      const submerge = Math.max(0, Math.min(1, (d.y + d.r * 0.65 - wy) / (d.r * 1.3)));
      const inWater = submerge > 0.05;

      // Splash on water entry/exit
      if (inWater && !d.wasInWater && d.vy > 3.5) {
        splashAt(d.x, Math.min(34, d.vy * 1.9), 5);
      } else if (!inWater && d.wasInWater && d.vy < -4.5) {
        splashAt(d.x, Math.max(-20, d.vy * 1.1), 4);
      }
      d.wasInWater = inWater;

      // Gravity + Archimedes buoyancy + water drag
      d.vy += 0.48;
      if (inWater) {
        d.vy -= submerge * 0.94;
        d.vx *= 0.955;
        d.vy *= 0.935;
        d.vAngle *= 0.93;
        // Subtle wave slope torque
        const slope = waterHeightAt(d.x + 18) - waterHeightAt(d.x - 18);
        d.vAngle += (slope * 0.0014 - d.angle * 0.012);
      } else {
        d.vx *= 0.994;
        d.vAngle *= 0.99;
      }

      d.x += d.vx;
      d.y += d.vy;
      d.angle += d.vAngle;

      // Walls & seabed collisions
      if (d.x < d.r) { d.x = d.r; d.vx = Math.abs(d.vx) * 0.65; }
      if (d.x > W - d.r) { d.x = W - d.r; d.vx = -Math.abs(d.vx) * 0.65; }
      if (d.y > FLOOR_Y - d.r * 0.68) {
        d.y = FLOOR_Y - d.r * 0.68;
        d.vy *= -0.35;
        d.vx *= 0.85;
      }
      if (d.y < d.r * 0.6) { d.y = d.r * 0.6; d.vy = Math.abs(d.vy) * 0.4; }
    }

    // Soft digit-digit collisions
    for (let i = 0; i < digits.length; i++) {
      for (let j = i + 1; j < digits.length; j++) {
        const a = digits[i], b = digits[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const minD = (a.r + b.r) * 0.88;
        if (dist < minD) {
          const nx = dx / dist, ny = dy / dist;
          const overlap = (minD - dist) * 0.5;
          if (!a.grabbed) { a.x -= nx * overlap; a.y -= ny * overlap; a.vx -= nx * 0.9; a.vy -= ny * 0.9; }
          if (!b.grabbed) { b.x += nx * overlap; b.y += ny * overlap; b.vx += nx * 0.9; b.vy += ny * 0.9; }
        }
      }
    }

    // Position the floating "Return to Vault ->" pill bobbing smoothly on the water surface
    const fx = W * 0.78;
    const fy = waterHeightAt(fx) - 22;
    const fSlope = Math.atan2(waterHeightAt(fx + 24) - waterHeightAt(fx - 24), 48);
    homeFloat.style.left = `${Math.min(W - 190, Math.max(20, fx - 85))}px`;
    homeFloat.style.top = `${fy}px`;
    homeFloat.style.transform = `rotate(${(fSlope * 0.55).toFixed(3)}rad)`;

    // Update fish (gentle swim + dart away from cursor)
    for (const f of fish) {
      f.phase += 0.14;
      const dx = f.x - ptr.x, dy = f.y - ptr.y;
      const d = Math.hypot(dx, dy);
      if (d < 130 && d > 1) {
        f.vx += (dx / d) * 0.42;
        f.vy += (dy / d) * 0.25;
      }
      f.vx = Math.max(-3.6, Math.min(3.6, f.vx * 0.985 + Math.sign(f.vx || 1) * 0.018));
      f.vy = Math.max(-1.6, Math.min(1.6, f.vy * 0.96 + Math.sin(time * 2 + f.phase) * 0.015));
      f.x += f.vx; f.y += f.vy;
      if (f.x < -30) f.x = W + 30;
      if (f.x > W + 30) f.x = -30;
      const topLim = waterHeightAt(f.x) + 28;
      if (f.y < topLim) { f.y = topLim; f.vy = Math.abs(f.vy); }
      if (f.y > FLOOR_Y - 22) { f.y = FLOOR_Y - 22; f.vy = -Math.abs(f.vy); }
    }

    // Update bubbles & droplets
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
      p.x += p.vx; p.y += p.vy;
      p.alpha -= 0.018;
      if (p.alpha <= 0 || p.y > waterHeightAt(p.x) + 8) droplets.splice(i, 1);
    }

    draw();
    if (!prefersReducedMotion) rafId = requestAnimationFrame(step);
  }

  function drawDigit(d) {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);

    // 3D extruded ceramic/stone bevel layers
    ctx.font = `700 ${d.size}px "DM Sans", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let z = 7; z >= 1; z--) {
      ctx.fillStyle = `rgba(38, 66, 74, ${0.42 + z * 0.05})`;
      ctx.fillText(d.ch, z * 1.1, z * 1.3);
    }

    const grad = ctx.createLinearGradient(0, -d.size * 0.45, 0, d.size * 0.45);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.55, "#e6eef0");
    grad.addColorStop(1, "#a7c6ce");
    ctx.fillStyle = grad;
    ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
    ctx.shadowBlur = 18;
    ctx.fillText(d.ch, 0, 0);

    // Subtle specular rim highlight
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.strokeText(d.ch, 0, 0);
    ctx.restore();
  }

  function drawSunkenCard() {
    ctx.save();
    ctx.translate(W * 0.21, FLOOR_Y - 22);
    ctx.rotate(0.24);
    const cw = 154, ch = 92;
    const g = ctx.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2);
    g.addColorStop(0, "#1c262a");
    g.addColorStop(1, "#0d1316");
    ctx.fillStyle = g;
    ctx.strokeStyle = "rgba(212, 174, 109, 0.42)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(212, 174, 109, 0.72)";
    ctx.font = '600 9px "IBM Plex Mono", monospace';
    ctx.fillText("OBSIDIAN RESERVE", -cw / 2 + 14, -ch / 2 + 22);
    ctx.fillStyle = "rgba(243, 238, 228, 0.55)";
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText("404 · SUNKEN", -cw / 2 + 14, 6);
    ctx.fillStyle = "rgba(132, 150, 155, 0.5)";
    ctx.font = '500 8px "IBM Plex Mono", monospace';
    ctx.fillText("•••• 2026", -cw / 2 + 14, ch / 2 - 14);
    ctx.restore();
  }

  function draw() {
    // 1. Deep dark obsidian sky above water
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0b1114");
    sky.addColorStop(0.5, "#111a1e");
    sky.addColorStop(1, "#091418");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Subtle volumetric light rays piercing from above
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const rx = W * (0.18 + i * 0.22) + Math.sin(time * 0.4 + i) * 28;
      const ray = ctx.createLinearGradient(rx, WATER_LINE - 20, rx + 70, FLOOR_Y);
      ray.addColorStop(0, "rgba(122, 198, 212, 0.08)");
      ray.addColorStop(1, "rgba(75, 154, 171, 0)");
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(rx - 26, WATER_LINE - 10);
      ctx.lineTo(rx + 26, WATER_LINE - 10);
      ctx.lineTo(rx + 95, FLOOR_Y);
      ctx.lineTo(rx - 15, FLOOR_Y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 2. Draw floating digits BEFORE front water glass so submerged halves look refracted underwater!
    digits.forEach(drawDigit);

    // 3. Draw Sunken Obsidian Card & Swaying Underwater Kelp
    drawSunkenCard();
    for (const k of kelp) {
      ctx.save();
      ctx.strokeStyle = k.hue;
      ctx.lineWidth = 7;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(k.x, FLOOR_Y + 6);
      for (let s = 1; s <= k.segs; s++) {
        const t = s / k.segs;
        const sway = Math.sin(time * 1.4 + k.phase + t * 2.8) * (16 * t);
        ctx.lineTo(k.x + sway, FLOOR_Y + 6 - k.h * t);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Draw Swimming Fish
    for (const f of fish) {
      ctx.save();
      ctx.translate(f.x, f.y);
      const dir = f.vx >= 0 ? 1 : -1;
      ctx.scale(dir, 1);
      ctx.fillStyle = f.col;
      ctx.globalAlpha = 0.78;
      // Body
      ctx.beginPath();
      ctx.ellipse(0, 0, f.size, f.size * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tail wag
      const wag = Math.sin(f.phase) * 3;
      ctx.beginPath();
      ctx.moveTo(-f.size * 0.85, 0);
      ctx.lineTo(-f.size * 1.55, -f.size * 0.45 + wag);
      ctx.lineTo(-f.size * 1.55, f.size * 0.45 + wag);
      ctx.closePath();
      ctx.fill();
      // Eye
      ctx.fillStyle = "#0b1114";
      ctx.beginPath();
      ctx.arc(f.size * 0.48, -f.size * 0.1, f.size * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Translucent Teal-Petrol Water Body (creates real submerged look over digits, fish & card!)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, cols[0].y);
    for (let i = 1; i <= COLS; i++) {
      const px = ((i - 1) / COLS) * W;
      const cx = (i / COLS) * W;
      const mx = (px + cx) * 0.5;
      const my = (cols[i - 1].y + cols[i].y) * 0.5;
      ctx.quadraticCurveTo(px, cols[i - 1].y, mx, my);
    }
    ctx.lineTo(W, cols[COLS].y);
    ctx.lineTo(W, H);
    ctx.closePath();

    const waterGrad = ctx.createLinearGradient(0, WATER_LINE - 30, 0, H);
    waterGrad.addColorStop(0, "rgba(75, 154, 171, 0.40)");
    waterGrad.addColorStop(0.35, "rgba(32, 92, 108, 0.48)");
    waterGrad.addColorStop(1, "rgba(10, 32, 40, 0.72)");
    ctx.fillStyle = waterGrad;
    ctx.fill();

    // Luminous Meniscus Foam Surface Crest
    ctx.beginPath();
    ctx.moveTo(0, cols[0].y);
    for (let i = 1; i <= COLS; i++) {
      ctx.lineTo((i / COLS) * W, cols[i].y);
    }
    ctx.strokeStyle = "rgba(182, 232, 240, 0.62)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    // 6. Rising Bubbles & Splash Droplets
    ctx.save();
    for (const b of bubbles) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(205, 242, 248, 0.45)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    for (const p of droplets) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(186, 236, 244, ${p.alpha.toFixed(2)})`;
      ctx.fill();
    }
    ctx.restore();

    // 7. Warm Sandy Seabed Floor
    const sandGrad = ctx.createLinearGradient(0, FLOOR_Y - 10, 0, H);
    sandGrad.addColorStop(0, "#7b6d54");
    sandGrad.addColorStop(0.35, "#594e3b");
    sandGrad.addColorStop(1, "#2a241b");
    ctx.fillStyle = sandGrad;
    ctx.beginPath();
    ctx.moveTo(0, H);
    ctx.lineTo(0, FLOOR_Y);
    for (let x = 0; x <= W; x += 40) {
      ctx.lineTo(x, FLOOR_Y + Math.sin(x * 0.012) * 5);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  }

  reducedMotionMq?.addEventListener?.("change", (ev) => {
    prefersReducedMotion = ev.matches;
    if (prefersReducedMotion) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      if (shakeTimer) { clearInterval(shakeTimer); shakeTimer = 0; }
      draw();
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
    try { audioCtx?.close(); } catch {}
  }, { once: true });
  rafId = requestAnimationFrame(step);
})();
