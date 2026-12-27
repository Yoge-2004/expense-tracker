/**
 * @module ui/workspace-customizer
 * @description Interactive Drag-to-Reorder, Hide/Show, Collapsible Sections & Live Density Customizer for Dashboard Persists user's custom cockpit layout cleanly in localStorage.
 * @exports initWorkspaceCustomizer
 */
import { esc } from "../../core/formatters.js";
import {
  bindSectionDragReorder,
  injectWorkspaceCustomizerStyles,
} from "./workspace-customizer-styles.js";

const LAYOUT_KEY = "et_workspace_layout_v96";

export function initWorkspaceCustomizer(toast) {
  const shell = document.querySelector("main.shell");
  if (!shell || document.getElementById("workspaceCustomizerBar")) return;

  // Assign stable IDs & human labels to every direct section child of main.shell
  const sections = Array.from(shell.children).filter(el => el.tagName === "SECTION");
  sections.forEach((sec, idx) => {
    if (!sec.dataset.wsId) {
      const h2 = sec.querySelector("h2")?.textContent?.trim();
      const grp = sec.dataset.group || "section";
      sec.dataset.wsId = `ws_${idx}_${grp}`;
      sec.dataset.wsLabel = h2 || (idx === 0 ? "Reserve & 3D Ring" : idx === 1 ? "KPI Strip" : `Section ${idx + 1}`);
    }
  });

  injectWorkspaceCustomizerStyles();

  const runInstant = (fn) => {
    const root = document.documentElement;
    root.classList.add("ws-instant");
    fn();
    requestAnimationFrame(() => root.classList.remove("ws-instant"));
  };

  // Add subtle collapse toggle chevron to every .card > .sec-head
  shell.querySelectorAll(".card > .sec-head").forEach((head) => {
    if (head.querySelector(".ws-collapse-btn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ws-collapse-btn";
    btn.setAttribute("data-tooltip", "Fold / Expand card");
    btn.setAttribute("aria-label", "Fold or expand card");
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const card = head.closest(".card");
      if (!card) return;
      runInstant(() => card.classList.toggle("ws-folded"));
    });
    head.appendChild(btn);
  });

  // Add "Customize Layout" button in Left Rail right under Help & Contact
  const railHelp = document.getElementById("railHelpBtn");
  if (railHelp && !document.getElementById("railCustomizeBtn")) {
    const cBtn = document.createElement("button");
    cBtn.type = "button";
    cBtn.id = "railCustomizeBtn";
    cBtn.className = "btn btn-sm btn-block";
    cBtn.style.cssText = "justify-content:space-between;margin-top:6px;";
    cBtn.innerHTML = `<span>Customize Layout</span><span class="nav-cnt">⊞</span>`;
    railHelp.after(cBtn);
    cBtn.addEventListener("click", () => {
      const on = document.body.classList.toggle("ws-customizing");
      cBtn.classList.toggle("btn-primary", on);
      if (on) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        toast?.show("Customize Mode active — drag sections to reorder or toggle visibility");
      } else {
        saveState();
        toast?.show("Workspace layout saved");
      }
    });
  }

  // Build top Customize Bar
  const bar = document.createElement("div");
  bar.id = "workspaceCustomizerBar";
  bar.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
      <div>
        <span class="eyebrow" style="color:var(--c4);">Modular Cockpit Customizer</span>
        <strong style="display:block;font-size:0.95rem;">Drag any dashed section to reorder · Toggle visibility &amp; density</strong>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <div class="slicer-pills" id="wsDensityPills">
          <button type="button" class="slicer-pill" data-ws-dens="compact">Compact</button>
          <button type="button" class="slicer-pill active" data-ws-dens="comfortable">Comfortable</button>
          <button type="button" class="slicer-pill" data-ws-dens="executive">Executive</button>
        </div>
        <button type="button" id="wsResetBtn" class="btn btn-xs">Reset Default</button>
        <button type="button" id="wsDoneBtn" class="btn btn-primary btn-xs">Done</button>
      </div>
    </div>
    <div id="wsVisPills" class="quick-chips-row"></div>
  `;
  shell.prepend(bar);

  const loadState = () => {
    try { return JSON.parse(localStorage.getItem(LAYOUT_KEY) || "{}"); }
    catch { return {}; }
  };

  const saveState = () => {
    const order = Array.from(shell.querySelectorAll(":scope > section[data-ws-id]")).map(s => s.dataset.wsId);
    const hidden = Array.from(shell.querySelectorAll(":scope > section[data-ws-id].ws-section-hidden")).map(s => s.dataset.wsId);
    const density = document.documentElement.getAttribute("data-density") || "comfortable";
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify({ order, hidden, density })); } catch {}
  };

  const renderVisPills = () => {
    const host = bar.querySelector("#wsVisPills");
    if (!host) return;
    host.innerHTML = Array.from(shell.querySelectorAll(":scope > section[data-ws-id]")).map(sec => {
      const hid = sec.classList.contains("ws-section-hidden");
      return `<button type="button" class="quick-chip ${hid ? "" : "active"}" data-ws-toggle="${esc(sec.dataset.wsId)}" style="${hid ? "opacity:0.55;" : "border-color:var(--c4);color:var(--ink);"}">${hid ? "✕" : "✓"} ${esc(sec.dataset.wsLabel)}</button>`;
    }).join("");
  };

  // Apply saved state on boot
  const saved = loadState();
  if (saved.density) {
    document.documentElement.setAttribute("data-density", saved.density);
    bar.querySelectorAll("[data-ws-dens]").forEach(b => b.classList.toggle("active", b.dataset.wsDens === saved.density));
  }
  const findSectionById = (id) => Array.from(shell.children).find(el => el.tagName === "SECTION" && el.dataset.wsId === String(id));
  if (Array.isArray(saved.order)) {
    saved.order.forEach(id => {
      const el = findSectionById(id);
      if (el) shell.appendChild(el);
    });
  }
  if (Array.isArray(saved.hidden)) {
    saved.hidden.forEach(id => {
      findSectionById(id)?.classList.add("ws-section-hidden");
    });
  }
  renderVisPills();

  bar.querySelector("#wsDensityPills")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ws-dens]");
    if (!b) return;
    runInstant(() => {
      document.documentElement.setAttribute("data-density", b.dataset.wsDens);
      bar.querySelectorAll("[data-ws-dens]").forEach(x => x.classList.toggle("active", x === b));
    });
    saveState();
  });

  bar.querySelector("#wsVisPills")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ws-toggle]");
    if (!b) return;
    const sec = findSectionById(b.dataset.wsToggle);
    if (sec) {
      runInstant(() => {
        const hid = sec.classList.toggle("ws-section-hidden");
        b.classList.toggle("active", !hid);
        b.style.opacity = hid ? "0.55" : "";
        b.style.borderColor = hid ? "" : "var(--c4)";
        b.style.color = hid ? "" : "var(--ink)";
        b.textContent = `${hid ? "✕" : "✓"} ${sec.dataset.wsLabel}`;
      });
      saveState();
    }
  });

  bar.querySelector("#wsDoneBtn")?.addEventListener("click", () => {
    document.body.classList.remove("ws-customizing");
    document.getElementById("railCustomizeBtn")?.classList.remove("btn-primary");
    saveState();
    toast?.show("Workspace layout saved");
  });

  bar.querySelector("#wsResetBtn")?.addEventListener("click", () => {
    try { localStorage.removeItem(LAYOUT_KEY); } catch {}
    document.documentElement.removeAttribute("data-density");
    sections.forEach(sec => {
      sec.classList.remove("ws-section-hidden");
      shell.appendChild(sec);
    });
    bar.querySelectorAll("[data-ws-dens]").forEach(b => b.classList.toggle("active", b.dataset.wsDens === "comfortable"));
    renderVisPills();
    toast?.show("Restored default cockpit layout");
  });

  bindSectionDragReorder(shell, sections, () => {
    renderVisPills();
    saveState();
  });
}
