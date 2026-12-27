/**
 * @module ui/custom-select
 * @description Scrollable, Searchable Portal Custom Dropdown - Viewport-fixed portal (never clipped inside modals) - Allows smooth scrolling inside the menu (ignores self-scroll events!) - Auto-adds a live search box for long lists (> 8 options, e.g. 48 currencies)
 * @exports initCustomSelects
 */
import { esc } from "../../core/formatters.js";
import {
  ensureCustomSelectStyles,
  positionSelectPortal,
  renderSelectOptions,
} from "./custom-select-portal.js";

export function initCustomSelects() {
  if (!ensureCustomSelectStyles()) return;

  const portal = document.createElement("div");
  portal.id = "cselectPortalMenu";
  portal.className = "cselect-portal-menu";
  portal.setAttribute("popover", "manual");
  document.body.appendChild(portal);

  let activeWrap = null;
  let activeSel = null;
  let activeBtn = null;
  let activeSync = null;
  let openScrollY = 0;
  let openStamp = 0;

  const isCoarsePointer = () => window.matchMedia?.("(pointer: coarse)").matches;

  const closePortal = (restoreFocus = false) => {
    const prevBtn = activeBtn;
    activeWrap?.classList.remove("open");
    activeBtn?.setAttribute("aria-expanded", "false");
    activeWrap = activeSel = activeBtn = activeSync = null;
    portal.classList.remove("open");
    if (typeof portal.hidePopover === "function") {
      try { if (portal.matches(":popover-open")) portal.hidePopover(); } catch {}
    }
    if (portal.parentNode !== document.body) document.body.appendChild(portal);
    if (restoreFocus && prevBtn && prevBtn.isConnected) prevBtn.focus();
  };

  portal.addEventListener("toggle", (e) => {
    if (e.newState === "closed" && activeWrap && !portal.matches(":popover-open")) {
      closePortal(false);
    }
  });

  document.addEventListener("click", (e) => {
    if (!e.target?.closest?.(".cselect-wrap") && !e.target?.closest?.("#cselectPortalMenu")) {
      closePortal(false);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!portal.classList.contains("open")) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePortal(true); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = Array.from(portal.querySelectorAll(".cselect-opt"));
      if (!items.length) return;
      e.preventDefault();
      const idx = items.indexOf(document.activeElement);
      const next = e.key === "ArrowDown"
        ? items[(idx + 1) % items.length]
        : items[(idx - 1 + items.length) % items.length];
      next?.focus();
    }
  }, { capture: true });

  // Only close on external user scroll (never self-scroll or soft-keyboard scroll shifts while search is focused)
  window.addEventListener("scroll", (e) => {
    if (!portal.classList.contains("open")) return;
    if (performance.now() - openStamp < 260) return;
    if (e.target === portal || portal.contains(e.target)) return;
    if (portal.contains(document.activeElement)) return;
    if (activeWrap && e.target instanceof Element && !e.target.contains(activeWrap)) return;
    if (e.target === document && Math.abs(window.scrollY - openScrollY) < 8) return;
    closePortal();
  }, { passive: true, capture: true });

  window.addEventListener("resize", () => {
    if (!portal.classList.contains("open")) return;
    if (performance.now() - openStamp < 260 || isCoarsePointer() || portal.contains(document.activeElement)) {
      if (activeBtn && activeSel) {
        const opts = Array.from(activeSel.options);
        positionSelectPortal(portal, activeBtn, opts.length, opts.length > 8);
      }
      return;
    }
    closePortal();
  });

  portal.addEventListener("click", (e) => {
    const opt = e.target.closest(".cselect-opt");
    if (!opt || !activeSel) return;
    activeSel.value = opt.dataset.val;
    activeSel.dispatchEvent(new Event("change", { bubbles: true }));
    activeSync?.();
    closePortal(true);
  });

  const enhance = (sel) => {
    if (sel.dataset.cselectInit) return;
    sel.dataset.cselectInit = "1";
    const wrap = document.createElement("div");
    wrap.className = "cselect-wrap";
    if (sel.style.width === "auto") wrap.classList.add("is-auto");
    if (sel.classList.contains("dock-desktop-only")) wrap.classList.add("dock-desktop-only");
    if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;

    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.classList.add("cselect-native");
    sel.tabIndex = -1;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cselect-btn";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    const nativeAriaLabel = sel.getAttribute("aria-label");
    const linkedLabel = sel.id ? document.querySelector(`label[for="${CSS.escape(sel.id)}"]`)?.textContent?.trim() : "";
    const labelPrefix = nativeAriaLabel || linkedLabel || "";
    btn.innerHTML = `<span class="cselect-label"></span><svg class="cselect-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
    wrap.appendChild(btn);

    const sync = () => {
      const opts = Array.from(sel.options);
      const cur = opts[sel.selectedIndex] || opts[0];
      const text = cur ? cur.textContent : "";
      btn.querySelector(".cselect-label").textContent = text;
      if (labelPrefix) btn.setAttribute("aria-label", `${labelPrefix}: ${text}`);
    };

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (activeWrap === wrap) { closePortal(true); return; }
      closePortal(false);
      activeWrap = wrap; activeSel = sel; activeBtn = btn; activeSync = sync;
      openScrollY = window.scrollY;
      openStamp = performance.now();
      wrap.classList.add("open");
      btn.setAttribute("aria-expanded", "true");

      const opts = Array.from(sel.options);
      const needsSearch = opts.length > 8;
      portal.innerHTML = (needsSearch
        ? `<div class="cselect-search-wrap"><input type="search" class="cselect-search" placeholder="Search options…" aria-label="Filter options" /></div>`
        : "") + `<div class="cselect-list" role="listbox"${labelPrefix ? ` aria-label="${esc(labelPrefix)}"` : ""} style="display:flex;flex-direction:column;gap:2px;"></div>`;

      renderSelectOptions(portal, sel);
      if (needsSearch) {
        const sInp = portal.querySelector(".cselect-search");
        sInp.addEventListener("input", () => renderSelectOptions(portal, sel, sInp.value));
        sInp.addEventListener("click", (ev) => ev.stopPropagation());
        sInp.addEventListener("touchend", (ev) => ev.stopPropagation());
      }

      const host = sel.closest("dialog[open]") || document.body;
      if (portal.parentNode !== host) host.appendChild(portal);
      positionSelectPortal(portal, btn, opts.length, needsSearch);
      portal.scrollTop = 0;
      portal.classList.add("open");
      if (typeof portal.showPopover === "function") {
        try { if (!portal.matches(":popover-open")) portal.showPopover(); } catch {}
      }
      if (needsSearch && !isCoarsePointer()) {
        setTimeout(() => portal.querySelector(".cselect-search")?.focus({ preventScroll: true }), 20);
      }
    });

    sel.addEventListener("change", sync);
    sel.addEventListener("cselect:sync", sync);
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true });
    sync();
  };

  document.querySelectorAll("select.select").forEach(enhance);

  new MutationObserver((muts) => {
    for (const m of muts) {
      for (const node of m.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches("select.select")) enhance(node);
        node.querySelectorAll?.("select.select").forEach(enhance);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
}
