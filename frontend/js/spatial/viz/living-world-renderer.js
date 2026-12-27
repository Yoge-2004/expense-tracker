/**
 * @module spatial/living-world-renderer
 * @description Shallow-water column physics and Canvas 2D layer renderers for LivingWorld.
 * @exports stepWaterColumns
 * @exports renderCaustics
 * @exports stepAndRenderBuoys
 * @exports stepAndRenderFish
 * @exports renderWaterBody
 * @exports stepAndRenderBubbles
 */

export function stepWaterColumns(cols, N, baseY, time) {
  for (let i = 0; i <= N; i++) {
    const swell = Math.sin(time * 1.25 + i * 0.2) * 5.2 + Math.cos(time * 0.75 - i * 0.13) * 3.0;
    const force = 0.025 * (baseY + swell - cols[i].y);
    cols[i].vy = (cols[i].vy + force) * 0.962;
    cols[i].y += cols[i].vy;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i <= N; i++) {
      if (i > 0) cols[i - 1].vy += 0.2 * (cols[i].y - cols[i - 1].y);
      if (i < N) cols[i + 1].vy += 0.2 * (cols[i].y - cols[i + 1].y);
    }
  }
}

export function renderCaustics(ctx, w, h, baseY, time, c4, isLight) {
  ctx.save();
  for (let r = 0; r < 5; r++) {
    const rx = ((r + 0.5) / 5) * w + Math.sin(time * 0.5 + r * 1.7) * 50;
    const rayGrad = ctx.createLinearGradient(rx, baseY - 20, rx + 40, h);
    rayGrad.addColorStop(0, `rgba(${c4}, ${isLight ? 0.09 : 0.06})`);
    rayGrad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    ctx.moveTo(rx - 28, baseY);
    ctx.lineTo(rx + 28, baseY);
    ctx.lineTo(rx + 95, h);
    ctx.lineTo(rx - 55, h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function stepAndRenderBuoys(ctx, buoys, w, time, waterAt, c1, c4, isLight) {
  for (const b of buoys) {
    const wy = waterAt(b.x);
    const sub = Math.max(0, Math.min(1, (b.y + b.r * 0.6 - wy) / (b.r * 1.2)));
    b.vy += 0.24;
    if (sub > 0.02) {
      b.vy -= sub * 0.48;
      b.vx *= 0.965;
      b.vy *= 0.93;
      const slope = waterAt(b.x + 14) - waterAt(b.x - 14);
      b.vAngle = (b.vAngle + slope * 0.0012 - b.angle * 0.015) * 0.92;
    }
    b.vx += Math.sin(time * 0.4 + b.phase) * 0.012;
    b.x += b.vx;
    b.y += b.vy;
    b.angle += b.vAngle;
    if (b.x < b.r + 24) { b.x = b.r + 24; b.vx = Math.abs(b.vx) * 0.7; }
    if (b.x > w - b.r - 24) { b.x = w - b.r - 24; b.vx = -Math.abs(b.vx) * 0.7; }

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    const medGrad = ctx.createRadialGradient(-5, -6, 2, 0, 0, b.r);
    medGrad.addColorStop(0, `rgba(${c4}, ${isLight ? 0.34 : 0.30})`);
    medGrad.addColorStop(1, `rgba(${c1}, ${isLight ? 0.16 : 0.14})`);
    ctx.fillStyle = medGrad;
    ctx.beginPath();
    ctx.arc(0, 0, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(${c4}, ${isLight ? 0.5 : 0.44})`;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = isLight ? "rgba(22, 34, 40, 0.78)" : "rgba(244, 238, 224, 0.78)";
    ctx.font = `600 ${b.sym.length > 1 ? 11 : 17}px "IBM Plex Mono", monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.sym, 0, 1);
    ctx.restore();
  }
}

export function stepAndRenderFish(ctx, fish, w, h, waterAt, c2, isLight) {
  for (const f of fish) {
    f.phase += 0.14;
    f.x += f.vx;
    f.y += f.vy + Math.sin(f.phase * 0.45) * 0.18;
    f.vx *= 0.992;
    f.vy *= 0.94;
    if (Math.abs(f.vx) < 0.38) f.vx += (f.vx >= 0 ? 0.03 : -0.03);
    const wy = waterAt(f.x);
    if (f.y < wy + 18) { f.y = wy + 18; f.vy += 0.15; }
    if (f.y > h - 18) { f.y = h - 18; f.vy -= 0.15; }
    if (f.x < -30) f.x = w + 30;
    if (f.x > w + 30) f.x = -30;

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(f.vx >= 0 ? 1 : -1, 1);
    ctx.fillStyle = `rgba(${c2}, ${isLight ? 0.28 : 0.30})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, f.size, f.size * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    const wag = Math.sin(f.phase) * 2.2;
    ctx.beginPath();
    ctx.moveTo(-f.size * 0.85, 0);
    ctx.lineTo(-f.size * 1.5, -f.size * 0.42 + wag);
    ctx.lineTo(-f.size * 1.5, f.size * 0.42 + wag);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

export function renderWaterBody(ctx, cols, N, w, h, baseY, c1, c4, isLight) {
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, cols[0].y);
  for (let i = 1; i <= N; i++) {
    const px = ((i - 1) / N) * w;
    const cx = (i / N) * w;
    ctx.quadraticCurveTo(px, cols[i - 1].y, (px + cx) * 0.5, (cols[i - 1].y + cols[i].y) * 0.5);
  }
  ctx.lineTo(w, cols[N].y);
  ctx.lineTo(w, h);
  ctx.closePath();

  const waterGrad = ctx.createLinearGradient(0, baseY - 14, 0, h);
  waterGrad.addColorStop(0, `rgba(${c1}, ${isLight ? 0.18 : 0.24})`);
  waterGrad.addColorStop(0.55, `rgba(${c1}, ${isLight ? 0.12 : 0.18})`);
  waterGrad.addColorStop(1, `rgba(${c4}, ${isLight ? 0.08 : 0.12})`);
  ctx.fillStyle = waterGrad;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, cols[0].y);
  for (let i = 1; i <= N; i++) ctx.lineTo((i / N) * w, cols[i].y);
  ctx.strokeStyle = `rgba(${c4}, ${isLight ? 0.42 : 0.46})`;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function stepAndRenderBubbles(ctx, bubbles, w, h, waterAt, c1, isLight) {
  ctx.strokeStyle = `rgba(${c1}, ${isLight ? 0.34 : 0.36})`;
  ctx.lineWidth = 1;
  for (const b of bubbles) {
    b.y -= b.speed;
    b.wobble += 0.04;
    b.x += Math.sin(b.wobble) * 0.22;
    const wy = waterAt(b.x);
    if (b.y < wy + 4) {
      b.y = h - 4;
      b.x = Math.random() * w;
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.stroke();
  }
}
