/* ==========================================================================
   spatial/dashboard-scene.js — 3D Financial Vault Core, Orbital Gyro & Shards
   ========================================================================== */
import * as THREE from "../vendor/three.module.min.js";
import { SpatialEngine } from "./webgl-engine.js";
import { createLiquidMineralMaterial, createScanRingMaterial } from "./shaders.js";

export class DashboardSpatialScene {
  constructor(bus) {
    this.bus = bus;
    this.engine = new SpatialEngine("spatialCanvas");
    if (!this.engine.active) return;

    this.root = new THREE.Group();
    this.engine.scene.add(this.root);

    this._energySpeed = 1.0;
    this._bursts = [];
    this._buildVault();
    this._buildShards();
    this._buildParticleBurstPool();
    this._syncTheme();

    bus?.on("theme:changed", () => requestAnimationFrame(() => this._syncTheme()));
    bus?.on("finance:updated", ({ expenses = [], incomes = [] } = {}) => {
      const inc = incomes.reduce((s, x) => s + Number(x.amount || 0), 0);
      const exp = expenses.reduce((s, x) => s + Number(x.amount || 0), 0);
      this._energySpeed = inc >= exp ? 1.1 : 1.45;
      if (this.coreMat) this.coreMat.uniforms.uPulse.value = inc >= exp ? 0.95 : 1.3;
    });
    bus?.on("spatial:burst", () => this.triggerBurst());

    window.addEventListener("keydown", (e) => {
      if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) {
        if (document.body.classList.contains("spatial-inspect")) {
          e.preventDefault();
          this.triggerBurst();
        }
      }
    });

    this.engine.canvas.addEventListener("click", () => {
      if (document.body.classList.contains("spatial-inspect")) this.triggerBurst();
    });

    this.engine.onUpdate((t, dt) => this._update(t, dt));
  }

  _buildVault() {
    const c = this.engine.readThemeColors();
    this.coreMat = createLiquidMineralMaterial(c);
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 24), this.coreMat);
    this.root.add(this.core);

    // Outer metallic geodesic cage
    this.cageMat = new THREE.MeshStandardMaterial({
      color: c.primary,
      metalness: 0.85,
      roughness: 0.18,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
    });
    this.cage = new THREE.Mesh(new THREE.IcosahedronGeometry(2.38, 1), this.cageMat);
    this.root.add(this.cage);

    // Dual Gyroscopic Orbital Rings + Holographic Scan Ring
    this.ringMat = new THREE.MeshPhysicalMaterial({
      color: c.secondary,
      metalness: 0.9,
      roughness: 0.12,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.72,
    });
    this.ring1 = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.032, 20, 128), this.ringMat);
    this.ring1.rotation.set(Math.PI * 0.36, Math.PI * 0.14, 0);

    this.ring2 = new THREE.Mesh(new THREE.TorusGeometry(3.65, 0.022, 16, 128), this.ringMat);
    this.ring2.rotation.set(-Math.PI * 0.28, Math.PI * 0.42, 0.3);

    this.scanMat = createScanRingMaterial({ color: c.primary });
    this.scanRing = new THREE.Mesh(new THREE.RingGeometry(2.72, 2.95, 96), this.scanMat);
    this.scanRing.rotation.x = Math.PI * 0.42;

    this.root.add(this.ring1, this.ring2, this.scanRing);
  }

  _buildShards() {
    const count = 160;
    const geo = new THREE.OctahedronGeometry(0.11, 0);
    this.shardMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0.72,
      roughness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.85,
    });
    this.shards = new THREE.InstancedMesh(geo, this.shardMat, count);
    this._shardMeta = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < count; i++) {
      const radius = 3.8 + Math.random() * 8.5;
      const theta = Math.random() * Math.PI * 2;
      const phi = (Math.random() - 0.5) * Math.PI * 0.9;
      const speed = (0.06 + Math.random() * 0.16) * (Math.random() > 0.5 ? 1 : -1);
      const scale = 0.45 + Math.random() * 1.25;
      this._shardMeta.push({ radius, theta, phi, speed, scale, phase: Math.random() * 6.28 });
      dummy.position.set(
        Math.cos(theta) * Math.cos(phi) * radius,
        Math.sin(phi) * radius * 0.65,
        Math.sin(theta) * Math.cos(phi) * radius - 1.5
      );
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      this.shards.setMatrixAt(i, dummy.matrix);
      const shardPalette = [0x3b82f6, 0x10b981, 0xf43f5e, 0xeab308, 0x06b6d4, 0xec4899];
      this.shards.setColorAt(i, new THREE.Color(shardPalette[i % shardPalette.length]));
    }
    this.engine.scene.add(this.shards);
    this._dummy = dummy;
  }

  _buildParticleBurstPool() {
    const count = 90;
    const pos = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      pos[i * 3] = pos[i * 3 + 1] = pos[i * 3 + 2] = 0;
      vel.push(new THREE.Vector3());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.burstMat = new THREE.PointsMaterial({
      color: 0x5eead4,
      size: 0.12,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.burstPoints = new THREE.Points(geo, this.burstMat);
    this.burstVel = vel;
    this.burstLife = 0;
    this.root.add(this.burstPoints);
  }

  triggerBurst() {
    const arr = this.burstPoints.geometry.attributes.position.array;
    for (let i = 0; i < this.burstVel.length; i++) {
      arr[i * 3] = arr[i * 3 + 1] = arr[i * 3 + 2] = 0;
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      this.burstVel[i].copy(dir).multiplyScalar(3.5 + Math.random() * 5.0);
    }
    this.burstPoints.geometry.attributes.position.needsUpdate = true;
    this.burstLife = 1.0;
    this.burstMat.opacity = 1.0;
  }

  _syncTheme() {
    this.engine.applyThemeColors();
    const c = this.engine.readThemeColors();
    if (this.coreMat) {
      this.coreMat.uniforms.uPrimary.value.set(c.primary);
      this.coreMat.uniforms.uSecondary.value.set(c.secondary);
      this.coreMat.uniforms.uAccent.value.set(c.accent);
    }
    if (this.cageMat) this.cageMat.color.set(c.primary);
    if (this.ringMat) this.ringMat.color.set(c.secondary);
    if (this.scanMat) this.scanMat.uniforms.uColor.value.set(c.primary);
    
    if (this.burstMat) this.burstMat.color.set(c.primary);
    this._syncShardPalette();
  }

  _syncShardPalette() {
    if (!this.shards) return;
    const cs = getComputedStyle(document.documentElement);
    const pal = [1, 2, 3, 4, 5].map(i => new THREE.Color(cs.getPropertyValue(`--c${i}`).trim() || "#d4ae6d"));
    for (let i = 0; i < this._shardMeta.length; i++) {
      this.shards.setColorAt(i, pal[i % pal.length]);
    }
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
  }

  _update(t, dt) {
    const { pointer, scrollRatio, drag, camera } = this.engine;
    const sp = this._energySpeed;

    this.coreMat.uniforms.uTime.value = t * sp;
    this.scanMat.uniforms.uTime.value = t;

    // Position sculpture elegantly to frame the cockpit on desktop and center in inspect mode
    const inspect = document.body.classList.contains("spatial-inspect");
    const targetX = inspect ? 0 : (window.innerWidth > 900 ? 2.55 : 0);
    const targetY = inspect ? 0 : (0.45 - scrollRatio * 1.4);
    this.root.position.x += (targetX - this.root.position.x) * 0.06;
    this.root.position.y += (targetY - this.root.position.y) * 0.06;

    this.root.rotation.y = t * 0.14 * sp + drag.rotY + pointer.x * 0.25;
    this.root.rotation.x = Math.sin(t * 0.22) * 0.08 + drag.rotX - pointer.y * 0.18;

    this.cage.rotation.y = -t * 0.11;
    this.cage.rotation.z = t * 0.07;
    this.ring1.rotation.z = t * 0.28 * sp;
    this.ring2.rotation.z = -t * 0.21 * sp;
    this.scanRing.rotation.z = -t * 0.16;

    // Smooth camera parallax + scroll depth glide
    const targetCamZ = inspect ? 7.6 : 9.4 + scrollRatio * 2.2;
    camera.position.x += (pointer.x * 0.9 - camera.position.x) * 0.045;
    camera.position.y += (pointer.y * 0.55 + 0.2 - camera.position.y) * 0.045;
    camera.position.z += (targetCamZ - camera.position.z) * 0.05;
    camera.lookAt(inspect ? 0 : 0.6, -scrollRatio * 0.6, 0);

    // Orbit 160 instanced mineral shards
    for (let i = 0; i < this._shardMeta.length; i++) {
      const m = this._shardMeta[i];
      const ang = m.theta + t * m.speed;
      this._dummy.position.set(
        Math.cos(ang) * Math.cos(m.phi) * m.radius,
        Math.sin(m.phi) * m.radius * 0.65 + Math.sin(t + m.phase) * 0.18,
        Math.sin(ang) * Math.cos(m.phi) * m.radius - 1.5
      );
      this._dummy.rotation.set(t * 0.5 + m.phase, t * 0.7, m.phase);
      this._dummy.scale.setScalar(m.scale);
      this._dummy.updateMatrix();
      this.shards.setMatrixAt(i, this._dummy.matrix);
    }
    this.shards.instanceMatrix.needsUpdate = true;

    // Update 3D burst particles
    if (this.burstLife > 0) {
      this.burstLife = Math.max(0, this.burstLife - dt * 1.15);
      const arr = this.burstPoints.geometry.attributes.position.array;
      for (let i = 0; i < this.burstVel.length; i++) {
        arr[i * 3]     += this.burstVel[i].x * dt;
        arr[i * 3 + 1] += this.burstVel[i].y * dt;
        arr[i * 3 + 2] += this.burstVel[i].z * dt;
        this.burstVel[i].multiplyScalar(0.96);
      }
      this.burstPoints.geometry.attributes.position.needsUpdate = true;
      this.burstMat.opacity = this.burstLife;
    }
  }
}
