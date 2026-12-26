/**
 * @module spatial/tilt-3d
 * @description Lightweight GPU-Only Scroll Hairline, Touch Feedback & Choreographed Scroll Reveals
 * @exports initSpatialMotion
 * @exports initScrollReveals
 */
export function initSpatialMotion() {
  const hairline = document.querySelector(".scroll-hairline");
  let scrollRaf = 0;
  const isCoarseOrMobile = window.innerWidth <= 900 || window.matchMedia?.("(pointer: coarse)").matches;
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (hairline) {
    hairline.style.width = "100%";
    hairline.style.transformOrigin = "0 50%";
    hairline.style.transform = "scaleX(0)";
    window.addEventListener("scroll", () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const ratio = Math.min(1, Math.max(0, window.scrollY / max));
        hairline.style.transform = `scaleX(${ratio.toFixed(4)})`;
      });
    }, { passive: true });
  }

  // Touch-first tactile press feedback on buttons without rotating whole cards or reading layout on pointermove
  if (!prefersReduced) initTouchAnimations();

  // Choreographed Scroll-Triggered Reveals for all below-the-fold sections & cards
  initScrollReveals(prefersReduced || isCoarseOrMobile);
}

/**
 * Initializes IntersectionObserver-based scroll reveal animations across dashboard sections.
 *
 * @param {boolean} [prefersReduced=false] - When `true`, reveals all elements immediately without motion.
 * @returns {void}
 */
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
      el.style.setProperty("--reveal-delay", `${Math.min(batchIdx * 50, 220)}ms`);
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
      el.style.setProperty("--reveal-delay", `${Math.min(idx * 40, 200)}ms`);
      requestAnimationFrame(() => el.classList.add("is-revealed"));
    } else {
      el.classList.add("reveal-ready");
      io.observe(el);
    }
  });
}

function initTouchAnimations() {
  const interactiveSel = ".btn, .nav-btn, .slicer-pill, .quick-chip, .preset-btn";
  let pressedEl = null;

  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    const target = e.target.closest?.(interactiveSel);
    if (target) {
      pressedEl = target;
      target.classList.add("is-touch-pressed");
    }
  }, { passive: true });

  const release = () => {
    if (pressedEl) {
      pressedEl.classList.remove("is-touch-pressed");
      pressedEl = null;
    }
  };
  document.addEventListener("pointerup", release, { passive: true });
  document.addEventListener("pointercancel", release, { passive: true });
}
