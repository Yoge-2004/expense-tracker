/**
 * @module spatial/error-scene-worlds
 * @description 3D world builders for HTTP 500, 502, 503, and 400 error backdrops.
 */
import * as THREE from "../../vendor/three.module.min.js";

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

export function buildGearsWorld(engine, root, mats, colors) {
  const { matPrimary, matSec, matAccent, matDark } = mats;
  const g1 = new THREE.Mesh(createGearGeometry(14, 0.45, 1.35, 0.26), matDark);
  const g2 = new THREE.Mesh(createGearGeometry(10, 0.3, 0.95, 0.26), matPrimary);
  const g3 = new THREE.Mesh(createGearGeometry(12, 0.35, 1.12, 0.26), matAccent);
  const g4 = new THREE.Mesh(createGearGeometry(8, 0.25, 0.78, 0.26), matSec);
  g1.position.set(-1.1, 0.2, 0);
  g2.position.set(1.05, 0.95, 0.02);
  g3.position.set(1.15, -1.05, -0.02);
  g4.position.set(-2.6, -1.2, 0.04);
  root.add(g1, g2, g3, g4);

  const sCount = 70;
  const sPos = new Float32Array(sCount * 3);
  const sVel = Array.from({ length: sCount }, () => new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 3, (Math.random() - 0.5) * 2));
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  const sparks = new THREE.Points(sGeo, new THREE.PointsMaterial({ color: colors.accent, size: 0.09, transparent: true, opacity: 0.9 }));
  root.add(sparks);

  let jammed = true;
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
      arr[i * 3] += sVel[i].x * dt * (jammed ? 1.5 : 0.4);
      arr[i * 3 + 1] += sVel[i].y * dt * (jammed ? 1.5 : 0.4);
      arr[i * 3 + 2] += sVel[i].z * dt;
      sVel[i].y -= 3.8 * dt;
      if (arr[i * 3 + 1] < -2.6) {
        arr[i * 3] = 0.05; arr[i * 3 + 1] = 0.4; arr[i * 3 + 2] = 0.2;
        sVel[i].set((Math.random() - 0.5) * 3.2, 1.5 + Math.random() * 2.8, (Math.random() - 0.5) * 2);
      }
    }
    sGeo.attributes.position.needsUpdate = true;
    sparks.material.opacity = jammed ? 0.95 : 0.25;
  });

  return () => { jammed = !jammed; };
}

export function buildBridgeWorld(engine, root, mats) {
  const { matPrimary, matSec, matAccent, matDark } = mats;
  const towerL = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.2, 1.15), matDark);
  const towerR = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.2, 1.15), matDark);
  const capL = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.22), matPrimary);
  const capR = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.14, 1.22), matAccent);
  towerL.position.set(-2.7, -0.4, 0); capL.position.set(-2.7, 1.25, 0);
  towerR.position.set(2.7, -0.4, 0); capR.position.set(2.7, 1.25, 0);
  root.add(towerL, towerR, capL, capR);

  const packets = [];
  for (let i = 0; i < 18; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), i % 2 ? matPrimary : matSec);
    root.add(p);
    packets.push({ mesh: p, prog: i / 18 });
  }

  let bridged = false;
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

  return () => { bridged = !bridged; };
}

export function buildScalesWorld(engine, root, mats) {
  const { matPrimary, matSec, matDark, matGlass } = mats;
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 3.2, 24), matDark);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.25, 0.22, 32), matPrimary);
  base.position.y = -1.6;
  const beamGroup = new THREE.Group();
  beamGroup.position.y = 1.45;
  beamGroup.add(new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.14, 0.16), matSec));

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
  engine.onUpdate((t, dt) => {
    const springForce = -4.2 * tiltAngle - 1.4 * tiltVel;
    tiltVel += springForce * dt;
    tiltAngle += tiltVel * dt;
    const cur = tiltAngle + Math.sin(t * 1.1) * 0.06;
    beamGroup.rotation.z = cur;
    panL.rotation.z = -cur;
    panR.rotation.z = -cur;
  });

  return () => { side *= -1; tiltVel += side * 1.5; };
}

export function buildPayloadCubeWorld(engine, root, mats) {
  const { matPrimary, matSec, matDark } = mats;
  const blocks = [];
  const geo = new THREE.BoxGeometry(0.68, 0.68, 0.68);
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        const mat = (x + y + z) % 3 === 0 ? matPrimary : ((x + y + z) % 2 === 0 ? matSec : matDark);
        const m = new THREE.Mesh(geo, mat);
        const home = new THREE.Vector3(x * 0.82, y * 0.82, z * 0.82);
        const scrambled = home.clone().multiplyScalar(1.65).add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.6));
        m.position.copy(scrambled);
        root.add(m);
        blocks.push({ mesh: m, home, scrambled, phase: Math.random() * 6.28 });
      }
    }
  }
  let aligned = false;
  let factor = 0;
  engine.onUpdate((t) => {
    factor += ((aligned ? 1 : 0) - factor) * 0.07;
    blocks.forEach(b => {
      b.mesh.position.lerpVectors(b.scrambled, b.home, factor);
      b.mesh.rotation.set((1 - factor) * (t * 0.8 + b.phase), (1 - factor) * (t * 0.6), 0);
    });
  });

  return () => { aligned = !aligned; };
}
