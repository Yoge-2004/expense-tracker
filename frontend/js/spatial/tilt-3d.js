/* ==========================================================================
   spatial/tilt-3d.js — Zero-Reflow Card Tilt, Zero-Click Dock Magnification,
   Magnetic Pull, Scroll Hairline & Choreographed Scroll Reveals (120fps-safe)
   ========================================================================== */
export function initSpatialMotion() {
  const hairline = document.querySelector(".scroll-hairline");
  let scrolling = false, scrollTimer = 0, scrollRaf = 0;

  window.addEventListener("scroll", () => {
    scrolling = true;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { scrolling = false; }, 140);
    if (hairline && !scrollRaf) {
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        hairline.style.width = `${Math.min(100, (window.scrollY / max) * 100)}%`;
      });
    }
  }, { passive: true });

  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let moveRaf = 0, lastEvent = null;

  document.addEventListener("pointermove", (e) => {
    if (scrolling) return;
    lastEvent = e;
    if (moveRaf) return;
    moveRaf = requestAnimationFrame(() => {
      moveRaf = 0;
      const ev = lastEvent;
      if (!ev || scrolling) return;
      const card = ev.target.closest?.(".card");
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      card.style.setProperty("--mx", `${x}px`);
      card.style.setProperty("--my", `${y}px`);
      if (!prefersReduced && card.classList.contains("tilt-3d") && window.innerWidth > 900) {
        const rx = ((y / r.height) - 0.5) * -4.8;
        const ry = ((x / r.width) - 0.5) * 4.8;
        card.style.transform = `perspective(1100px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(6px)`;
      }
    });
  }, { passive: true });

  document.addEventListener("pointerout", (e) => {
    const card = e.target.closest?.(".tilt-3d");
    if (card && !card.contains(e.relatedTarget)) card.style.transform = "";
  }, { passive: true });

  // Zero-click macOS-style spring proximity magnification on topbar & rail controls
  if (!prefersReduced) {
    initDockMagnification(".topbar-right", ".btn-icon, .avatar-btn", 110, 0.16);
    initDockMagnification(".rail-nav", ".rail-item", 96, 0.055);
    initMagneticButtons(".btn-primary, .btn-accent, #addExpBtn, #addIncBtn");
  }

  // Touch-first tactile spring press, champagne ripple & finger tilt (all pages)
  if (!prefersReduced) initTouchAnimations();

  // Choreographed Scroll-Triggered Reveals for all below-the-fold sections & cards
  initScrollReveals(prefersReduced);
}

function initDockMagnification(containerSel, itemSel, radius = 110, maxBoost = 0.16) {
  document.querySelectorAll(containerSel).forEach((dock) => {
    let raf = 0, lastEv = null;
    const isVertical = dock.classList.contains("rail-nav");

    dock.addEventListener("pointermove", (e) => {
      if (window.innerWidth <= 900) return;
      lastEv = e;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const ev = lastEv;
        if (!ev) return;
        dock.querySelectorAll(itemSel).forEach((item) => {
          const r = item.getBoundingClientRect();
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy);
          if (dist < radius) {
            const t = Math.cos((dist / radius) * (Math.PI * 0.5));
            const scale = 1 + maxBoost * t * t;
            const shift = isVertical ? `translateX(${(t * 4.5).toFixed(2)}px)` : `translateY(${(-t * 3.5).toFixed(2)}px)`;
            item.style.transform = `${shift} scale(${scale.toFixed(3)})`;
          } else if (item.style.transform) {
            item.style.transform = "";
          }
        });
      });
    }, { passive: true });

    dock.addEventListener("pointerleave", () => {
      dock.querySelectorAll(itemSel).forEach((item) => { item.style.transform = ""; });
    }, { passive: true });
  });
}

function initMagneticButtons(selector) {
  document.addEventListener("pointermove", (e) => {
    if (window.innerWidth <= 900) return;
    const btn = e.target.closest?.(selector);
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const dx = ((e.clientX - (r.left + r.width * 0.5)) / Math.max(1, r.width * 0.5)) * 4.2;
    const dy = ((e.clientY - (r.top + r.height * 0.5)) / Math.max(1, r.height * 0.5)) * 3.2;
    btn.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
  }, { passive: true });

  document.addEventListener("pointerout", (e) => {
    const btn = e.target.closest?.(selector);
    if (btn && !btn.contains(e.relatedTarget)) btn.style.transform = "";
  }, { passive: true });
}

export function initScrollReveals(prefersReduced = false) {
  const targets = Array.from(document.querySelectorAll("main .card, main section[data-group], .kpi-grid > *, .charts-grid > *"));
  if (!targets.length) return;

  if (prefersReduced || !("IntersectionObserver" in window)) {
    targets.forEach(el => el.classList.add("is-revealed"));
    return;
  }

  const vh = window.innerHeight || 900;
  const io = new IntersectionObserver((entries) => {
    let batchIdx = 0;
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      el.style.setProperty("--reveal-delay", `${Math.min(batchIdx * 65, 320)}ms`);
      el.classList.add("is-revealed");
      io.unobserve(el);
      batchIdx++;
    });
  }, { threshold: 0.06, rootMargin: "0px 0px -30px 0px" });

  targets.forEach((el, idx) => {
    if (el.classList.contains("anim-in") || el.classList.contains("is-revealed")) return;
    const rect = el.getBoundingClientRect();
    if (rect.top < vh * 0.92) {
      el.classList.add("reveal-ready");
      el.style.setProperty("--reveal-delay", `${Math.min(idx * 55, 280)}ms`);
      requestAnimationFrame(() => el.classList.add("is-revealed"));
    } else {
      el.classList.add("reveal-ready");
      io.observe(el);
    }
  });
}

function initTouchAnimations() {
  const interactiveSel = ".btn, .nav-btn, .slicer-pill, .quick-chip, .kpi-tile, .preset-btn, .card.tilt-3d";
  let pressedEl = null;

  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    const target = e.target.closest?.(interactiveSel);
    if (target) {
      pressedEl = target;
      target.classList.add("is-touch-pressed");
    }
    const ripple = document.createElement("span");
    ripple.className = "et-touch-ripple";
    ripple.style.left = `${e.clientX}px`;
    ripple.style.top = `${e.clientY}px`;
    document.body.appendChild(ripple);
    setTimeout(() => ripple.remove(), 480);
  }, { passive: true });

  const release = () => {
    if (pressedEl) {
      pressedEl.classList.remove("is-touch-pressed");
      pressedEl = null;
    }
  };
  document.addEventListener("pointerup", release, { passive: true });
  document.addEventListener("pointercancel", release, { passive: true });

  // Subtle finger-glide 3D tilt on cards for touch devices
  document.addEventListener("touchmove", (e) => {
    const t = e.touches?.[0];
    if (!t) return;
    const card = e.target.closest?.(".card.tilt-3d");
    if (!card) return;
    const r = card.getBoundingClientRect();
    const rx = (((t.clientY - r.top) / Math.max(1, r.height)) - 0.5) * -3.5;
    const ry = (((t.clientX - r.left) / Math.max(1, r.width)) - 0.5) * 3.5;
    card.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
  }, { passive: true });

  document.addEventListener("touchend", (e) => {
    const card = e.target.closest?.(".card.tilt-3d");
    if (card) card.style.transform = "";
  }, { passive: true });
}
