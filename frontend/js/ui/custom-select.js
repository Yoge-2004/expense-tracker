/**
 * @module ui/custom-select
 * @description Scrollable, Searchable Portal Custom Dropdown (v52) - Viewport-fixed portal (never clipped inside modals) - Allows smooth scrolling inside the menu (ignores self-scroll events!) - Auto-adds a live search box for long lists (> 8 options, e.g. 48 currencies)
 * @exports initCustomSelects
 */
import { esc } from "../core/formatters.js";

export function initCustomSelects() {
  if (document.getElementById("customSelectStyles")) return;

  const style = document.createElement("style");
  style.id = "customSelectStyles";
  style.textContent = `
    .cselect-wrap { position: relative; display: inline-flex; width: 100%; }
    .cselect-wrap.is-auto { width: auto; }
    .cselect-native { position: absolute !important; opacity: 0 !important; pointer-events: none !important; width: 1px !important; height: 1px !important; }
    .cselect-btn {
      width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 13px; border-radius: 11px; border: 1px solid var(--line);
      background: var(--bg-input); color: var(--ink); font: inherit; font-size: 0.84rem; font-weight: 600;
      cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden;
      box-shadow: inset 0 2px 4px rgba(0,0,0,0.12), 0 1px 0 var(--rim);
      transition: border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .cselect-label { overflow: hidden; text-overflow: ellipsis; }
    .cselect-btn:hover { border-color: var(--c1); }
    .cselect-wrap.open .cselect-btn { border-color: var(--c1); box-shadow: 0 0 0 3px rgba(var(--c1-rgb), 0.2); }
    .cselect-chev { flex-shrink: 0; pointer-events: none; transition: transform 0.22s cubic-bezier(0.16,1,0.3,1); color: var(--muted); }
    .cselect-wrap.open .cselect-chev { transform: rotate(180deg); color: var(--c1); }
    .cselect-portal-menu {
      position: fixed; z-index: 440; inset: auto; margin: 0; max-height: min(290px, calc(100dvh - 32px)); overflow-y: auto; overscroll-behavior: contain;
      padding: 6px; border-radius: 14px;
      background: var(--surface-solid); border: 1px solid rgba(var(--c4-rgb), 0.44);
      box-shadow: 0 26px 60px -14px rgba(0, 0, 0, 0.82), inset 0 1px 0 var(--rim);
      display: none; flex-direction: column; gap: 2px;
      animation: menuDrop 0.16s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .cselect-portal-menu:is(:popover-open, .\:popover-open),
    .cselect-portal-menu.open { display: flex; }
    .cselect-search-wrap {
      position: sticky; top: 0; z-index: 2; padding: 2px 2px 6px;
      background: var(--surface-solid);
    }
    .cselect-search {
      width: 100%; padding: 7px 10px; border-radius: 9px;
      border: 1px solid rgba(var(--c4-rgb), 0.28);
      background: var(--bg-input); color: var(--ink); font: inherit; font-size: 0.78rem;
      outline: none;
    }
    .cselect-search:focus { border-color: var(--c4); }
    .cselect-opt {
      padding: 8px 11px; border-radius: 8px; border: 0; background: transparent;
      color: var(--ink); font: inherit; font-size: 0.82rem; font-weight: 500;
      text-align: left; cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 8px;
      flex-shrink: 0;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .cselect-opt:hover { background: var(--surface-2); color: var(--c4); }
    .cselect-opt.selected { background: rgba(var(--c4-rgb), 0.2); color: var(--c4); font-weight: 700; }
  `;
  document.head.appendChild(style);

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

  const positionPortal = (btn, optionCount, needsSearch) => {
    if (!btn) return;
    const vv = window.visualViewport;
    const vw = vv?.width || window.innerWidth;
    const vh = vv?.height || window.innerHeight;
    const offsetTop = vv?.offsetTop || 0;
    const r = btn.getBoundingClientRect();
    const maxH = Math.max(160, Math.min(290, vh - 24));
    portal.style.maxHeight = `${maxH}px`;
    const estH = Math.min(maxH, optionCount * 36 + (needsSearch ? 52 : 16));
    const spaceBelow = (offsetTop + vh) - r.bottom - 12;
    const spaceAbove = r.top - offsetTop - 12;
    const openUp = spaceBelow < estH && spaceAbove > spaceBelow;
    const w = Math.min(Math.max(r.width, needsSearch ? 220 : 160), vw - 20);
    portal.style.width = `${w}px`;
    portal.style.left = `${Math.max(10, Math.min(r.left, vw - w - 10))}px`;
    const rawTop = openUp ? r.top - estH - 6 : r.bottom + 6;
    const minTop = offsetTop + 8;
    const maxTop = Math.max(minTop, offsetTop + vh - estH - 8);
    portal.style.top = `${Math.max(minTop, Math.min(rawTop, maxTop))}px`;
  };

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
    if (!e.target?.closest?.(".cselect-wrap") && !e.target?.closest?.("#cselectPortalMenu")) closePortal(false);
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
        positionPortal(activeBtn, opts.length, opts.length > 8);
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

  const renderOptions = (sel, query = "") => {
    const q = query.trim().toLowerCase();
    const opts = Array.from(sel.options).filter(o => !q || o.textContent.toLowerCase().includes(q) || o.value.toLowerCase().includes(q));
    const listEl = portal.querySelector(".cselect-list");
    if (!listEl) return;
    listEl.innerHTML = opts.length
      ? opts.map(o => `
        <button type="button" role="option" aria-selected="${o.value === sel.value ? "true" : "false"}" class="cselect-opt ${o.value === sel.value ? "selected" : ""}" data-val="${esc(o.value)}">
          <span>${esc(o.textContent)}</span>
          ${o.value === sel.value ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>` : ""}
        </button>`).join("")
      : `<div style="padding:10px;font-size:0.78rem;color:var(--muted);text-align:center;">No matches</div>`;
    portal.scrollTop = 0;
  };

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

      renderOptions(sel);
      if (needsSearch) {
        const sInp = portal.querySelector(".cselect-search");
        sInp.addEventListener("input", () => renderOptions(sel, sInp.value));
        sInp.addEventListener("click", (ev) => ev.stopPropagation());
        sInp.addEventListener("touchend", (ev) => ev.stopPropagation());
      }

      const host = sel.closest("dialog[open]") || document.body;
      if (portal.parentNode !== host) host.appendChild(portal);
      positionPortal(btn, opts.length, needsSearch);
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
