/* ==========================================================================
   ui/custom-select.js — Scrollable, Searchable Portal Custom Dropdown (v52)
   - Viewport-fixed portal (never clipped inside modals)
   - Allows smooth scrolling inside the menu (ignores self-scroll events!)
   - Auto-adds a live search box for long lists (> 8 options, e.g. 48 currencies)
   ========================================================================== */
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
    .cselect-chev { flex-shrink: 0; transition: transform 0.22s cubic-bezier(0.16,1,0.3,1); color: var(--muted); }
    .cselect-wrap.open .cselect-chev { transform: rotate(180deg); color: var(--c1); }
    .cselect-portal-menu {
      position: fixed; z-index: 440; max-height: 290px; overflow-y: auto; overscroll-behavior: contain;
      padding: 6px; border-radius: 14px;
      background: var(--surface-solid); border: 1px solid rgba(var(--c4-rgb), 0.44);
      box-shadow: 0 26px 60px -14px rgba(0, 0, 0, 0.82), inset 0 1px 0 var(--rim);
      display: none; flex-direction: column; gap: 2px;
      animation: menuDrop 0.16s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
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
  document.body.appendChild(portal);

  let activeWrap = null;
  let activeSel = null;
  let activeSync = null;

  const closePortal = () => {
    portal.classList.remove("open");
    activeWrap?.classList.remove("open");
    activeWrap = activeSel = activeSync = null;
  };

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".cselect-wrap") && !e.target.closest("#cselectPortalMenu")) closePortal();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePortal(); });
  // Only close on EXTERNAL page scrolls — NEVER when scrolling inside the dropdown menu itself!
  window.addEventListener("scroll", (e) => {
    if (e.target === portal || portal.contains(e.target)) return;
    closePortal();
  }, { passive: true, capture: true });
  window.addEventListener("resize", closePortal);

  portal.addEventListener("click", (e) => {
    const opt = e.target.closest(".cselect-opt");
    if (!opt || !activeSel) return;
    activeSel.value = opt.dataset.val;
    activeSel.dispatchEvent(new Event("change", { bubbles: true }));
    activeSync?.();
    closePortal();
  });

  const renderOptions = (sel, query = "") => {
    const q = query.trim().toLowerCase();
    const opts = Array.from(sel.options).filter(o => !q || o.textContent.toLowerCase().includes(q) || o.value.toLowerCase().includes(q));
    const listEl = portal.querySelector(".cselect-list");
    if (!listEl) return;
    listEl.innerHTML = opts.length
      ? opts.map(o => `
        <button type="button" class="cselect-opt ${o.value === sel.value ? "selected" : ""}" data-val="${o.value.replace(/"/g, "&quot;")}">
          <span>${o.textContent}</span>
          ${o.value === sel.value ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M20 6 9 17l-5-5"/></svg>` : ""}
        </button>`).join("")
      : `<div style="padding:10px;font-size:0.78rem;color:var(--muted);text-align:center;">No matches</div>`;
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
    btn.innerHTML = `<span class="cselect-label"></span><svg class="cselect-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
    wrap.appendChild(btn);

    const sync = () => {
      const opts = Array.from(sel.options);
      const cur = opts[sel.selectedIndex] || opts[0];
      btn.querySelector(".cselect-label").textContent = cur ? cur.textContent : "";
    };

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (activeWrap === wrap) { closePortal(); return; }
      closePortal();
      activeWrap = wrap; activeSel = sel; activeSync = sync;
      wrap.classList.add("open");

      const opts = Array.from(sel.options);
      const needsSearch = opts.length > 8;
      portal.innerHTML = (needsSearch
        ? `<div class="cselect-search-wrap"><input type="search" class="cselect-search" placeholder="Search options…" aria-label="Filter options" /></div>`
        : "") + `<div class="cselect-list" style="display:flex;flex-direction:column;gap:2px;"></div>`;

      renderOptions(sel);
      if (needsSearch) {
        const sInp = portal.querySelector(".cselect-search");
        sInp.addEventListener("input", () => renderOptions(sel, sInp.value));
        sInp.addEventListener("click", (ev) => ev.stopPropagation());
      }

      const r = btn.getBoundingClientRect();
      const estH = Math.min(290, opts.length * 36 + (needsSearch ? 52 : 16));
      const openUp = (r.bottom + estH + 12 > window.innerHeight) && (r.top > estH + 12);
      const w = Math.max(r.width, needsSearch ? 220 : 160);
      portal.style.width = `${Math.min(w, window.innerWidth - 20)}px`;
      portal.style.left = `${Math.max(10, Math.min(r.left, window.innerWidth - Math.min(w, window.innerWidth - 20) - 10))}px`;
      portal.style.top = openUp ? `${Math.max(8, r.top - estH - 6)}px` : `${r.bottom + 6}px`;
      portal.scrollTop = 0;
      portal.classList.add("open");
      if (needsSearch) setTimeout(() => portal.querySelector(".cselect-search")?.focus(), 20);
    });

    sel.addEventListener("change", sync);
    new MutationObserver(sync).observe(sel, { childList: true, subtree: true, attributes: true });
    sync();
  };

  document.querySelectorAll("select.select").forEach(enhance);
}
