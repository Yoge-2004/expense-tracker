/**
 * @module spatial/webgl-engine
 * @description Core Three.js Spatial Renderer + Procedural Studio HDRI
 * @exports SpatialEngine
 */
import * as THREE from "../vendor/three.module.min.js";

export class SpatialEngine {
  constructor(canvasId = "spatialCanvas", { inspectOnly = false } = {}) {
    this.canvas = document.getElementById(canvasId);
    this.active = false;
    this.inspectOnly = inspectOnly;
    this.pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    this.drag = { active: false, x: 0, y: 0, rotX: 0, rotY: 0 };
    this.scrollRatio = 0;
    this._updaters = new Set();
    this._raf = 0;

    if (!this.canvas || window.innerWidth <= 900 || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) || (navigator.deviceMemory && navigator.deviceMemory <= 2) || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { if (this.canvas) this.canvas.style.display = "none"; return; }
    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: true,
        powerPreference: "low-power",
      });
    } catch {
      return;
    }

    this.active = true;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 120);
    this.camera.position.set(0, 0.25, 9.2);

    this.clock = new THREE.Clock();
    this._setupLightsAndHDRI();
    this._bindEvents();
    if (this.inspectOnly) {
      this.canvas.style.opacity = "0";
      this.canvas.style.transition = "opacity 0.28s ease";
      this._observeInspectState();
    } else {
      this._loop();
    }
  }

  _observeInspectState() {
    const sync = () => {
      const show = document.body.classList.contains("spatial-inspect");
      this.canvas.style.opacity = show ? "1" : "0";
      if (show && !this._raf) {
        this.clock.getDelta();
        this._loop();
      } else if (!show && this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = 0;
      }
    };
    this._inspectObs = new MutationObserver(sync);
    this._inspectObs.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    sync();
  }

  _setupLightsAndHDRI() {
    // Procedural studio environment for crisp metallic/crystal reflections
    // v78: skipped heavy PMREM cubemap bake for instant page boot

    this.ambient = new THREE.AmbientLight(0xdffbf6, 0.65);
    this.keyLight = new THREE.DirectionalLight(0x5eead4, 2.2);
    this.keyLight.position.set(5, 6, 7);
    this.rimLight = new THREE.PointLight(0x7dd3fc, 18, 28);
    this.rimLight.position.set(-5, -3, 5);
    this.accentLight = new THREE.PointLight(0xfb7185, 10, 24);
    this.accentLight.position.set(4, -4, 3);
    this.scene.add(this.ambient, this.keyLight, this.rimLight, this.accentLight);
  }

  readThemeColors() {
    const cs = getComputedStyle(document.documentElement);
    return {
      bg:        cs.getPropertyValue("--scene-bg").trim() || "#040b0c",
      primary:   cs.getPropertyValue("--scene-primary").trim() || "#5eead4",
      secondary: cs.getPropertyValue("--scene-secondary").trim() || "#7dd3fc",
      accent:    cs.getPropertyValue("--scene-accent").trim() || "#fb7185",
      isLight:   document.documentElement.getAttribute("data-theme") === "light",
    };
  }

  applyThemeColors() {
    if (!this.active) return;
    const c = this.readThemeColors();
    this.keyLight.color.set(c.primary);
    this.rimLight.color.set(c.secondary);
    this.accentLight.color.set(c.accent);
    this.ambient.intensity = c.isLight ? 1.1 : 0.65;
    this.renderer.toneMappingExposure = c.isLight ? 1.05 : 1.18;
  }

  onUpdate(fn) {
    this._updaters.add(fn);
    return () => this._updaters.delete(fn);
  }

  _bindEvents() {
    window.addEventListener("resize", () => {
      if (!this.active) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    });

    window.addEventListener("pointermove", (e) => {
      this.pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
      if (this.drag.active) {
        this.drag.rotY += (e.clientX - this.drag.x) * 0.006;
        this.drag.rotX += (e.clientY - this.drag.y) * 0.006;
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
      }
    }, { passive: true });

    this.canvas.addEventListener("pointerdown", (e) => {
      this.drag.active = true;
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
    });
    window.addEventListener("pointerup", () => { this.drag.active = false; });

    let cachedMaxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    window.addEventListener("resize", () => {
      cachedMaxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    }, { passive: true });
    window.addEventListener("scroll", () => {
      this.scrollRatio = Math.min(1, Math.max(0, window.scrollY / cachedMaxScroll));
    }, { passive: true });

    document.addEventListener("visibilitychange", () => {
      if (!this.active) return;
      if (document.hidden) {
        if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      } else if (!this._raf && (!this.inspectOnly || document.body.classList.contains("spatial-inspect"))) {
        this.clock.getDelta();
        this._loop();
      }
    });

    window.addEventListener("pagehide", () => this.dispose(), { once: true });
  }

  dispose() {
    this.active = false;
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
    if (this._inspectObs) { this._inspectObs.disconnect(); this._inspectObs = null; }
    this._updaters.clear();
    try { this.renderer?.dispose(); } catch {}
  }

  _loop() {
    if (!this.active) return;
    if (document.hidden || (this.inspectOnly && !document.body.classList.contains("spatial-inspect"))) {
      this._raf = 0;
      return;
    }
    this._raf = requestAnimationFrame(() => this._loop());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (document.body.classList.contains("has-wallpaper") && !document.body.classList.contains("spatial-inspect")) return;
    const t = this.clock.getElapsedTime();

    this.pointer.x += (this.pointer.tx - this.pointer.x) * 0.06;
    this.pointer.y += (this.pointer.ty - this.pointer.y) * 0.06;

    for (const fn of this._updaters) fn(t, dt);
    this.renderer.render(this.scene, this.camera);
  }
}
