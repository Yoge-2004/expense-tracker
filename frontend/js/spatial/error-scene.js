/**
 * @module spatial/error-scene
 * @description 6 Bespoke Interactive 3D Financial Error Worlds 404: Open Vault & Zero-G Coin Vortex   | 403: 3D Mechanical Combination Dial 500: Interlocking Clockwork Gears      | 502: Twin-Tower Payment Bridge 503: 3D Physical Balance Scales        | 400: 3x3x3 Scrambled Payload Cube
 * @exports mountErrorSpatialScene
 */
import * as THREE from "../vendor/three.module.min.js";
import { SpatialEngine } from "./webgl-engine.js";

function createGearGeometry(teeth = 12, innerR = 0.35, outerR = 1.0, depth = 0.24) {
  const shape = new THREE.Shape();
  const step = (Math.PI * 2) / (teeth * 2);
  for (let i = 0; i < teeth * 2; i++) {
    const r = i % 2 === 0 ? outerR : outerR * 0.84;
    const a = i * step;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 });
}

/**
 * Mounts a lightweight WebGL spatial backdrop tailored to the active HTTP error status code.
 *
 * @param {number} [code=404] - HTTP status code (`400`, `403`, `404`, `500`, `502`, `503`).
 * @returns {Function|void} Optional cleanup callback to dispose WebGL resources.
 */
export function mountErrorSpatialScene(code = 404) {
  document.body.classList.add("spatial-interactive");
  const engine = new SpatialEngine("spatialCanvas");
  if (!engine.active) return null;

  const c = engine.readThemeColors();
  const root = new THREE.Group();
  engine.scene.add(root);

  const matPrimary = new THREE.MeshPhysicalMaterial({ color: c.primary, metalness: 0.85, roughness: 0.16, clearcoat: 1.0 });
  const matSec     = new THREE.MeshPhysicalMaterial({ color: c.secondary, metalness: 0.82, roughness: 0.2, clearcoat: 0.8 });
  const matAccent  = new THREE.MeshPhysicalMaterial({ color: c.accent, metalness: 0.78, roughness: 0.22, clearcoat: 0.9 });
  const matDark    = new THREE.MeshPhysicalMaterial({ color: 0x102226, metalness: 0.88, roughness: 0.26, clearcoat: 0.6 });
  const matGlass   = new THREE.MeshPhysicalMaterial({ color: c.primary, metalness: 0.15, roughness: 0.08, transmission: 0.45, transparent: true, opacity: 0.65 });

  let triggerAction = () => {};

  if (code === 404) {
    // 404: Open 3D Bank Vault Frame + 56 Zero-Gravity Drifting Metallic Coins & Cards
    const vaultFrame = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.26, 20, 64), matDark);
    const vaultRim   = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.06, 16, 64), matPrimary);
    vaultRim.position.z = 0.24;

    // Ajar circular vault door hinged on the left
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-2.15, 0, 0);
    const doorDisk = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.22, 48), matDark);
    doorDisk.rotation.x = Math.PI / 2;
    doorDisk.position.x = 2.15;
    const handleRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.06, 12, 32), matPrimary);
    handleRing.position.set(2.15, 0, 0.18);
    doorPivot.add(doorDisk, handleRing);
    doorPivot.rotation.y = -1.05; // swung open!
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
    triggerAction = () => { magnetOn = !magnetOn; };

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

  } else if (code === 403) {
    // 403: 3D Precision Bank Vault Combination Dial + Locking Steel Bolts
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.65, 0.35, 64), matDark);
    basePlate.rotation.x = Math.PI / 2;
    root.add(basePlate);

    const dialOuter = new THREE.Mesh(new THREE.TorusGeometry(2.15, 0.14, 18, 64), matAccent);
    const dialMid   = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.12, 18, 64), matPrimary);
    const dialCore  = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.48, 36), matSec);
    dialCore.rotation.x = Math.PI / 2;
    dialCore.position.z = 0.22;

    // 8 radial locking bolts around the safe door
    const bolts = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.85, 16), matPrimary);
      b.position.set(Math.cos(a) * 2.55, Math.sin(a) * 2.55, 0.05);
      b.rotation.z = a - Math.PI / 2;
      root.add(b);
      bolts.push({ mesh: b, angle: a });
    }

    // 24 engraved dial tick marks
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
    triggerAction = () => { spinVel = 6.2; boltPulse = 1.0; };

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

  } else if (code === 500) {
    // 500: Interlocking 3D Financial Clockwork Gears + Live Sparks
    const g1 = new THREE.Mesh(createGearGeometry(14, 0.45, 1.35, 0.26), matDark);
    const g2 = new THREE.Mesh(createGearGeometry(10, 0.3, 0.95, 0.26), matPrimary);
    const g3 = new THREE.Mesh(createGearGeometry(12, 0.35, 1.12, 0.26), matAccent);
    const g4 = new THREE.Mesh(createGearGeometry(8, 0.25, 0.78, 0.26), matSec);
    g1.position.set(-1.1, 0.2, 0);
    g2.position.set(1.05, 0.95, 0.02);
    g3.position.set(1.15, -1.05, -0.02);
    g4.position.set(-2.6, -1.2, 0.04);
    root.add(g1, g2, g3, g4);

    // Spark particles
    const sCount = 70;
    const sPos = new Float32Array(sCount * 3);
    const sVel = Array.from({ length: sCount }, () => new THREE.Vector3((Math.random()-0.5)*3, Math.random()*3, (Math.random()-0.5)*2));
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
    const sparks = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: c.accent, size: 0.09, transparent: true, opacity: 0.9 }));
    root.add(sparks);

    let jammed = true;
    triggerAction = () => { jammed = !jammed; };

    engine.onUpdate((t, dt) => {
      if (jammed) {
        const jitter = Math.sin(t * 28) * 0.045;
        g1.rotation.z = jitter;
        g2.rotation.z = -jitter * 1.4;
        g3.rotation.z = t * 0.9;
        g4.rotation.z = -jitter * 1.8;
      } else {
        g1.rotation.z += dt * 0.85;
        g2.rotation.z -= dt * 1.2;
        g3.rotation.z -= dt * 1.0;
        g4.rotation.z -= dt * 1.5;
      }
      const arr = sGeo.attributes.position.array;
      for (let i = 0; i < sCount; i++) {
        arr[i*3] += sVel[i].x * dt * (jammed ? 1.5 : 0.4);
        arr[i*3+1] += sVel[i].y * dt * (jammed ? 1.5 : 0.4);
        arr[i*3+2] += sVel[i].z * dt;
        sVel[i].y -= 3.8 * dt;
        if (arr[i*3+1] < -2.6) {
          arr[i*3] = 0.05; arr[i*3+1] = 0.4; arr[i*3+2] = 0.2;
          sVel[i].set((Math.random()-0.5)*3.2, 1.5 + Math.random()*2.8, (Math.random()-0.5)*2);
        }
      }
      sGeo.attributes.position.needsUpdate = true;
      sparks.material.opacity = jammed ? 0.95 : 0.25;
    });

  } else if (code === 502) {
    // 502: Twin Banking Vault Towers + Severed Payment Packet Arc
    const towerL = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.2, 1.15), matDark);
    const towerR = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.2, 1.15), matDark);
    const capL   = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.22), matPrimary);
    const capR   = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.22), matAccent);
    towerL.position.set(-2.7, -0.4, 0); capL.position.set(-2.7, 1.25, 0);
    towerR.position.set(2.7, -0.4, 0);  capR.position.set(2.7, 1.25, 0);
    root.add(towerL, towerR, capL, capR);

    const packets = [];
    for (let i = 0; i < 18; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), i % 2 ? matPrimary : matSec);
      root.add(p);
      packets.push({ mesh: p, prog: i / 18 });
    }

    let bridged = false;
    triggerAction = () => { bridged = !bridged; };

    engine.onUpdate((t, dt) => {
      capR.material = bridged ? matPrimary : matAccent;
      packets.forEach(pk => {
        pk.prog = (pk.prog + dt * 0.36) % 1;
        const x = -2.6 + pk.prog * 5.2;
        const arcY = Math.sin(pk.prog * Math.PI) * 1.9 + 0.4;
        if (!bridged && pk.prog > 0.48) {
          const drop = (pk.prog - 0.48) * 9.5;
          pk.mesh.position.set(x * 0.95, arcY - drop * drop * 0.4, Math.sin(pk.prog * 14) * 0.25);
        } else {
          pk.mesh.position.set(x, arcY, 0);
        }
        pk.mesh.rotation.set(t * 2, t * 2.4, 0);
      });
    });

  } else if (code === 503) {
    // 503: 3D Architectural Financial Balance Scales with Spring Physics
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 3.2, 24), matDark);
    const base   = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.22, 32), matPrimary);
    base.position.y = -1.6;
    const beamGroup = new THREE.Group();
    beamGroup.position.y = 1.45;
    const beam = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.16), matSec);
    beamGroup.add(beam);

    const makePan = (xPos, coinCount) => {
      const g = new THREE.Group();
      g.position.set(xPos, -1.35, 0);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 12), matPrimary);
      rod.position.y = 0.68;
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.55, 0.14, 28), matGlass);
      g.add(rod, dish);
      for (let i = 0; i < coinCount; i++) {
        const cMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.09, 24), i % 2 ? matPrimary : matSec);
        cMesh.position.y = 0.12 + i * 0.11;
        g.add(cMesh);
      }
      return g;
    };
    const panL = makePan(-2.1, 4);
    const panR = makePan(2.1, 3);
    beamGroup.add(panL, panR);
    root.add(pillar, base, beamGroup);

    let tiltAngle = 0.24, tiltVel = 0, side = 1;
    triggerAction = () => { side *= -1; tiltVel += side * 1.5; };

    engine.onUpdate((t, dt) => {
      const springForce = -4.2 * tiltAngle - 1.4 * tiltVel;
      tiltVel += springForce * dt;
      tiltAngle += tiltVel * dt;
      const cur = tiltAngle + Math.sin(t * 1.1) * 0.06;
      beamGroup.rotation.z = cur;
      panL.rotation.z = -cur;
      panR.rotation.z = -cur;
    });

  } else {
    // 400: 3x3x3 Scrambled Financial Payload Cube
    const blocks = [];
    const geo = new THREE.BoxGeometry(0.68, 0.68, 0.68);
    for (let x = -1; x <= 1; x++) {
      for (let y = -1; y <= 1; y++) {
        for (let z = -1; z <= 1; z++) {
          const mat = (x + y + z) % 3 === 0 ? matPrimary : ((x + y + z) % 2 === 0 ? matSec : matDark);
          const m = new THREE.Mesh(geo, mat);
          const home = new THREE.Vector3(x * 0.82, y * 0.82, z * 0.82);
          const scrambled = home.clone().multiplyScalar(1.65).add(new THREE.Vector3((Math.random()-0.5)*1.6, (Math.random()-0.5)*1.6, (Math.random()-0.5)*1.6));
          m.position.copy(scrambled);
          root.add(m);
          blocks.push({ mesh: m, home, scrambled, phase: Math.random() * 6.28 });
        }
      }
    }
    let aligned = false;
    let factor = 0;
    triggerAction = () => { aligned = !aligned; };

    engine.onUpdate((t) => {
      factor += ((aligned ? 1 : 0) - factor) * 0.07;
      blocks.forEach(b => {
        b.mesh.position.lerpVectors(b.scrambled, b.home, factor);
        b.mesh.rotation.set((1 - factor) * (t * 0.8 + b.phase), (1 - factor) * (t * 0.6), 0);
      });
    });
  }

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
