/**
 * @module spatial/living-world
 * @description Full-Viewport Zero-Click Living Liquid World bringing physical shallow-water,
 * buoyant floating medallions, caustic light shafts, and reactive shoals across Dashboard,
 * Auth/Register/Forgot, and Admin. Automatically pauses & hides when a custom wallpaper is active.
 * @exports LivingWorld
 */
import { earnedTotal, netSpent } from "../../core/finance-math.js";
import {
  renderCaustics,
  renderWaterBody,
  stepAndRenderBubbles,
  stepAndRenderBuoys,
  stepAndRenderFish,
  stepWaterColumns,
} from "./living-world-renderer.js";

export class LivingWorld {
  constructor(bus, opts = {}) {
    this._bus = bus;
    this._mode = opts.mode || "dashboard";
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
      this._targetRatio = 0.16 + savingsRate * 0.14;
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
        for (const b of this._buoys) {
          const d = Math.hypot(b.x - this._ptr.x, b.y - this._ptr.y);
          if (d < 110 && d > 1) {
            const f = 1 - d / 110;
            b.vx += this._ptr.vx * 0.04 * f;
            b.vy += this._ptr.vy * 0.025 * f;
            b.vAngle += this._ptr.vx * 0.0014 * f;
          }
        }
        for (const f of this._fish) {
          const d = Math.hypot(f.x - this._ptr.x, f.y - this._ptr.y);
          if (d < 130 && d > 1) {
            f.vx += ((f.x - this._ptr.x) / d) * 0.55;
            f.vy += ((f.y - this._ptr.y) / d) * 0.3;
          }
        }
      }
    }, { passive: true });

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

    const hasWp = document.documentElement.classList.contains("has-wallpaper");
    if (hasWp) {
      if (this._canvas.style.opacity !== "0") this._canvas.style.opacity = "0";
      return;
    }
    if (this._canvas.style.opacity !== "1") this._canvas.style.opacity = "1";

    this._time += this._prefersReduced ? 0.005 : 0.018;
    this._waterRatio += (this._targetRatio - this._waterRatio) * 0.02;
    const baseY = this._h * (1 - this._waterRatio);
    stepWaterColumns(this._cols, this._N, baseY, this._time);

    const ctx = this._ctx;
    ctx.clearRect(0, 0, this._w, this._h);

    const cs = getComputedStyle(document.documentElement);
    const c1 = cs.getPropertyValue("--c1-rgb").trim() || "75, 154, 171";
    const c2 = cs.getPropertyValue("--c2-rgb").trim() || "118, 179, 157";
    const c4 = cs.getPropertyValue("--c4-rgb").trim() || "212, 174, 109";
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    const waterAt = (x) => this._waterAt(x);

    renderCaustics(ctx, this._w, this._h, baseY, this._time, c4, isLight);
    stepAndRenderBuoys(ctx, this._buoys, this._w, this._time, waterAt, c1, c4, isLight);
    stepAndRenderFish(ctx, this._fish, this._w, this._h, waterAt, c2, isLight);
    renderWaterBody(ctx, this._cols, this._N, this._w, this._h, baseY, c1, c4, isLight);
    stepAndRenderBubbles(ctx, this._bubbles, this._w, this._h, waterAt, c1, isLight);
  }
}
