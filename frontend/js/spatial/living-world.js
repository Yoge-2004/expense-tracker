/**
 * @module spatial/living-world
 * @description Full-Viewport Zero-Click Living Liquid World (v69) Brings the physical shallow-water, buoyant floating medallions, caustic light shafts, and reactive shoal craft of 404.html across Dashboard, Auth/Register/Forgot, and Admin — with ZERO clicks required. Automatically pauses & hides if the user sets a custom wallpaper.
 * @exports LivingWorld
 */
import { earnedTotal, netSpent } from "../core/finance-math.js";

export class LivingWorld {
  constructor(bus, opts = {}) {
    this._bus = bus;
    this._mode = opts.mode || "dashboard"; // "dashboard" | "auth" | "admin"
    this._waterRatio = opts.waterRatio ?? (this._mode === "auth" ? 0.34 : this._mode === "admin" ? 0.17 : 0.22);
    this._targetRatio = this._waterRatio;
    this._symbols = opts.symbols || (
      this._mode === "dashboard" ? ["₹", "$", "€", "£", "¥"] :
      this._mode === "auth" ? ["◆", "◈", "◇", "✦"] :
      ["01", "ML", "API", "DB"]
    );
    this._prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (document.getElementById("livingWorldCanvas")) return;

    const canvas = document.createElement("canvas");
    canvas.id = "livingWorldCanvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;height:100dvh;pointer-events:none;z-index:1;transition:opacity 0.5s ease;";
    document.body.prepend(canvas);

    this._canvas = canvas;
    this._ctx = canvas.getContext("2d");
    this._cols = [];
    this._N = 76;
    this._time = 0;
    this._ptr = { x: -999, y: -999, vx: 0, vy: 0 };
    this._buoys = [];
    this._fish = [];
    this._bubbles = [];

    this._resize();
    this._initEntities();
    this._bindEvents();

    bus?.on("finance:updated", ({ expenses = [], incomes = [] } = {}) => {
      if (this._mode !== "dashboard") return;
      const inc = earnedTotal(incomes);
      const exp = netSpent(expenses, incomes);
      const savingsRate = inc > 0 ? Math.max(0.05, Math.min(0.85, (inc - exp) / inc)) : 0.35;
      this._targetRatio = 0.16 + savingsRate * 0.14; // 16% to 30% tide height
      this._splash(this._w * 0.5, 11);
    });

    this._loop();
  }

  _resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._w = window.innerWidth;
    this._h = window.innerHeight;
    this._canvas.width = Math.round(this._w * dpr);
    this._canvas.height = Math.round(this._h * dpr);
    this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const wy = this._h * (1 - this._waterRatio);
    this._cols = Array.from({ length: this._N + 1 }, () => ({ y: wy, vy: 0 }));
  }

  _initEntities() {
    const wy = this._h * (1 - this._waterRatio);
    const count = this._symbols.length;
    this._buoys = this._symbols.map((sym, i) => ({
      sym,
      x: this._w * ((i + 0.8) / (count + 0.6)),
      y: wy - 8 + (Math.random() - 0.5) * 18,
      vx: (Math.random() - 0.5) * 0.35,
      vy: 0,
      angle: (Math.random() - 0.5) * 0.25,
      vAngle: 0,
      r: this._mode === "auth" ? 24 : 21,
      phase: i * 1.3
    }));

    const fishCount = this._mode === "auth" ? 11 : 8;
    this._fish = Array.from({ length: fishCount }, () => ({
      x: Math.random() * this._w,
      y: wy + 24 + Math.random() * Math.max(40, this._h - wy - 44),
      vx: (Math.random() > 0.5 ? 1 : -1) * (0.45 + Math.random() * 0.7),
      vy: 0,
      size: 6 + Math.random() * 6,
      phase: Math.random() * Math.PI * 2
    }));

    this._bubbles = Array.from({ length: 24 }, () => ({
      x: Math.random() * this._w,
      y: wy + Math.random() * Math.max(40, this._h - wy),
      r: 1.3 + Math.random() * 2.8,
      speed: 0.35 + Math.random() * 0.75,
      wobble: Math.random() * Math.PI * 2
    }));
  }

  _waterAt(x) {
    const t = Math.max(0, Math.min(this._N, (x / Math.max(1, this._w)) * this._N));
    const i = Math.floor(t);
    const j = Math.min(this._N, i + 1);
    const f = t - i;
    return this._cols[i].y * (1 - f) + this._cols[j].y * f;
  }

  _splash(x, strength = 10) {
    const idx = Math.round((x / Math.max(1, this._w)) * this._N);
    for (let k = Math.max(0, idx - 3); k <= Math.min(this._N, idx + 3); k++) {
      const falloff = 1 - Math.abs(k - idx) / 4;
      if (this._cols[k]) this._cols[k].vy += strength * falloff;
    }
  }

  _bindEvents() {
    window.addEventListener("resize", () => this._resize());

    // Zero-click pointer wake: moving your pointer anywhere near the liquid stirs waves, buoys & fish
    window.addEventListener("pointermove", (e) => {
      if (this._prefersReduced) return;
      this._ptr.vx = e.clientX - this._ptr.x;
      this._ptr.vy = e.clientY - this._ptr.y;
      this._ptr.x = e.clientX;
      this._ptr.y = e.clientY;

      const wy = this._waterAt(this._ptr.x);
      const speed = Math.hypot(this._ptr.vx, this._ptr.vy);
      if (speed > 2 && this._ptr.y >= wy - 90) {
        const imp = Math.max(-11, Math.min(11, this._ptr.vy * 0.25 + Math.sign(this._ptr.vx || 1) * Math.min(4, speed * 0.12)));
        this._splash(this._ptr.x, imp);

        // Nudge nearby floating currency medallions
        for (const b of this._buoys) {
          const d = Math.hypot(b.x - this._ptr.x, b.y - this._ptr.y);
          if (d < 110 && d > 1) {
            const f = (1 - d / 110);
            b.vx += this._ptr.vx * 0.04 * f;
            b.vy += this._ptr.vy * 0.025 * f;
            b.vAngle += this._ptr.vx * 0.0014 * f;
          }
        }
        // Scatter nearby shoal silhouettes
        for (const f of this._fish) {
          const d = Math.hypot(f.x - this._ptr.x, f.y - this._ptr.y);
          if (d < 130 && d > 1) {
            f.vx += ((f.x - this._ptr.x) / d) * 0.55;
            f.vy += ((f.y - this._ptr.y) / d) * 0.3;
          }
        }
      }
    }, { passive: true });

    // Scroll-inertia wave slosh (zero clicks needed)
    let lastY = window.scrollY;
    window.addEventListener("scroll", () => {
      if (this._prefersReduced) return;
      const dy = window.scrollY - lastY;
      lastY = window.scrollY;
      if (Math.abs(dy) > 6) {
        this._splash(this._w * (dy > 0 ? 0.22 : 0.78), Math.max(-9, Math.min(9, dy * 0.09)));
      }
    }, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      } else if (!this._disposed && !this._raf) {
        this._loop();
      }
    });
    window.addEventListener("pagehide", () => {
      this._disposed = true;
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    }, { once: true });
  }

  _loop() {
    if (this._disposed || document.hidden) { this._raf = 0; return; }
    this._raf = requestAnimationFrame(() => this._loop());

    // Auto-hide if user has a custom wallpaper active
    const hasWp = document.documentElement.classList.contains("has-wallpaper");
    if (hasWp) {
      if (this._canvas.style.opacity !== "0") this._canvas.style.opacity = "0";
      return;
    }
    if (this._canvas.style.opacity !== "1") this._canvas.style.opacity = "1";

    this._time += this._prefersReduced ? 0.005 : 0.018;
    this._waterRatio += (this._targetRatio - this._waterRatio) * 0.02;
    const baseY = this._h * (1 - this._waterRatio);
    const cols = this._cols;
    const N = this._N;

    // 1. Shallow-water spring column update
    for (let i = 0; i <= N; i++) {
      const swell = Math.sin(this._time * 1.25 + i * 0.2) * 5.2 + Math.cos(this._time * 0.75 - i * 0.13) * 3.0;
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

    const ctx = this._ctx;
    ctx.clearRect(0, 0, this._w, this._h);

    const cs = getComputedStyle(document.documentElement);
    const c1 = cs.getPropertyValue("--c1-rgb").trim() || "75, 154, 171";
    const c2 = cs.getPropertyValue("--c2-rgb").trim() || "118, 179, 157";
    const c4 = cs.getPropertyValue("--c4-rgb").trim() || "212, 174, 109";
    const isLight = document.documentElement.getAttribute("data-theme") === "light";

    // 2. Soft underwater caustic light rays
    ctx.save();
    for (let r = 0; r < 5; r++) {
      const rx = ((r + 0.5) / 5) * this._w + Math.sin(this._time * 0.5 + r * 1.7) * 50;
      const rayGrad = ctx.createLinearGradient(rx, baseY - 20, rx + 40, this._h);
      rayGrad.addColorStop(0, `rgba(${c4}, ${isLight ? 0.09 : 0.06})`);
      rayGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(rx - 28, baseY);
      ctx.lineTo(rx + 28, baseY);
      ctx.lineTo(rx + 95, this._h);
      ctx.lineTo(rx - 55, this._h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 3. Buoyant floating medallions on the wave crest
    for (const b of this._buoys) {
      const wy = this._waterAt(b.x);
      const sub = Math.max(0, Math.min(1, (b.y + b.r * 0.6 - wy) / (b.r * 1.2)));
      b.vy += 0.24;
      if (sub > 0.02) {
        b.vy -= sub * 0.48;
        b.vx *= 0.965;
        b.vy *= 0.93;
        const slope = this._waterAt(b.x + 14) - this._waterAt(b.x - 14);
        b.vAngle = (b.vAngle + slope * 0.0012 - b.angle * 0.015) * 0.92;
      }
      // Gentle horizontal drift
      b.vx += Math.sin(this._time * 0.4 + b.phase) * 0.012;
      b.x += b.vx;
      b.y += b.vy;
      b.angle += b.vAngle;
      if (b.x < b.r + 24) { b.x = b.r + 24; b.vx = Math.abs(b.vx) * 0.7; }
      if (b.x > this._w - b.r - 24) { b.x = this._w - b.r - 24; b.vx = -Math.abs(b.vx) * 0.7; }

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

      ctx.fillStyle = isLight ? `rgba(22, 34, 40, 0.78)` : `rgba(244, 238, 224, 0.78)`;
      ctx.font = `600 ${b.sym.length > 1 ? 11 : 17}px "IBM Plex Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.sym, 0, 1);
      ctx.restore();
    }

    // 4. Swimming reactive shoal silhouettes
    for (const f of this._fish) {
      f.phase += 0.14;
      f.x += f.vx;
      f.y += f.vy + Math.sin(f.phase * 0.45) * 0.18;
      f.vx *= 0.992;
      f.vy *= 0.94;
      if (Math.abs(f.vx) < 0.38) f.vx += (f.vx >= 0 ? 0.03 : -0.03);
      const wy = this._waterAt(f.x);
      if (f.y < wy + 18) { f.y = wy + 18; f.vy += 0.15; }
      if (f.y > this._h - 18) { f.y = this._h - 18; f.vy -= 0.15; }
      if (f.x < -30) f.x = this._w + 30;
      if (f.x > this._w + 30) f.x = -30;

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

    // 5. Translucent liquid body + luminous meniscus rim
    ctx.beginPath();
    ctx.moveTo(0, this._h);
    ctx.lineTo(0, cols[0].y);
    for (let i = 1; i <= N; i++) {
      const px = ((i - 1) / N) * this._w;
      const cx = (i / N) * this._w;
      ctx.quadraticCurveTo(px, cols[i - 1].y, (px + cx) * 0.5, (cols[i - 1].y + cols[i].y) * 0.5);
    }
    ctx.lineTo(this._w, cols[N].y);
    ctx.lineTo(this._w, this._h);
    ctx.closePath();

    const waterGrad = ctx.createLinearGradient(0, baseY - 14, 0, this._h);
    waterGrad.addColorStop(0, `rgba(${c1}, ${isLight ? 0.18 : 0.24})`);
    waterGrad.addColorStop(0.55, `rgba(${c1}, ${isLight ? 0.12 : 0.18})`);
    waterGrad.addColorStop(1, `rgba(${c4}, ${isLight ? 0.08 : 0.12})`);
    ctx.fillStyle = waterGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, cols[0].y);
    for (let i = 1; i <= N; i++) ctx.lineTo((i / N) * this._w, cols[i].y);
    ctx.strokeStyle = `rgba(${c4}, ${isLight ? 0.42 : 0.46})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 6. Rising micro-bubbles
    ctx.strokeStyle = `rgba(${c1}, ${isLight ? 0.34 : 0.36})`;
    ctx.lineWidth = 1;
    for (const b of this._bubbles) {
      b.y -= b.speed;
      b.wobble += 0.04;
      b.x += Math.sin(b.wobble) * 0.22;
      const wy = this._waterAt(b.x);
      if (b.y < wy + 4) {
        b.y = this._h - 4;
        b.x = Math.random() * this._w;
      }
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
