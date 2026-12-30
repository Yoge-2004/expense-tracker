/**
 * @module spatial/cashflow-bars-3d
 * @description On-Demand Interactive 3D Cashflow Pillars: extruded Three.js 3D Inflow vs. Outflow
 * pillars over the last 6 months with orbit drag, raycaster HUD, and on-demand rendering.
 * @exports CashflowBars3D
 */
import * as THREE from "../../vendor/three.module.min.js";
import { formatMoney } from "../../core/formatters.js";
import {
  aggregateLastSixMonths,
  buildCashflowCardMarkup,
  buildCashflowPillars,
} from "./cashflow-bars-data.js";

export class CashflowBars3D {
  constructor(bus) {
    this._bus = bus;
    this._currency = "INR";
    this._months = [];
    this._pillars = [];
    this._yaw = -0.52;
    this._pitch = 0.48;
    this._targetYaw = -0.52;
    this._targetPitch = 0.48;
    this._animFrames = 0;
    this._hovered = null;

    this._mountCard();
    if (!this._canvas) return;

    try {
      this._renderer = new THREE.WebGLRenderer({ canvas: this._canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    } catch { return; }

    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this._scene = new THREE.Scene();
    this._camera = new THREE.PerspectiveCamera(38, 2.4, 0.1, 100);

    this._scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const key = new THREE.DirectionalLight(0xfff4df, 1.75);
    key.position.set(6, 11, 8);
    this._scene.add(key);
    const rim = new THREE.DirectionalLight(0x5eead4, 0.85);
    rim.position.set(-7, 6, -6);
    this._scene.add(rim);

    // Architectural grid plinth
    this._grid = new THREE.GridHelper(13, 13, 0x4b9aab, 0x22333b);
    this._grid.position.y = -0.02;
    this._scene.add(this._grid);

    this._group = new THREE.Group();
    this._scene.add(this._group);
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();

    this._bindInteractions();
    this._resize();
    this._bus?.on("theme:changed", () => setTimeout(() => { this._syncGridTheme(); this._renderOnce(); }, 90));
  }

  _mountCard() {
    const grid = document.querySelector('.charts-grid[data-group="analytics"], [data-group="analytics"] .charts-grid, .charts-grid');
    if (!grid || document.getElementById("cashflow3dCanvas")) return;

    const card = document.createElement("div");
    card.className = "card grid-span-all";
    card.id = "cashflow3dCard";
    card.innerHTML = buildCashflowCardMarkup();
    grid.prepend(card);
    this._canvas = card.querySelector("#cashflow3dCanvas");
    this._hud = card.querySelector("#cf3dHud");
    this._legend = card.querySelector("#cf3dMonthsLegend");
    card.querySelector("#cf3dResetBtn")?.addEventListener("click", () => {
      this._targetYaw = -0.52;
      this._targetPitch = 0.48;
      this._kickAnim(28);
    });
  }

  _syncGridTheme() {
    if (!this._grid) return;
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    const mats = Array.isArray(this._grid.material) ? this._grid.material : [this._grid.material];
    mats.forEach(m => { m.opacity = isLight ? 0.28 : 0.45; m.transparent = true; });
  }

  _resize() {
    if (!this._renderer || !this._canvas) return;
    const w = Math.max(260, this._canvas.clientWidth || 720);
    const h = Math.max(200, this._canvas.clientHeight || 255);
    this._renderer.setSize(w, h, false);
    this._camera.aspect = w / h;
    this._camera.updateProjectionMatrix();
    this._renderOnce();
  }

  _bindInteractions() {
    let dragging = false, moved = false, lx = 0, ly = 0;

    this._canvas.addEventListener("click", (e) => {
      if (moved || !this._raycaster || !this._camera || !this._pillars?.length) return;
      const rect = this._canvas.getBoundingClientRect();
      this._ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this._ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this._raycaster.setFromCamera(this._ndc, this._camera);
      const hits = this._raycaster.intersectObjects(this._pillars, false);
      if (hits.length && hits[0].object?.userData?.ym) {
        this._bus?.emit("spatial:filter-month", { month: hits[0].object.userData.ym, label: hits[0].object.userData.label || hits[0].object.userData.ym });
      }
    });
    this._canvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      moved = false;
      lx = e.clientX;
      ly = e.clientY;
      this._canvas.style.cursor = "grabbing";
      this._canvas.setPointerCapture?.(e.pointerId);
    });

    this._canvas.addEventListener("pointermove", (e) => {
      if (dragging) {
        const dx = e.clientX - lx;
        const dy = e.clientY - ly;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
        this._targetYaw -= dx * 0.0085;
        this._targetPitch = Math.max(0.18, Math.min(1.18, this._targetPitch + dy * 0.0065));
        lx = e.clientX;
        ly = e.clientY;
        this._kickAnim(16);
        return;
      }
      this._lastHoverEv = e;
      if (!this._pickRaf) {
        this._pickRaf = requestAnimationFrame(() => {
          this._pickRaf = 0;
          if (this._lastHoverEv) this._pickPillar(this._lastHoverEv);
        });
      }
    }, { passive: true });

    const endDrag = () => { dragging = false; this._canvas.style.cursor = "grab"; };
    this._canvas.addEventListener("pointerup", endDrag);
    this._canvas.addEventListener("pointercancel", endDrag);
    this._canvas.addEventListener("pointerleave", () => {
      endDrag();
      if (this._hovered) {
        this._hovered.material.emissiveIntensity = 0.14;
        this._hovered = null;
        this._renderOnce();
      }
    });

    if ("ResizeObserver" in window) {
      this._ro = new ResizeObserver(() => this._resize());
      this._ro.observe(this._canvas.parentElement);
    }
    window.addEventListener("pagehide", () => this.dispose(), { once: true });
  }

  _pickPillar(e) {
    if (!this._pillars.length) return;
    const r = this._canvas.getBoundingClientRect();
    this._ndc.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    this._ndc.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
    this._raycaster.setFromCamera(this._ndc, this._camera);
    const hits = this._raycaster.intersectObjects(this._pillars, false);
    const hit = hits[0]?.object || null;

    if (hit !== this._hovered) {
      if (this._hovered) this._hovered.material.emissiveIntensity = 0.14;
      this._hovered = hit;
      if (hit) {
        hit.material.emissiveIntensity = 0.55;
        const d = hit.userData;
        if (this._hud) {
          this._hud.textContent = `${d.label} · In ${formatMoney(d.inc, this._currency)} · Out ${formatMoney(d.exp, this._currency)} · Net ${d.inc - d.exp >= 0 ? "+" : ""}${formatMoney(d.inc - d.exp, this._currency)}`;
        }
      } else if (this._hud) {
        this._hud.textContent = "Hover any pillar to inspect";
      }
      this._renderOnce();
    }
  }

  render(snapshot = {}, currency = "INR") {
    if (!this._group) return;
    this._currency = currency || "INR";
    const months = aggregateLastSixMonths(snapshot);
    this._months = months;
    if (this._legend) this._legend.textContent = months.map(m => m.label).join("  ·  ");

    while (this._group.children.length) {
      const ch = this._group.children.pop();
      ch.geometry?.dispose();
      ch.material?.dispose();
    }
    this._hovered = null;
    this._pillars = buildCashflowPillars(months, this._group);

    this._syncGridTheme();
    this._kickAnim(24);
  }

  _kickAnim(frames = 20) {
    const running = this._animFrames > 0;
    this._animFrames = Math.max(this._animFrames, frames);
    if (!running) this._step();
  }

  _step() {
    if (this._animFrames <= 0) return;
    this._animFrames--;
    this._yaw += (this._targetYaw - this._yaw) * 0.18;
    this._pitch += (this._targetPitch - this._pitch) * 0.18;
    this._renderOnce();
    if (this._animFrames > 0) requestAnimationFrame(() => this._step());
  }

  _renderOnce() {
    if (!this._renderer) return;
    const dist = 10.6;
    const cx = Math.sin(this._yaw) * Math.cos(this._pitch) * dist;
    const cy = Math.sin(this._pitch) * dist + 1.2;
    const cz = Math.cos(this._yaw) * Math.cos(this._pitch) * dist;
    this._camera.position.set(cx, cy, cz);
    this._camera.lookAt(0, 1.2, 0);
    this._renderer.render(this._scene, this._camera);
  }

  dispose() {
    this._animFrames = 0;
    this._ro?.disconnect();
    this._ro = null;
    if (this._group) {
      while (this._group.children.length) {
        const ch = this._group.children.pop();
        ch.geometry?.dispose();
        ch.material?.dispose();
      }
    }
    if (this._grid) {
      this._grid.geometry?.dispose();
      const mats = Array.isArray(this._grid.material) ? this._grid.material : [this._grid.material];
      mats.forEach(m => m?.dispose());
    }
    try { this._renderer?.dispose(); } catch {}
    try { this._renderer?.forceContextLoss?.(); } catch {}
    this._renderer = null;
  }
}
