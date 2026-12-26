/**
 * @module ui/dialog
 * @description Bespoke Obsidian-Champagne Glass Prompt & Confirm Modals Replaces native window.prompt() and window.confirm() everywhere.
 * @exports uiPrompt
 * @exports uiConfirm
 */
import { esc } from "../core/formatters.js";

function ensureDialogStyles() {
  if (document.getElementById("etDialogStyles")) return;
  const st = document.createElement("style");
  st.id = "etDialogStyles";
  st.textContent = `
    dialog.et-dialog {
      border: 0; padding: 18px; margin: 0;
      width: 100%; height: 100%; max-width: none; max-height: none;
      background: transparent; color: inherit;
    }
    dialog.et-dialog[open] {
      display: grid; place-items: center;
      animation: etDlgFade 0.16s ease;
    }
    dialog.et-dialog::backdrop {
      background: rgba(6, 10, 14, 0.72);
      backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      overflow: hidden;
      overscroll-behavior: contain;
    }
    @keyframes etDlgFade { from { opacity: 0; } to { opacity: 1; } }
    .et-dialog-card {
      width: min(440px, 100%);
      border-radius: 20px;
      padding: 24px 24px 20px;
      background: var(--surface, #121a1e);
      border: 1px solid rgba(212, 174, 109, 0.32);
      box-shadow: 0 28px 64px -16px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 255, 255, 0.08);
      color: var(--ink, #f3eee4);
      animation: etDlgPop 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    }
    @keyframes etDlgPop { from { opacity: 0; transform: translateY(10px) scale(0.97); } to { opacity: 1; transform: none; } }
    .et-dialog-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 10px;
    }
    .et-dialog-close {
      width: 34px; height: 34px; border-radius: 10px; flex-shrink: 0;
      border: 1px solid var(--border, rgba(255,255,255,0.12));
      background: transparent; color: var(--muted, #94a3b8);
      display: grid; place-items: center; cursor: pointer;
      transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
    }
    .et-dialog-close:hover { border-color: var(--c4, #d4ae6d); color: var(--ink, #f3eee4); background: rgba(255,255,255,0.06); }
    .et-dialog-actions {
      display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px;
    }
  `;
  document.head.appendChild(st);
}

const CLOSE_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;

function bindLightDismissFallback(dlg, onDismiss) {
  if ("closedBy" in HTMLDialogElement.prototype) return;
  const outside = (e) => {
    const card = dlg.querySelector(".et-dialog-card");
    const r = (card || dlg).getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  dlg.addEventListener("pointerdown", (e) => { pressedOutside = outside(e); });
  dlg.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e)) onDismiss(); });
}

/**
 * Opens an accessible, themed prompt dialog as a non-blocking replacement for `window.prompt()`.
 *
 * @param {object} options - Dialog title, message, default value, placeholder, and button labels.
 * @returns {Promise<string|null>} Resolves with the submitted value or `null` if cancelled.
 */
export function uiPrompt({
  eyebrow = "Security Verification",
  title = "Confirm Action",
  message = "",
  placeholder = "Enter 6-digit Security PIN",
  inputType = "password",
  inputMode = "",
  maxLength = 64,
  confirmText = "Verify & Continue",
  danger = false
} = {}) {
  ensureDialogStyles();
  return new Promise((resolve) => {
    const titleId = `etDlgTitle_${Math.random().toString(36).slice(2, 8)}`;
    const resolvedMode = inputMode || (Number(maxLength) === 6 && /pin/i.test(placeholder) ? "numeric" : "");
    const dlg = document.createElement("dialog");
    dlg.className = "et-dialog";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", titleId);
    dlg.innerHTML = `
      <div class="et-dialog-card">
        <div class="et-dialog-head">
          <div>
            <span class="eyebrow" style="color:${danger ? "var(--outflow, #e06c75)" : "var(--c4, #d4ae6d)"};">${esc(eyebrow)}</span>
            <h2 id="${titleId}" class="serif" style="margin:3px 0 0;font-size:1.35rem;">${esc(title)}</h2>
          </div>
          <button type="button" class="et-dialog-close" data-dlg-cancel aria-label="Close">${CLOSE_SVG}</button>
        </div>
        ${message ? `<p style="margin:0 0 14px;font-size:0.86rem;line-height:1.5;color:var(--muted);">${esc(message)}</p>` : ""}
        <form id="etDlgForm">
          <div class="field" style="margin:0;">
            <input id="etDlgInput" class="input mono" type="${esc(inputType)}"${resolvedMode ? ` inputmode="${esc(resolvedMode)}"` : ""} maxlength="${Number(maxLength)}" placeholder="${esc(placeholder)}" autocomplete="off" autofocus required style="font-size:0.96rem;letter-spacing:${inputType === "password" ? "0.14em" : "0"};" />
          </div>
          <div class="et-dialog-actions">
            <button type="button" class="btn btn-sm" data-dlg-cancel>Cancel</button>
            <button type="submit" class="btn btn-sm ${danger ? "btn-danger" : "btn-primary"}">${esc(confirmText)}</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(dlg);

    const inp = dlg.querySelector("#etDlgInput");
    let settled = false;
    let pendingVal = null;
    const closeAndResolve = (val) => {
      if (settled) return;
      settled = true;
      pendingVal = val;
      if (dlg.open && typeof dlg.close === "function") dlg.close();
      else { dlg.remove(); resolve(val); }
    };
    dlg.addEventListener("close", () => {
      dlg.returnValue = "";
      dlg.remove();
      resolve(settled ? pendingVal : null);
    });
    bindLightDismissFallback(dlg, () => closeAndResolve(null));
    dlg.addEventListener("click", (e) => { if (e.target.closest("[data-dlg-cancel]")) closeAndResolve(null); });
    dlg.querySelector("#etDlgForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const v = (inp?.value || "").trim();
      if (!v) { inp?.focus(); return; }
      closeAndResolve(v);
    });
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  });
}

/**
 * Opens an accessible, themed confirmation dialog as a replacement for `window.confirm()`.
 *
 * @param {object} options - Dialog title, message, destructive flag, and button labels.
 * @returns {Promise<boolean>} Resolves to `true` when confirmed, `false` otherwise.
 */
export function uiConfirm({
  eyebrow = "Confirm Action",
  title = "Are you sure?",
  message = "",
  confirmText = "Confirm",
  danger = true
} = {}) {
  ensureDialogStyles();
  return new Promise((resolve) => {
    const titleId = `etDlgTitle_${Math.random().toString(36).slice(2, 8)}`;
    const dlg = document.createElement("dialog");
    dlg.className = "et-dialog";
    dlg.setAttribute("closedby", "any");
    dlg.setAttribute("aria-labelledby", titleId);
    dlg.innerHTML = `
      <div class="et-dialog-card">
        <div class="et-dialog-head">
          <div>
            <span class="eyebrow" style="color:${danger ? "var(--outflow, #e06c75)" : "var(--c4, #d4ae6d)"};">${esc(eyebrow)}</span>
            <h2 id="${titleId}" class="serif" style="margin:3px 0 0;font-size:1.35rem;">${esc(title)}</h2>
          </div>
          <button type="button" class="et-dialog-close" data-dlg-cancel aria-label="Close">${CLOSE_SVG}</button>
        </div>
        ${message ? `<p style="margin:0 0 6px;font-size:0.86rem;line-height:1.5;color:var(--muted);">${esc(message)}</p>` : ""}
        <div class="et-dialog-actions">
          <button type="button" class="btn btn-sm" data-dlg-cancel${danger ? " autofocus" : ""}>Cancel</button>
          <button type="button" class="btn btn-sm ${danger ? "btn-danger" : "btn-primary"}" data-dlg-ok${!danger ? " autofocus" : ""}>${esc(confirmText)}</button>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);

    let settled = false;
    let pendingVal = false;
    const closeAndResolve = (val) => {
      if (settled) return;
      settled = true;
      pendingVal = val;
      if (dlg.open && typeof dlg.close === "function") dlg.close();
      else { dlg.remove(); resolve(val); }
    };
    dlg.addEventListener("close", () => {
      dlg.returnValue = "";
      dlg.remove();
      resolve(settled ? pendingVal : false);
    });
    bindLightDismissFallback(dlg, () => closeAndResolve(false));
    dlg.addEventListener("click", (e) => {
      if (e.target.closest("[data-dlg-cancel]")) closeAndResolve(false);
      else if (e.target.closest("[data-dlg-ok]")) closeAndResolve(true);
    });
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  });
}
