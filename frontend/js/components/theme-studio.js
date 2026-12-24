/**
 * @module components/theme-studio
 * @description 6 Palettes, Wallpaper Upload+URL Extraction, Opacity/Blur & Custom Fonts
 * @exports ThemeStudio
 */
import { esc } from "../core/formatters.js";

export class ThemeStudio {
  constructor(themeEngine, toast) {
    this._theme = themeEngine;
    this._toast = toast;
    this._renderPresets();
    this._mountSavedThemesUI();

    document.getElementById("presetGrid")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preset-id]");
      if (!btn) return;
      this._theme.applyPreset(btn.dataset.presetId);
      this._renderPresets();
      this._toast?.show("Palette applied & saved");
    });

    document.getElementById("wallpaperFile")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try {
        const cols = await this._theme.applyWallpaper(f);
        this._toast?.show(cols ? `Wallpaper applied — extracted ${cols.length} adaptive colors` : "Wallpaper applied");
      } catch (err) {
        this._toast?.error(err?.message || "Could not apply wallpaper");
      } finally {
        e.target.value = "";
      }
    });

    document.getElementById("applyWallpaperUrlBtn")?.addEventListener("click", async () => {
      const url = document.getElementById("wallpaperUrlInput")?.value.trim();
      if (!url) return this._toast?.error("Paste an image URL first");
      try {
        const cols = await this._theme.applyWallpaperUrl(url);
        this._toast?.show(cols ? `Wallpaper URL applied — extracted ${cols.length} colors` : "Wallpaper URL applied");
      } catch (err) { this._toast?.error(err.message); }
    });

    document.getElementById("clearWallpaperBtn")?.addEventListener("click", () => {
      this._theme.clearWallpaper();
      this._toast?.show("Wallpaper cleared");
    });

    document.getElementById("wpOpacitySlider")?.addEventListener("input", (e) => {
      this._theme.setWallpaperControls({ overlayOpacity: Number(e.target.value) });
    });
    document.getElementById("wpBlurSlider")?.addEventListener("input", (e) => {
      this._theme.setWallpaperControls({ blurIntensity: Number(e.target.value) });
    });

    document.getElementById("fontChoiceSelect")?.addEventListener("change", (e) => {
      this._theme.setFontChoice(e.target.value);
      this._toast?.show("Typography preset saved");
    });

    document.getElementById("applyGoogleFontBtn")?.addEventListener("click", () => {
      const nm = document.getElementById("googleFontInput")?.value.trim();
      if (!nm) return this._toast?.error("Enter a Google Font name");
      this._theme.setGoogleFont(nm);
      this._toast?.show(`Loaded font: ${nm}`);
    });

    document.getElementById("customFontFile")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try {
        const name = await this._theme.uploadCustomFont(f);
        this._toast?.show(`Custom font "${name}" installed & saved`);
      } catch (err) {
        this._toast?.error(err?.message || "Could not load custom font");
      } finally {
        e.target.value = "";
      }
    });
  }

  _renderPresets() {
    const grid = document.getElementById("presetGrid");
    if (!grid) return;
    const active = this._theme.currentPreset;
    grid.innerHTML = this._theme.presets.map(p => `
      <button type="button" class="preset-btn ${p.id === active ? "active" : ""}" data-preset-id="${esc(p.id)}">
        <span class="preset-bar">${p.colors.map(c => `<span style="background:${esc(c)}"></span>`).join("")}</span>
        <span>
          <strong style="display:block;font-size:0.86rem;">${esc(p.name)}</strong>
          <small style="color:var(--muted);font-size:0.7rem;">${esc(p.desc)}</small>
        </span>
      </button>`).join("");
  }

  _mountSavedThemesUI() {
    const grid = document.getElementById("presetGrid");
    if (!grid || document.getElementById("savedThemesSection")) return;
    const sec = document.createElement("div");
    sec.id = "savedThemesSection";
    sec.style.cssText = "margin-top:16px;padding-top:14px;border-top:1px solid var(--border);";
    sec.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <div>
          <span class="eyebrow">Custom Library</span>
          <strong style="display:block;font-size:0.95rem;">My Saved Themes</strong>
        </div>
        <div style="display:flex;gap:6px;align-items:center;">
          <input id="saveThemeNameInput" class="input" type="text" placeholder="Name this theme…" style="width:170px;padding:6px 10px;font-size:0.78rem;" />
          <button type="button" id="saveCurrentThemeBtn" class="btn btn-primary btn-sm">Save Theme</button>
        </div>
      </div>
      <div id="savedThemesGrid" class="preset-grid"></div>
    `;
    grid.after(sec);

    sec.querySelector("#saveCurrentThemeBtn")?.addEventListener("click", () => {
      const inp = sec.querySelector("#saveThemeNameInput");
      const saved = this._theme.saveCurrentTheme(inp?.value || "");
      if (inp) inp.value = "";
      this._renderSavedThemes();
      this._toast?.show(`Saved theme "${saved.name}" — apply it anytime`);
    });

    const savedGrid = sec.querySelector("#savedThemesGrid");
    savedGrid?.addEventListener("click", (e) => {
      const del = e.target.closest("[data-del-saved-theme]");
      if (del) {
        e.stopPropagation();
        this._theme.deleteSavedTheme(del.dataset.delSavedTheme);
        this._renderSavedThemes();
        this._toast?.show("Saved theme removed");
        return;
      }
      const btn = e.target.closest("[data-apply-saved-theme]");
      if (!btn) return;
      const applied = this._theme.applySavedTheme(btn.dataset.applySavedTheme);
      if (applied) {
        this._renderPresets();
        this._renderSavedThemes();
        this._toast?.show(`Applied saved theme "${applied.name}"`);
      }
    });
    savedGrid?.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const btn = e.target.closest("[data-apply-saved-theme]");
      if (!btn || e.target.closest("[data-del-saved-theme]")) return;
      e.preventDefault();
      btn.click();
    });

    this._renderSavedThemes();
  }

  _renderSavedThemes() {
    const el = document.getElementById("savedThemesGrid");
    if (!el) return;
    const list = this._theme.getSavedThemes();
    if (!list.length) {
      el.innerHTML = `<p style="margin:0;color:var(--muted);font-size:0.78rem;grid-column:1/-1;">No saved themes yet. Customize colors, mode, font, or wallpaper, then click <strong>Save Theme</strong> to store it for later.</p>`;
      return;
    }
    el.innerHTML = list.map(t => `
      <div class="preset-btn ${this._theme.state.activeSavedThemeId === t.id ? "active" : ""}" data-apply-saved-theme="${esc(t.id)}" role="button" tabindex="0" style="position:relative;cursor:pointer;">
        <span class="preset-bar">${(t.colors || []).slice(0, 5).map(c => `<span style="background:${/^#[0-9a-f]{3,8}$/i.test(String(c || "")) ? esc(c) : "var(--c1)"}"></span>`).join("")}</span>
        <span style="min-width:0;flex:1;">
          <strong style="display:block;font-size:0.84rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(t.name)}</strong>
          <small style="color:var(--muted);font-size:0.68rem;">${esc((t.state?.mode || "dark").toUpperCase())} · ${esc(t.state?.fontChoice || "editorial")}</small>
        </span>
        <button type="button" class="btn btn-icon" data-del-saved-theme="${esc(t.id)}" aria-label="Delete saved theme" title="Delete" style="width:24px;height:24px;font-size:0.85rem;">&times;</button>
      </div>
    `).join("");
  }
}
