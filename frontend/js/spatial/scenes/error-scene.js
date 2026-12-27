/**
 * @module spatial/error-scene
 * @description 6 Bespoke Interactive 3D Financial Error Worlds (404, 403, 500, 502, 503, 400).
 * @exports mountErrorSpatialScene
 */
import * as THREE from "../../vendor/three.module.min.js";
import { SpatialEngine } from "../webgl-engine.js";
import {
  buildBridgeWorld,
  buildGearsWorld,
  buildPayloadCubeWorld,
  buildScalesWorld,
} from "./error-scene-worlds.js";

function buildVaultWorld(engine, root, mats) {
  const { matPrimary, matSec, matAccent, matDark } = mats;
  const vaultFrame = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.26, 20, 64), matDark);
  const vaultRim = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.06, 16, 64), matPrimary);
  vaultRim.position.z = 0.24;

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-2.15, 0, 0);
  const doorDisk = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.22, 48), matDark);
  doorDisk.rotation.x = Math.PI / 2;
  doorDisk.position.x = 2.15;
  const handleRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 12, 32), matPrimary);
  handleRing.position.set(2.15, 0, 0.18);
  doorPivot.add(doorDisk, handleRing);
  doorPivot.rotation.y = -1.05;
  root.add(vaultFrame, vaultRim, doorPivot);

  const coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.055, 28);
  const cardGeo = new THREE.BoxGeometry(0.56, 0.36, 0.03);
  const items = [];
  for (let i = 0; i < 56; i++) {
    const isCard = i % 5 === 0;
    const m = new THREE.Mesh(isCard ? cardGeo : coinGeo, isCard ? matSec : (i % 3 === 0 ? matPrimary : matAccent));
    const base = new THREE.Vector3((Math.random() - 0.5) * 9.5, (Math.random() - 0.5) * 6.0, (Math.random() - 0.35) * 5.0);
    m.position.copy(base);
    root.add(m);
    items.push({ mesh: m, base, phase: Math.random() * 6.28, speed: 0.6 + Math.random() * 1.1 });
  }

  let magnetOn = false;
  let magnetAmt = 0;
  engine.onUpdate((t) => {
    magnetAmt += ((magnetOn ? 1 : 0) - magnetAmt) * 0.06;
    doorPivot.rotation.y = -1.05 + magnetAmt * 0.65 + Math.sin(t * 0.7) * 0.05;
    handleRing.rotation.z = t * (magnetOn ? 2.8 : 0.4);
    items.forEach((it, idx) => {
      const swirlA = t * it.speed * 1.4 + idx * 0.3;
      const vortexPos = new THREE.Vector3(Math.cos(swirlA) * 1.1, Math.sin(swirlA) * 1.1, Math.sin(swirlA * 0.5) * 0.6);
      it.mesh.position.lerpVectors(it.base, vortexPos, magnetAmt);
      it.mesh.position.y += Math.sin(t * it.speed + it.phase) * 0.18 * (1 - magnetAmt);
      it.mesh.rotation.set(t * it.speed, t * 0.9 + it.phase, it.phase);
    });
  });

  return () => { magnetOn = !magnetOn; };
}

function buildDialWorld(engine, root, mats) {
  const { matPrimary, matSec, matAccent, matDark } = mats;
  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.65, 0.35, 64), matDark);
  basePlate.rotation.x = Math.PI / 2;
  root.add(basePlate);

  const dialOuter = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.14, 18, 64), matAccent);
  const dialMid = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.12, 18, 64), matPrimary);
  const dialCore = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.48, 36), matSec);
  dialCore.rotation.x = Math.PI / 2;
  dialCore.position.z = 0.22;

  const bolts = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.85, 16), matPrimary);
    b.position.set(Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0.05);
    b.rotation.z = a - Math.PI / 2;
    root.add(b);
    bolts.push({ mesh: b, angle: a });
  }

  const tickGroup = new THREE.Group();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.05, i % 3 === 0 ? 0.28 : 0.15, 0.08), matPrimary);
    tick.position.set(Math.cos(a) * 1.82, Math.sin(a) * 1.82, 0.22);
    tick.rotation.z = a - Math.PI / 2;
    tickGroup.add(tick);
  }
  root.add(dialOuter, dialMid, dialCore, tickGroup);

  let spinVel = 0.15;
  let boltPulse = 0;
  engine.onUpdate((t, dt) => {
    spinVel = Math.max(0.18, spinVel * 0.965);
    boltPulse = Math.max(0, boltPulse - dt * 1.8);
    tickGroup.rotation.z -= spinVel * dt;
    dialMid.rotation.z += spinVel * 0.65 * dt;
    bolts.forEach(b => {
      const r = 2.55 + Math.sin(boltPulse * Math.PI) * 0.38;
      b.mesh.position.set(Math.cos(b.angle) * r, Math.sin(b.angle) * r, 0.05);
    });
  });

  return () => { spinVel = 6.2; boltPulse = 1.0; };
}

/**
 * Mounts a lightweight WebGL spatial backdrop tailored to the active HTTP error status code.
 *
 * @param {number} [code=404] - HTTP status code (`400`, `403`, `404`, `500`, `502`, `503`).
 * @returns {SpatialEngine|null} Active spatial engine instance, or null if WebGL is unavailable.
 */
export function mountErrorSpatialScene(code = 404) {
  document.body.classList.add("spatial-interactive");
  const engine = new SpatialEngine("spatialCanvas");
  if (!engine.active) return null;

  const c = engine.readThemeColors();
  const root = new THREE.Group();
  engine.scene.add(root);

  const mats = {
    matPrimary: new THREE.MeshPhysicalMaterial({ color: c.primary, metalness: 0.85, roughness: 0.16, clearcoat: 1.0 }),
    matSec: new THREE.MeshPhysicalMaterial({ color: c.secondary, metalness: 0.82, roughness: 0.2, clearcoat: 0.8 }),
    matAccent: new THREE.MeshPhysicalMaterial({ color: c.accent, metalness: 0.78, roughness: 0.22, clearcoat: 0.9 }),
    matDark: new THREE.MeshPhysicalMaterial({ color: 0x102226, metalness: 0.88, roughness: 0.26, clearcoat: 0.6 }),
    matGlass: new THREE.MeshPhysicalMaterial({ color: c.primary, metalness: 0.15, roughness: 0.08, transmission: 0.45, transparent: true, opacity: 0.65 }),
  };

  let triggerAction = () => {};
  if (code === 404) triggerAction = buildVaultWorld(engine, root, mats);
  else if (code === 403) triggerAction = buildDialWorld(engine, root, mats);
  else if (code === 500) triggerAction = buildGearsWorld(engine, root, mats, c);
  else if (code === 502) triggerAction = buildBridgeWorld(engine, root, mats);
  else if (code === 503) triggerAction = buildScalesWorld(engine, root, mats);
  else triggerAction = buildPayloadCubeWorld(engine, root, mats);

  document.getElementById("errorActionBtn")?.addEventListener("click", () => triggerAction());
  engine.canvas.addEventListener("click", () => triggerAction());

  engine.onUpdate((t) => {
    root.rotation.y = Math.sin(t * 0.25) * 0.22 + engine.drag.rotY + engine.pointer.x * 0.35;
    root.rotation.x = engine.drag.rotX - engine.pointer.y * 0.2;
    engine.camera.position.x += (engine.pointer.x * 0.9 - engine.camera.position.x) * 0.05;
    engine.camera.position.y += (engine.pointer.y * 0.55 - engine.camera.position.y) * 0.05;
    engine.camera.lookAt(0, 0, 0);
  });

  return engine;
}
