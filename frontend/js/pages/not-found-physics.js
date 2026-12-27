/**
 * @module pages/not-found-physics
 * @description Shallow-water spring simulation, buoyant digit rigid-body physics,
 * and aquatic ecology updates for the 404 scene (SRP).
 */

export const COLS = 96;

/** Creates initial mutable tank simulation state for the given viewport dimensions. */
export function createTankState(W, H) {
  return {
    W,
    H,
    WATER_LINE: H * 0.50,
    FLOOR_Y: H - 46,
    COLS,
    cols: [],
    digits: [],
    fish: [],
    kelp: [],
    bubbles: [],
    droplets: [],
    leftD: new Float32Array(COLS + 1),
    rightD: new Float32Array(COLS + 1),
    time: 0,
  };
}

export function waterHeightAt(state, x) {
  const f = Math.max(0, Math.min(COLS - 0.001, (x / state.W) * COLS));
  const i = Math.floor(f);
  const t = f - i;
  return state.cols[i].y * (1 - t) + state.cols[Math.min(COLS, i + 1)].y * t;
}

export function splashAt(state, audio, x, force, radius = 3) {
  const idx = Math.round((x / state.W) * COLS);
  for (let i = Math.max(0, idx - radius); i <= Math.min(COLS, idx + radius); i++) {
    state.cols[i].vy += force * (1 - Math.abs(i - idx) / (radius + 1));
  }
  const drops = Math.min(18, Math.max(4, Math.round(Math.abs(force) * 0.45)));
  const wy = waterHeightAt(state, x);
  for (let k = 0; k < drops; k++) {
    state.droplets.push({
      x: x + (Math.random() - 0.5) * 34,
      y: wy - 2,
      vx: (Math.random() - 0.5) * 6.5,
      vy: -Math.abs(force) * (0.14 + Math.random() * 0.24) - 2.2,
      r: 1.8 + Math.random() * 3.2,
      alpha: 0.9,
    });
  }
  for (let k = 0; k < Math.min(10, Math.ceil(drops * 0.6)); k++) {
    state.bubbles.push({
      x: x + (Math.random() - 0.5) * 44,
      y: wy + 12 + Math.random() * 28,
      r: 1.6 + Math.random() * 4.2,
      vy: -(0.7 + Math.random() * 1.4),
      wobble: Math.random() * Math.PI * 2,
    });
  }
  audio.playSplash(Math.min(1, Math.abs(force) / 32));
}

export function resetTankEntities(state) {
  const { W, WATER_LINE, FLOOR_Y } = state;
  state.cols.length = 0;
  for (let i = 0; i <= COLS; i++) state.cols.push({ y: WATER_LINE, vy: 0, target: WATER_LINE });

  state.digits.length = 0;
  const size = Math.max(105, Math.min(176, W * 0.135));
  const xs = [W * 0.25, W * 0.50, W * 0.75];
  ["4", "0", "4"].forEach((ch, i) => {
    state.digits.push({
      ch, x: xs[i], y: WATER_LINE + (i === 1 ? 42 : -18),
      vx: (Math.random() - 0.5) * 0.6, vy: 0,
      angle: (i - 1) * 0.22, vAngle: 0,
      r: size * 0.44, size, mass: 1.0, wasInWater: true, grabbed: false,
    });
  });

  state.fish.length = 0;
  const fishCols = ["#5ec2d6", "#7bc9d6", "#d4ae6d", "#4b9aab", "#95b8d1"];
  for (let i = 0; i < 16; i++) {
    const dir = Math.random() > 0.5 ? 1 : -1;
    state.fish.push({
      x: Math.random() * W,
      y: WATER_LINE + 45 + Math.random() * Math.max(80, FLOOR_Y - WATER_LINE - 95),
      vx: dir * (0.45 + Math.random() * 0.85),
      vy: (Math.random() - 0.5) * 0.2,
      size: 7 + Math.random() * 10,
      col: fishCols[i % fishCols.length],
      phase: Math.random() * Math.PI * 2,
    });
  }

  state.kelp.length = 0;
  [0.04, 0.08, 0.13, 0.83, 0.88, 0.93, 0.97].forEach((rx, idx) => {
    state.kelp.push({
      x: W * rx, h: 75 + (idx % 3) * 42 + Math.random() * 35,
      segs: 9, phase: Math.random() * Math.PI * 2,
      hue: idx % 2 === 0 ? "#2e5c4a" : "#3a6e59",
    });
  });

  state.bubbles.length = 0;
  for (let i = 0; i < 28; i++) {
    state.bubbles.push({
      x: Math.random() * W,
      y: WATER_LINE + 20 + Math.random() * Math.max(60, FLOOR_Y - WATER_LINE - 20),
      r: 1.5 + Math.random() * 3.8,
      vy: -(0.35 + Math.random() * 0.9),
      wobble: Math.random() * Math.PI * 2,
    });
  }
}

export function stirTank(state, audio, dir = 1) {
  for (let i = 0; i <= COLS; i++) {
    state.cols[i].vy += Math.sin((i / COLS) * Math.PI * 3) * 14 * (dir || 1);
  }
  state.digits.forEach((d) => {
    d.vx += (Math.random() - 0.5) * 9 + dir * 4;
    d.vy -= 5 + Math.random() * 5;
    d.vAngle += (Math.random() - 0.5) * 0.14;
  });
  audio.playSplash(0.75);
}

/** Advances wave columns, buoyant digits, fish, bubbles, droplets, and floating CTA by one frame. */
export function stepTankSimulation(state, ptr, homeFloat, audio) {
  const { W, WATER_LINE, FLOOR_Y, cols, digits, fish, bubbles, droplets, leftD, rightD } = state;
  state.time += 0.016;
  const { time } = state;

  for (let i = 0; i <= COLS; i++) {
    const ambient = Math.sin(time * 1.35 + i * 0.18) * 5.5 + Math.cos(time * 0.85 - i * 0.11) * 3.2;
    cols[i].vy = (cols[i].vy + 0.026 * (WATER_LINE + ambient - cols[i].y)) * 0.965;
    cols[i].y += cols[i].vy;
  }
  leftD.fill(0);
  rightD.fill(0);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i <= COLS; i++) {
      if (i > 0) { leftD[i] = 0.22 * (cols[i].y - cols[i - 1].y); cols[i - 1].vy += leftD[i]; }
      if (i < COLS) { rightD[i] = 0.22 * (cols[i].y - cols[i + 1].y); cols[i + 1].vy += rightD[i]; }
    }
    for (let i = 0; i <= COLS; i++) {
      if (i > 0) cols[i - 1].y += leftD[i];
      if (i < COLS) cols[i + 1].y += rightD[i];
    }
  }

  for (let i = 0; i < digits.length; i++) {
    const d = digits[i];
    if (d.grabbed) continue;
    const wy = waterHeightAt(state, d.x);
    const submerge = Math.max(0, Math.min(1, (d.y + d.r * 0.65 - wy) / (d.r * 1.3)));
    const inWater = submerge > 0.05;

    if (inWater && !d.wasInWater && d.vy > 3.5) splashAt(state, audio, d.x, Math.min(34, d.vy * 1.9), 5);
    else if (!inWater && d.wasInWater && d.vy < -4.5) splashAt(state, audio, d.x, Math.max(-20, d.vy * 1.1), 4);
    d.wasInWater = inWater;

    d.vy += 0.48;
    if (inWater) {
      d.vy -= submerge * 0.94;
      d.vx *= 0.955; d.vy *= 0.935; d.vAngle *= 0.93;
      const slope = waterHeightAt(state, d.x + 18) - waterHeightAt(state, d.x - 18);
      d.vAngle += slope * 0.0014 - d.angle * 0.012;
    } else {
      d.vx *= 0.994; d.vAngle *= 0.99;
    }

    d.x += d.vx; d.y += d.vy; d.angle += d.vAngle;
    if (d.x < d.r) { d.x = d.r; d.vx = Math.abs(d.vx) * 0.65; }
    if (d.x > W - d.r) { d.x = W - d.r; d.vx = -Math.abs(d.vx) * 0.65; }
    if (d.y > FLOOR_Y - d.r * 0.68) { d.y = FLOOR_Y - d.r * 0.68; d.vy *= -0.35; d.vx *= 0.85; }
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
  const fy = waterHeightAt(state, fx) - 22;
  const fSlope = Math.atan2(waterHeightAt(state, fx + 24) - waterHeightAt(state, fx - 24), 48);
  homeFloat.style.left = `${Math.min(W - 190, Math.max(20, fx - 85))}px`;
  homeFloat.style.top = `${fy}px`;
  homeFloat.style.transform = `rotate(${(fSlope * 0.55).toFixed(3)}rad)`;

  for (const f of fish) {
    f.phase += 0.14;
    const dx = f.x - ptr.x;
    const dy = f.y - ptr.y;
    const d = Math.hypot(dx, dy);
    if (d < 130 && d > 1) { f.vx += (dx / d) * 0.42; f.vy += (dy / d) * 0.25; }
    f.vx = Math.max(-3.6, Math.min(3.6, f.vx * 0.985 + Math.sign(f.vx || 1) * 0.018));
    f.vy = Math.max(-1.6, Math.min(1.6, f.vy * 0.96 + Math.sin(time * 2 + f.phase) * 0.015));
    f.x += f.vx; f.y += f.vy;
    if (f.x < -30) f.x = W + 30;
    if (f.x > W + 30) f.x = -30;
    const topLim = waterHeightAt(state, f.x) + 28;
    if (f.y < topLim) { f.y = topLim; f.vy = Math.abs(f.vy); }
    if (f.y > FLOOR_Y - 22) { f.y = FLOOR_Y - 22; f.vy = -Math.abs(f.vy); }
  }

  for (let i = bubbles.length - 1; i >= 0; i--) {
    const b = bubbles[i];
    b.y += b.vy;
    b.x += Math.sin(time * 2.5 + b.wobble) * 0.35;
    if (b.y < waterHeightAt(state, b.x) + 4) { b.y = FLOOR_Y - 6; b.x = Math.random() * W; }
  }
  for (let i = droplets.length - 1; i >= 0; i--) {
    const p = droplets[i];
    p.vy += 0.34; p.x += p.vx; p.y += p.vy; p.alpha -= 0.018;
    if (p.alpha <= 0 || p.y > waterHeightAt(state, p.x) + 8) droplets.splice(i, 1);
  }
}
