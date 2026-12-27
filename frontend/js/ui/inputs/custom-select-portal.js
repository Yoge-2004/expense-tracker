/**
 * @module ui/custom-select-portal
 * @description Style injection, viewport-safe positioning, and option rendering helpers for custom-select.
 */
import { esc } from "../../core/formatters.js";

export function ensureCustomSelectStyles() {
  if (document.getElementById("customSelectStyles")) return false;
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
  return true;
}

export function positionSelectPortal(portal, btn, optionCount, needsSearch) {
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
}

export function renderSelectOptions(portal, sel, query = "") {
  const q = query.trim().toLowerCase();
  const opts = Array.from(sel.options).filter(
    (o) => !q || o.textContent.toLowerCase().includes(q) || o.value.toLowerCase().includes(q)
  );
  const listEl = portal.querySelector(".cselect-list");
  if (!listEl) return;
  listEl.innerHTML = opts.length
    ? opts.map((o) => `
      <button type="button" role="option" aria-selected="${o.value === sel.value ? "true" : "false"}" class="cselect-opt ${o.value === sel.value ? "selected" : ""}" data-val="${esc(o.value)}">
        <span>${esc(o.textContent)}</span>
        ${o.value === sel.value ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>` : ""}
      </button>`).join("")
    : `<div style="padding:10px;font-size:0.78rem;color:var(--muted);text-align:center;">No matches</div>`;
  portal.scrollTop = 0;
}
