/**
 * @module pages/not-found-renderer
 * @description 2D canvas rendering for the interactive 404 underwater tank scene (SRP).
 */

function drawDigit(ctx, d) {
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

function drawSunkenCard(ctx, W, FLOOR_Y) {
  ctx.save();
  ctx.translate(W * 0.21, FLOOR_Y - 22);
  ctx.rotate(0.24);
  const cw = 154;
  const ch = 92;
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

/**
 * Renders a single frame of the underwater 404 tank scene.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} scene
 */
export function drawTankScene(ctx, scene) {
  const { W, H, WATER_LINE, FLOOR_Y, COLS, cols, digits, kelp, fish, bubbles, droplets, time } = scene;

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

  // 2. Draw floating digits BEFORE front water glass so submerged halves look refracted underwater
  for (const d of digits) {
    drawDigit(ctx, d);
  }

  // 3. Draw Sunken Obsidian Card & Swaying Underwater Kelp
  drawSunkenCard(ctx, W, FLOOR_Y);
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
    ctx.beginPath();
    ctx.ellipse(0, 0, f.size, f.size * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
    const wag = Math.sin(f.phase) * 3;
    ctx.beginPath();
    ctx.moveTo(-f.size * 0.85, 0);
    ctx.lineTo(-f.size * 1.55, -f.size * 0.45 + wag);
    ctx.lineTo(-f.size * 1.55, f.size * 0.45 + wag);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#0b1114";
    ctx.beginPath();
    ctx.arc(f.size * 0.48, -f.size * 0.1, f.size * 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 5. Translucent Teal-Petrol Water Body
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
