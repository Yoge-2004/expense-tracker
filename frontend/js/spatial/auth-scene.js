/* ==========================================================================
   spatial/auth-scene.js — 3D Holographic Vault Gate for Auth Pages
   ========================================================================== */
import * as THREE from "../vendor/three.module.min.js";
import { SpatialEngine } from "./webgl-engine.js";
import { createLiquidMineralMaterial, createScanRingMaterial } from "./shaders.js";

export function mountAuthSpatialScene() {
  const engine = new SpatialEngine("spatialCanvas");
  if (!engine.active) return null;

  const c = engine.readThemeColors();
  const group = new THREE.Group();
  engine.scene.add(group);

  const knotMat = createLiquidMineralMaterial(c);
  const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(1.42, 0.36, 180, 32), knotMat);
  group.add(knot);

  const ringMat = createScanRingMaterial({ color: c.primary });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.85, 96), ringMat);
  ring.rotation.x = Math.PI * 0.38;
  group.add(ring);

  const outerMat = new THREE.MeshPhysicalMaterial({
    color: c.secondary,
    metalness: 0.9,
    roughness: 0.14,
    wireframe: true,
    transparent: true,
    opacity: 0.22,
  });
  const outer = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 2), outerMat);
  group.add(outer);

  // Floating ambient crystal dust
  const ptsCount = 320;
  const pos = new Float32Array(ptsCount * 3);
  for (let i = 0; i < ptsCount; i++) {
    pos[i * 3]     = (Math.random() - 0.5) * 18;
    pos[i * 3 + 1] = (Math.random() - 0.5) * 12;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 14 - 2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: c.primary, size: 0.06, transparent: true, opacity: 0.55 }));
  engine.scene.add(dust);

  engine.onUpdate((t) => {
    knotMat.uniforms.uTime.value = t;
    ringMat.uniforms.uTime.value = t;
    group.position.x = window.innerWidth > 900 ? -2.2 : 0;
    group.rotation.y = t * 0.22 + engine.pointer.x * 0.35;
    group.rotation.x = t * 0.12 - engine.pointer.y * 0.25;
    outer.rotation.y = -t * 0.14;
    dust.rotation.y = t * 0.02;
    engine.camera.position.x += (engine.pointer.x * 0.7 - engine.camera.position.x) * 0.05;
    engine.camera.position.y += (engine.pointer.y * 0.5 - engine.camera.position.y) * 0.05;
    engine.camera.lookAt(window.innerWidth > 900 ? -0.6 : 0, 0, 0);
  });

  return engine;
}
