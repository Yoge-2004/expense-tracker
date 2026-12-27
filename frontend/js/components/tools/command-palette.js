/**
 * @module components/command-palette
 * @description Global Ctrl+K Command Palette & Spatial Shortcuts
 * @exports CommandPalette
 */
import { esc } from "../../core/formatters.js";

export class CommandPalette {
  constructor(modal, actions = []) {
    this._modal = modal;
    this._actions = actions;
    this._input = document.getElementById("cmdInput");
    this._results = document.getElementById("cmdResults");

    document.getElementById("openCmdBtn")?.addEventListener("click", () => this.open());
    this._input?.addEventListener("input", () => this._render(this._input.value));
    this._results?.addEventListener("click", (e) => {
      const idx = e.target.closest("[data-cmd-idx]")?.dataset.cmdIdx;
      if (idx == null) return;
      const item = this._filtered[Number(idx)];
      if (item) { this._modal.close("cmdPalette"); item.run(); }
    });

    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        this.open();
      } else if (e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        this._actions.find(a => a.id === "stealth")?.run();
      } else if (e.altKey && e.key.toLowerCase() === "t") {
        e.preventDefault();
        this._actions.find(a => a.id === "studio")?.run();
      } else if (e.altKey && e.key === "3") {
        e.preventDefault();
        this._actions.find(a => a.id === "inspect3d")?.run();
      }
    });
  }

  open() {
    if (this._input) this._input.value = "";
    this._render("");
    this._modal.open("cmdPalette");
  }

  _render(query) {
    const q = query.trim().toLowerCase();
    this._filtered = this._actions.filter(a => !q || a.label.toLowerCase().includes(q));
    if (!this._results) return;
    this._results.innerHTML = this._filtered.map((a, i) => `
      <button type="button" class="cmd-item" data-cmd-idx="${i}">
        <span>${esc(a.label)}</span>
        ${a.kbd ? `<span class="cmd-kbd">${esc(a.kbd)}</span>` : ""}
      </button>`).join("") || `<p style="color:var(--text-muted);font-size:0.84rem;padding:8px;">No matching commands.</p>`;
  }
}
