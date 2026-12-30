/**
 * @module spatial/ring-3d
 * @description Exact 100% Outflow 3D Allocation Ring (Largest Remainder)
 * @exports AllocationRing3D
 */
import * as THREE from "../vendor/three.module.min.js";
import { esc, formatMoney } from "../core/formatters.js";

export class AllocationRing3D {
  constructor(bus) {
    this._bus = bus;
    this._canvas = document.getElementById("ringCanvas");
    this._legend = document.getElementById("ringLegend");
    this._activeCat = "ALL";
    this._segs = [];
    this._lastExpenses = [];
    this._currency = "INR";

    if (!this._canvas) return;
    try {
      this._renderer = new THREE.WebGLRenderer({ canvas: this._canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    } catch { return; }

    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this._scene = new THREE.Scene();
    this._camera = new THREE.PerspectiveCamera(36, 1.8, 0.1, 100);
    this._camera.position.set(0, 2.85, 4.35);
    this._camera.lookAt(0, -0.08, 0);

    this._scene.add(new THREE.AmbientLight(0xffffff, 1.0));
    const sun = new THREE.DirectionalLight(0xffffff, 2.0);
    sun.position.set(4, 7, 5);
    this._scene.add(sun);

    this._group = new THREE.Group();
    this._scene.add(this._group);
    this._halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.32, 0.016, 10, 56),
      new THREE.MeshStandardMaterial({ color: 0xc8a26c, metalness: 0.85, roughness: 0.25, transparent: true, opacity: 0.55 })
    );
    this._halo.rotation.x = Math.PI / 2;
    this._scene.add(this._halo);

    this._dragging = false; let px = 0;
    this._rotY = 0; this._lastFrameTs = 0;
    this._canvas.addEventListener("pointerdown", e => { this._dragging = true; px = e.clientX; });
    window.addEventListener("pointerup", () => { this._dragging = false; });
    window.addEventListener("pointermove", e => { if (this._dragging) { this._rotY += (e.clientX - px) * 0.01; px = e.clientX; } }, { passive: true });
    window.addEventListener("resize", () => this.resize());

    this._legend?.addEventListener("click", e => {
      const catLabel = e.target.closest('[data-idx]')?.querySelector('span:nth-child(2)')?.textContent?.trim(); if (catLabel) this._bus?.emit('spatial:filter-category', { category: catLabel });
      const btn = e.target.closest("[data-ring-cat]");
      if (!btn) return;
      const next = this._activeCat === btn.dataset.ringCat ? "ALL" : btn.dataset.ringCat;
      this.setActiveCategory(next);
      this._bus?.emit("ring:filter", next === "OTHER" ? "ALL" : next);
    });

    let _rt = 0; this._bus?.on("theme:changed", () => { clearTimeout(_rt); _rt = setTimeout(() => this.render(this._lastExpenses, this._currency), 130); });
    this.resize();

    this._visible = true;
    this._disposed = false;
    this._raf = 0;
    if ("IntersectionObserver" in window) {
      this._io = new IntersectionObserver(([entry]) => {
        this._visible = entry.isIntersecting;
        if (!this._visible) { if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; } }
        else if (!this._disposed && !document.hidden && !this._raf) { this._loop(); }
      }, { threshold: 0.01 });
      this._io.observe(this._canvas);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; } }
      else if (!this._disposed && this._visible && !this._raf) { this._loop(); }
    });
    window.addEventListener("pagehide", () => this.dispose(), { once: true });

    this._clock = new THREE.Clock();
    this._loop();
  }

  resize() {
    if (!this._renderer || !this._canvas) return;
    const w = this._canvas.clientWidth || 420;
    const h = this._canvas.clientHeight || 220;
    this._renderer.setSize(w, h, false);
    this._camera.aspect = w / h;
    this._camera.updateProjectionMatrix();
  }

  setActiveCategory(cat) {
    this._activeCat = cat || "ALL";
    this._legend?.querySelectorAll("[data-ring-cat]").forEach(b => b.classList.toggle("active", b.dataset.ringCat === this._activeCat));
  }

  render(expenses = [], currency = this._currency) {
    this._lastExpenses = expenses;
    this._currency = currency || "INR";
    const byCat = {};
    let grandTotal = 0;
    (expenses || []).forEach(x => {
      const amt = Math.max(0, Number(x.amount || 0));
      if (!amt) return;
      const c = (x.categoryName || x.category || "GENERAL").toUpperCase();
      byCat[c] = (byCat[c] || 0) + amt;
      grandTotal += amt;
    });

    const sorted = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    let grouped = sorted;
    if (sorted.length > 5) {
      const top4 = sorted.slice(0, 4);
      const otherSum = sorted.slice(4).reduce((s, [, v]) => s + v, 0);
      grouped = [...top4, ["OTHER", otherSum]];
    }

    // Exact 100% integer percentages using Largest Remainder Method
    let items;
    if (!grouped.length || grandTotal <= 0) {
      items = [{ key: "NO DATA", amt: 0, pct: 100, share: 1 }];
    } else {
      const raw = grouped.map(([key, amt]) => {
        const exact = (amt / grandTotal) * 100;
        return { key, amt, floor: Math.floor(exact), rem: exact - Math.floor(exact), share: amt / grandTotal };
      });
      let remUnits = 100 - raw.reduce((s, x) => s + x.floor, 0);
      raw.toSorted((a, b) => b.rem - a.rem).forEach(x => {
        if (remUnits > 0) { x.floor += 1; remUnits--; }
      });
      items = raw.map(x => ({ key: x.key, amt: x.amt, pct: x.floor, share: x.share }));
    }

    const _hudV = document.getElementById("ringHudVal");
    const _hudS = document.getElementById("ringHudSub");
    if (_hudV) _hudV.textContent = formatMoney(grandTotal, currency);
    if (_hudS) {
      const _top = items[0];
      _hudS.textContent = _top && grandTotal > 0 ? `${_top.key} · ${_top.pct}%` : "Drag to orbit";
    }
    if (!this._group) return;

    while (this._group.children.length) {
      const m = this._group.children.pop();
      m.geometry?.dispose(); m.material?.dispose();
    }
    this._segs = [];

    const cs = getComputedStyle(document.documentElement);
    const cols = [1, 2, 3, 4, 5].map(i => cs.getPropertyValue(`--c${i}`).trim() || "#4b9aab");

    const gap = items.length > 1 ? 0.055 : 0;
    const totalArc = Math.PI * 2 - gap * items.length;
    let acc = 0;

    items.forEach((it, i) => {
      const arc = Math.max(0.06, it.share * totalArc);
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(1.68, 0.19, 16, 48, arc),
        new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.42, metalness: 0.34 })
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.z = acc;
      acc += arc + gap;
      this._group.add(mesh);
      this._segs.push({ mesh, ...it, color: cols[i % cols.length] });
    });

    if (this._legend) {
      this._legend.innerHTML = this._segs.map(s => `
        <button type="button" class="leg-btn ${this._activeCat === s.key ? "active" : ""}" data-ring-cat="${esc(s.key)}" title="${esc(s.key)}: ${esc(formatMoney(s.amt, this._currency))} (${s.pct}%)">
          <span class="leg-dot" style="background:${s.color}"></span>${esc(s.key)} ${s.pct}%
        </button>`).join("");
    }
  }

  dispose() {
    this._disposed = true;
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    try { this._io?.disconnect(); } catch {}
    try { this._segs.forEach(s => { s.mesh?.geometry?.dispose(); s.mesh?.material?.dispose(); }); } catch {}
    try { this._halo?.geometry?.dispose(); this._halo?.material?.dispose(); } catch {}
    try { this._renderer?.dispose(); } catch {}
    try { this._renderer?.forceContextLoss?.(); } catch {}
    this._renderer = null;
  }

  _loop(ts = 0) {
    if (this._disposed || !this._renderer || !this._visible || document.hidden) { this._raf = 0; return; }
    this._raf = requestAnimationFrame((nextTs) => this._loop(nextTs));
    if (!this._dragging && ts && (ts - (this._lastFrameTs || 0)) < 42) return;
    this._lastFrameTs = ts;
    this._group.rotation.y = this._clock.getElapsedTime() * 0.24 + this._rotY;
    this._segs.forEach(s => {
      const targetY = this._activeCat === s.key ? 0.3 : 0;
      s.mesh.position.y += (targetY - s.mesh.position.y) * 0.16;
    });
    this._camera.lookAt(0, 0, 0);
    this._renderer.render(this._scene, this._camera);
  }
}
