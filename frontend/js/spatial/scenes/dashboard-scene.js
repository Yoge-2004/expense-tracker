/**
 * @module spatial/dashboard-scene
 * @description Restrained Obsidian Vault (Inspect-Mode Only) Zero background geometry noise during everyday cockpit work; 0% idle GPU.
 * @exports DashboardSpatialScene
 */
import * as THREE from "../../vendor/three.module.min.js";
import { SpatialEngine } from "../webgl-engine.js";

export class DashboardSpatialScene {
  constructor(bus) {
    this.bus = bus;
    this.engine = null;
    this._mounted = false;

    const tryMount = () => {
      if (this._mounted || !document.body.classList.contains("spatial-inspect")) return;
      this._mounted = true;
      this.engine = new SpatialEngine("spatialCanvas", { inspectOnly: true });
      if (!this.engine.active) return;

      this.root = new THREE.Group();
      this.engine.scene.add(this.root);

      this._buildVault();
      this._syncTheme();
      this.engine.onUpdate((t) => this._update(t));
    };

    this._obs = new MutationObserver(tryMount);
    this._obs.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    tryMount();

    bus?.on("theme:changed", () => { if (this._mounted && this.engine?.active) requestAnimationFrame(() => this._syncTheme()); });
    bus?.on("spatial:burst", () => { if (this._mounted && this.engine?.active) this.triggerBurst(); });
  }

  _buildVault() {
    const c = this.engine.readThemeColors();
    this.coreMat = new THREE.MeshPhysicalMaterial({
      color: c.bg,
      metalness: 0.72,
      roughness: 0.22,
      clearcoat: 0.9,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 0.92,
    });
    this.core = new THREE.Mesh(new THREE.SphereGeometry(1.72, 64, 64), this.coreMat);
    this.root.add(this.core);

    this.ringMat = new THREE.MeshStandardMaterial({
      color: c.secondary,
      metalness: 0.9,
      roughness: 0.26,
      transparent: true,
      opacity: 0.58,
    });
    this.ring1 = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.012, 16, 128), this.ringMat);
    this.ring1.rotation.set(Math.PI * 0.42, Math.PI * 0.12, 0);

    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.25, 0.008, 12, 128), this.ringMat);
    this.ring2.rotation.set(-Math.PI * 0.34, Math.PI * 0.36, 0.2);

    this.root.add(this.ring1, this.ring2);
  }

  triggerBurst() {
    // Intentionally calm: subtle rotation pulse instead of cheap confetti bursts.
    if (this.core) this.core.rotation.y += 0.35;
  }

  _syncTheme() {
    this.engine.applyThemeColors();
    const c = this.engine.readThemeColors();
    if (this.coreMat) this.coreMat.color.set(c.primary).multiplyScalar(0.28);
    if (this.ringMat) this.ringMat.color.set(c.secondary);
  }

  _update(t) {
    const { pointer, drag, camera } = this.engine;
    this.root.position.set(0, 0, 0);
    this.root.rotation.y = t * 0.08 + drag.rotY + pointer.x * 0.22;
    this.root.rotation.x = Math.sin(t * 0.16) * 0.04 + drag.rotX - pointer.y * 0.14;
    this.ring1.rotation.z = t * 0.08;
    this.ring2.rotation.z = -t * 0.05;
    camera.position.x += (pointer.x * 0.45 - camera.position.x) * 0.04;
    camera.position.y += (pointer.y * 0.32 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);
  }
}
