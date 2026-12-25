/**
 * @module ui/tooltip
 * @description Global Viewport-Clamped Glass Tooltip & Custom HTML5 Constraint Validation Bubble Engine (v84) 1) Upgrades all [title] & [data-tooltip] elements across every page 2) Suppresses ugly native browser "Please fill out this field" popups on ALL required/pattern/email/minlength forms and displays a crisp glass validation bubble anchored directly to the invalid field.
 * @exports initTooltips
 */
export function initTooltips() {
  if (document.getElementById("etGlassTooltip")) return;

  const st = document.createElement("style");
  st.textContent = `
    #etGlassTooltip {
      position: fixed;
      inset: auto;
      margin: 0;
      z-index: 9999;
      pointer-events: none;
      max-width: min(290px, 86vw);
      padding: 7px 12px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--surface, #11181c) 96%, #000);
      border: 1px solid rgba(212, 174, 109, 0.38);
      color: var(--ink, #f4eee4);
      font-size: 0.75rem;
      font-weight: 500;
      line-height: 1.38;
      box-shadow: 0 14px 32px -8px rgba(0, 0, 0, 0.72);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      opacity: 0;
      transform: translate3d(0, 4px, 0) scale(0.96);
      transition: opacity 0.13s ease, transform 0.13s cubic-bezier(0.16, 1, 0.3, 1);
      white-space: normal;
      word-break: break-word;
    }
    #etGlassTooltip.show {
      opacity: 1;
      transform: translate3d(0, 0, 0) scale(1);
    }
    #etGlassTooltip.is-error {
      border-color: rgba(255, 107, 122, 0.72);
      background: rgba(34, 14, 18, 0.96);
      color: #ffd6da;
      font-weight: 600;
    }
    html[data-theme="light"] #etGlassTooltip.is-error {
      background: #2b1216;
      color: #ffe4e7;
    }
    .et-field-invalid {
      border-color: #ff6b7a !important;
      box-shadow: 0 0 0 3px rgba(255, 107, 122, 0.18) !important;
    }
  `;
  document.head.appendChild(st);

  const tip = document.createElement("div");
  tip.id = "etGlassTooltip";
  tip.setAttribute("role", "tooltip");
  tip.setAttribute("popover", "manual");
  document.body.appendChild(tip);

  let activeEl = null;
  let errorMode = false;
  let errorTimer = 0;

  const hide = (force = false) => {
    if (errorMode && !force) return;
    activeEl = null;
    errorMode = false;
    tip.classList.remove("show", "is-error");
    if (typeof tip.hidePopover === "function") {
      try { if (tip.matches(":popover-open")) tip.hidePopover(); } catch {}
    }
    if (tip.parentNode !== document.body) document.body.appendChild(tip);
  };

  const positionAt = (el, text, isError = false) => {
    activeEl = el;
    errorMode = isError;
    const host = el.closest?.("dialog[open]") || document.body;
    if (tip.parentNode !== host) host.appendChild(tip);
    if (typeof tip.showPopover === "function") {
      try { if (!tip.matches(":popover-open")) tip.showPopover(); } catch {}
    }
    tip.textContent = text;
    tip.classList.toggle("is-error", isError);
    tip.style.left = "-9999px";
    tip.style.top = "-9999px";
    tip.classList.add("show");

    const r = el.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    const pad = 10;

    let left = r.left + r.width * 0.5 - tr.width * 0.5;
    left = Math.max(pad, Math.min(window.innerWidth - tr.width - pad, left));

    let top = r.top - tr.height - 9;
    if (top < pad) top = r.bottom + 9;
    if (top + tr.height > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - tr.height - pad);

    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  };

  const showFor = (el) => {
    if (!el) return hide();
    if (el.hasAttribute("title")) {
      const t = el.getAttribute("title");
      if (t) el.setAttribute("data-tooltip", t);
      el.removeAttribute("title");
    }
    const text = el.getAttribute("data-tooltip");
    if (!text) return hide();
    positionAt(el, text, false);
  };

  const findTarget = (node) => node?.closest?.("[title], [data-tooltip]");

  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch") return;
    const t = findTarget(e.target);
    if (t && t !== activeEl) showFor(t);
  }, { passive: true });

  document.addEventListener("pointerout", (e) => {
    if (!activeEl || errorMode) return;
    const next = findTarget(e.relatedTarget);
    if (next !== activeEl) hide();
  }, { passive: true });

  document.addEventListener("focusin", (e) => {
    const t = findTarget(e.target);
    if (t && !errorMode && typeof t.matches === "function" && t.matches(":focus-visible")) {
      showFor(t);
    }
  });
  document.addEventListener("focusout", () => hide(false));
  document.addEventListener("pointerdown", () => hide(true), { passive: true });
  document.addEventListener("click", () => { if (!errorMode) hide(true); }, true);
  window.addEventListener("themechange", () => {
    if (activeEl && !errorMode && tip.classList.contains("show")) {
      const nextText = activeEl.getAttribute("data-tooltip") || activeEl.getAttribute("aria-label");
      if (nextText) positionAt(activeEl, nextText, false);
    }
  });
  window.addEventListener("scroll", () => hide(true), { passive: true });

  // Override native browser HTML5 required/pattern/email validation bubbles globally
  let lastInvalidForm = null;
  let lastInvalidAt = 0;
  const ariaFlagged = new WeakSet();

  document.addEventListener("invalid", (e) => {
    e.preventDefault(); // Suppress native OS validation tooltip
    const el = e.target;
    if (!el || !el.validity) return;
    el.setAttribute("aria-invalid", "true");
    ariaFlagged.add(el);

    const form = el.form || el.closest("form");
    const now = performance.now();
    // Only focus & show glass bubble for the FIRST invalid control in the form submission burst
    if (form && form === lastInvalidForm && (now - lastInvalidAt) < 120) {
      el.classList.add("et-field-invalid");
      return;
    }
    lastInvalidForm = form;
    lastInvalidAt = now;

    const v = el.validity;
    let msg = el.validationMessage || "Please check this field";
    if (v.valueMissing) msg = "This field is required";
    else if (v.typeMismatch && el.type === "email") msg = "Enter a valid email address";
    else if (v.tooShort) msg = `Must be at least ${el.minLength} characters`;
    else if (v.tooLong) msg = `Must be at most ${el.maxLength} characters`;
    else if (v.patternMismatch) msg = el.placeholder ? `Invalid format (${el.placeholder})` : "Invalid format";
    else if (v.rangeUnderflow) msg = `Minimum value is ${el.min}`;
    else if (v.rangeOverflow) msg = `Maximum value is ${el.max}`;

    el.classList.add("et-field-invalid");
    el.focus({ preventScroll: false });
    requestAnimationFrame(() => positionAt(el, msg, true));

    clearTimeout(errorTimer);
    errorTimer = setTimeout(() => hide(true), 3600);
  }, true);

  document.addEventListener("input", (e) => {
    if (e.target?.classList?.contains("et-field-invalid")) {
      e.target.classList.remove("et-field-invalid");
      if (ariaFlagged.has(e.target)) {
        e.target.setAttribute("aria-invalid", "false");
        ariaFlagged.delete(e.target);
      }
      if (activeEl === e.target) hide(true);
    }
  }, true);
  document.addEventListener("change", (e) => {
    if (e.target?.classList?.contains("et-field-invalid")) {
      e.target.classList.remove("et-field-invalid");
      if (ariaFlagged.has(e.target)) {
        e.target.setAttribute("aria-invalid", "false");
        ariaFlagged.delete(e.target);
      }
      if (activeEl === e.target) hide(true);
    }
  }, true);
}
