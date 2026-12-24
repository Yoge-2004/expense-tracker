/**
 * @module spatial/liquid-vault
 * @description Living Spring-Wave Liquid Reserve Tank (v68) Zero-click ambient physics inside flagship cards across all pages: - Dashboard (.metal-card): liquid fill reflects live Savings Rate - Auth (.auth-card) & Admin (.admin-hero): subtle living mineral tide - Ripples naturally as your pointer glides across the card (no clicking) - Gently sloshes on scroll inertia or live financial updates
 * @exports LiquidVaultTank
 */
import { earnedTotal, netSpent } from "../core/finance-math.js";

export class LiquidVaultTank {
  constructor(bus, opts = {}) {
    this._bus = bus;
    const selector = opts.selector || ".metal-card";
    const initFill = typeof opts.fillRatio === "number" ? opts.fillRatio : 0.58;
    const opacity = typeof opts.opacity === "number" ? opts.opacity : 0.88;

    this._fillRatio = initFill;
    this._targetFill = initFill;
    this._cols = [];
    this._numCols = 44;
    this._time = 0;
    this._paused = false;
    this._prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const card = document.querySelector(selector);
    if (!card || card.querySelector("#liquidVaultCanvas")) return;

    this._card = card;
    if (getComputedStyle(card).position === "static") card.style.position = "relative";
    if (getComputedStyle(card).overflow === "visible") card.style.overflow = "hidden";

    const canvas = document.createElement("canvas");
    canvas.id = "liquidVaultCanvas";
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = `position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;border-radius:inherit;opacity:${opacity};`;
    card.prepend(canvas);

    // Ensure card contents sit crisply above the living liquid layer
    Array.from(card.children).forEach(ch => {
      if (ch !== canvas && ch.tagName !== "CANVAS") {
        if (getComputedStyle(ch).position === "static") ch.style.position = "relative";
        if (!ch.style.zIndex) ch.style.zIndex = "2";
      }
    });

    this._canvas = canvas;
    this._ctx = canvas.getContext("2d");
    this._resize();
    this._bindEvents();

    bus?.on("finance:updated", ({ expenses = [], incomes = [] } = {}) => {
      const inc = earnedTotal(incomes);
      const exp = netSpent(expenses, incomes);
      const rate = inc > 0 ? Math.max(0.14, Math.min(0.86, (inc - exp) / inc)) : 0.32;
      this._targetFill = rate;
      this._disturb(this._w * 0.5, 9);
    });

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((entries) => {
        this._paused = !entries[0]?.isIntersecting;
        if (this._paused) { if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; } }
        else if (!this._disposed && !document.hidden && !this._raf) { this._loop(); }
      }, { threshold: 0.02 }).observe(card);
    }

    if ("ResizeObserver" in window) {
      new ResizeObserver(() => this._resize()).observe(card);
    }

    this._loop();
  }

  _resize() {
    const r = this._card.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._w = Math.max(240, r.width || 420);
    this._h = Math.max(150, r.height || 200);
    this._canvas.width = Math.round(this._w * dpr);
    this._canvas.height = Math.round(this._h * dpr);
    this._ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._cols = Array.from({ length: this._numCols + 1 }, () => ({ y: this._h * (1 - this._fillRatio * 0.72), vy: 0 }));
  }

  _disturb(localX, force = 6) {
    const idx = Math.round((localX / Math.max(1, this._w)) * this._numCols);
    for (let i = Math.max(0, idx - 2); i <= Math.min(this._numCols, idx + 2); i++) {
      const falloff = 1 - Math.abs(i - idx) / 3;
      if (this._cols[i]) this._cols[i].vy += force * falloff;
    }
  }

  _bindEvents() {
    window.addEventListener("resize", () => this._resize());

    // Zero-click pointer wake: cache rect on pointerenter/resize to avoid per-pixel forced reflow
    let lastX = 0;
    this._cardLeft = this._card.getBoundingClientRect().left;
    this._card.addEventListener("pointerenter", () => {
      this._cardLeft = this._card.getBoundingClientRect().left;
    }, { passive: true });
    this._card.addEventListener("pointermove", (e) => {
      if (this._prefersReduced) return;
      const lx = e.clientX - (this._cardLeft ?? 0);
      const vx = lx - lastX;
      lastX = lx;
      if (Math.abs(vx) > 2) this._disturb(lx, Math.max(-7.5, Math.min(7.5, vx * 0.28)));
    }, { passive: true });

    // Subtle slosh on scroll inertia
    let lastScroll = window.scrollY;
    window.addEventListener("scroll", () => {
      if (this._prefersReduced) return;
      const dy = window.scrollY - lastScroll;
      lastScroll = window.scrollY;
      if (Math.abs(dy) > 8 && !this._paused) {
        this._disturb(this._w * (dy > 0 ? 0.25 : 0.75), Math.max(-5, Math.min(5, dy * 0.08)));
      }
    }, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      } else if (!this._disposed && !this._paused && !this._raf) {
        this._loop();
      }
    });
    window.addEventListener("pagehide", () => {
      this._disposed = true;
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    }, { once: true });
  }

  _loop() {
    if (this._disposed || this._paused || document.hidden) { this._raf = 0; return; }
    this._raf = requestAnimationFrame(() => this._loop());

    this._time += this._prefersReduced ? 0.004 : 0.02;
    this._fillRatio += (this._targetFill - this._fillRatio) * 0.03;
    const baseLine = this._h * (1 - this._fillRatio * 0.72);
    const cols = this._cols;
    const N = this._numCols;

    // Spring-column fluid wave physics
    for (let i = 0; i <= N; i++) {
      const swell = Math.sin(this._time * 1.4 + i * 0.26) * 3.2 + Math.cos(this._time * 0.9 - i * 0.16) * 2.0;
      const force = 0.032 * (baseLine + swell - cols[i].y);
      cols[i].vy = (cols[i].vy + force) * 0.945;
      cols[i].y += cols[i].vy;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i <= N; i++) {
        if (i > 0) cols[i - 1].vy += 0.18 * (cols[i].y - cols[i - 1].y);
        if (i < N) cols[i + 1].vy += 0.18 * (cols[i].y - cols[i + 1].y);
      }
    }

    const ctx = this._ctx;
    ctx.clearRect(0, 0, this._w, this._h);

    const cs = getComputedStyle(document.documentElement);
    const c1 = cs.getPropertyValue("--c1-rgb").trim() || "75, 154, 171";
    const c4 = cs.getPropertyValue("--c4-rgb").trim() || "212, 174, 109";

    // Draw translucent mineral liquid body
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

    const grad = ctx.createLinearGradient(0, baseLine - 18, 0, this._h);
    grad.addColorStop(0, `rgba(${c1}, 0.28)`);
    grad.addColorStop(0.5, `rgba(${c4}, 0.14)`);
    grad.addColorStop(1, `rgba(${c1}, 0.06)`);
    ctx.fillStyle = grad;
    ctx.fill();

    // Luminous surface meniscus rim
    ctx.beginPath();
    ctx.moveTo(0, cols[0].y);
    for (let i = 1; i <= N; i++) ctx.lineTo((i / N) * this._w, cols[i].y);
    ctx.strokeStyle = `rgba(${c4}, 0.52)`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}
