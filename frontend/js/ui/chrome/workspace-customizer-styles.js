/**
 * @module ui/workspace-customizer-styles
 * @description Stylesheet injection and HTML5 drag-and-drop section reordering helpers
 * for workspace-customizer.js (SOLID SRP).
 */

/** Injects CSS rules for Customize Mode, density modes, and collapsible dashboard cards. */
export function injectWorkspaceCustomizerStyles() {
  const st = document.createElement("style");
  st.textContent = `
    #workspaceCustomizerBar {
      display: none;
      padding: 14px 18px;
      border-radius: 16px;
      border: 1px solid rgba(212, 174, 109, 0.46);
      background: color-mix(in srgb, var(--surface, #121a1e) 94%, transparent);
      gap: 12px;
      flex-direction: column;
    }
    body.ws-customizing #workspaceCustomizerBar { display: flex; }
    html.ws-instant *, html.ws-instant *::before, html.ws-instant *::after {
      transition: none !important;
      animation: none !important;
    }
    body.ws-customizing main.shell {
      gap: 24px !important;
    }
    body.ws-customizing main.shell > section[data-ws-id] {
      outline: 1.5px dashed rgba(212, 174, 109, 0.5);
      outline-offset: 2px;
      border-radius: 18px;
      cursor: grab;
      position: relative;
      margin: 0 !important;
      transition: outline-color 0.12s ease !important;
      transform: none !important;
    }
    body.ws-customizing main.shell > section[data-ws-id]::before {
      display: none !important;
    }
    body.ws-customizing main.shell > section[data-ws-id].ws-dragging {
      opacity: 0.65;
      outline-color: var(--c1, #4b9aab);
    }
    body.ws-customizing main.shell > section[data-ws-id].ws-drop-over {
      outline-color: #4db89c;
      box-shadow: 0 -3px 0 0 #4db89c;
    }
    .ws-section-hidden { display: none !important; }
    html[data-density="compact"] main.shell { gap: 16px !important; }
    html[data-density="compact"] .card { padding: 14px 16px !important; }
    html[data-density="executive"] main.shell { gap: 28px !important; }
    html[data-density="executive"] .card { padding: 26px 28px !important; }
    .ws-collapse-btn {
      width: 28px; height: 28px; border-radius: 8px;
      border: 1px solid var(--border, rgba(255,255,255,0.12));
      background: transparent; color: var(--muted);
      display: inline-grid; place-items: center; cursor: pointer;
      transition: transform 0.16s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .ws-collapse-btn:hover { color: var(--ink); border-color: var(--c4); }
    .card.ws-folded > :not(.sec-head) { display: none !important; }
    .card.ws-folded .sec-head { margin-bottom: 0 !important; }
    .card.ws-folded .ws-collapse-btn { transform: rotate(-90deg); }
  `;
  document.head.appendChild(st);
}

/** Binds HTML5 drag-and-drop section reordering when Customize Mode is active. */
export function bindSectionDragReorder(shell, sections, onLayoutChange) {
  let dragged = null;
  sections.forEach(sec => {
    sec.setAttribute("draggable", "true");
    sec.addEventListener("dragstart", (e) => {
      if (!document.body.classList.contains("ws-customizing")) { e.preventDefault(); return; }
      dragged = sec;
      sec.classList.add("ws-dragging");
      e.dataTransfer.effectAllowed = "move";
    });
    sec.addEventListener("dragend", () => {
      sec.classList.remove("ws-dragging");
      shell.querySelectorAll(".ws-drop-over").forEach(x => x.classList.remove("ws-drop-over"));
      dragged = null;
      onLayoutChange();
    });
    sec.addEventListener("dragover", (e) => {
      if (!dragged || dragged === sec || !document.body.classList.contains("ws-customizing")) return;
      e.preventDefault();
      sec.classList.add("ws-drop-over");
    });
    sec.addEventListener("dragleave", () => sec.classList.remove("ws-drop-over"));
    sec.addEventListener("drop", (e) => {
      if (!dragged || dragged === sec || !document.body.classList.contains("ws-customizing")) return;
      e.preventDefault();
      sec.classList.remove("ws-drop-over");
      shell.insertBefore(dragged, sec);
      onLayoutChange();
    });
  });
}
