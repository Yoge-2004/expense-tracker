/**
 * @module spatial/cashflow-bars-data
 * @description Card markup, 6-month cashflow aggregation, and Three.js pillar mesh builders for CashflowBars3D.
 */
import * as THREE from "../../vendor/three.module.min.js";
import { amountOf, effectiveMonth, isEarnedIncome, kindOfIncome, parseIsoDay } from "../../core/finance-math.js";

export function buildCashflowCardMarkup() {
  return `
      <div class="sec-head" style="margin-bottom:8px;">
        <div>
          <span class="eyebrow">Interactive 3D Telemetry</span>
          <h2>3D Cashflow Pillars <span style="font-size:0.74rem;font-weight:500;color:var(--muted);">· Drag to orbit · Hover pillars</span></h2>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <span id="cf3dHud" class="badge badge-sec mono" style="font-size:0.74rem;">Hover any pillar to inspect</span>
          <button type="button" id="cf3dResetBtn" class="btn btn-xs">Reset Orbit</button>
        </div>
      </div>
      <div style="position:relative;height:255px;width:100%;border-radius:14px;overflow:hidden;">
        <canvas id="cashflow3dCanvas" style="width:100%;height:100%;display:block;cursor:grab;touch-action:none;"></canvas>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;font-size:0.72rem;color:var(--muted);flex-wrap:wrap;gap:8px;">
        <div style="display:flex;gap:14px;align-items:center;">
          <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#4db89c;margin-right:5px;"></span>Inflow Pillar</span>
          <span><span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#e07b63;margin-right:5px;"></span>Outflow Pillar</span>
        </div>
        <span id="cf3dMonthsLegend" class="mono">Last 6 Months</span>
      </div>
    `;
}

export function aggregateLastSixMonths(snapshot = {}) {
  const now = new Date();
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    months.push({ ym, label, inc: 0, exp: 0 });
  }
  const map = new Map(months.map(m => [m.ym, { ...m, reimb: 0 }]));
  (snapshot.incomes || []).forEach(x => {
    const k = effectiveMonth(x);
    if (!map.has(k)) return;
    const bucket = map.get(k);
    if (isEarnedIncome(x)) bucket.inc += amountOf(x.amount);
    else if (kindOfIncome(x) === "REIMBURSEMENT") bucket.reimb += amountOf(x.amount);
  });
  (snapshot.expenses || []).forEach(x => {
    const k = parseIsoDay(x.expenseDate || x.date).slice(0, 7);
    if (map.has(k)) map.get(k).exp += amountOf(x.amount);
  });
  months.forEach((m) => {
    const b = map.get(m.ym);
    m.inc = b.inc;
    m.exp = Math.max(0, b.exp - b.reimb);
  });
  return months;
}

export function buildCashflowPillars(months, group) {
  const pillars = [];
  const maxVal = Math.max(1, ...months.flatMap(m => [m.inc, m.exp]));
  const maxH = 3.8;
  const spacing = 1.95;
  const startX = -((months.length - 1) * spacing) * 0.5;

  months.forEach((m, idx) => {
    const cx = startX + idx * spacing;
    const inH = Math.max(0.14, (m.inc / maxVal) * maxH);
    const outH = Math.max(0.14, (m.exp / maxVal) * maxH);

    const inMat = new THREE.MeshStandardMaterial({
      color: 0x4db89c, emissive: 0x246b59, emissiveIntensity: 0.14, roughness: 0.28, metalness: 0.32
    });
    const inMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, inH, 0.54), inMat);
    inMesh.position.set(cx - 0.34, inH * 0.5, 0.25);
    inMesh.userData = { ...m, kind: "inflow" };
    group.add(inMesh);
    pillars.push(inMesh);

    const outMat = new THREE.MeshStandardMaterial({
      color: 0xe07b63, emissive: 0x7c3424, emissiveIntensity: 0.14, roughness: 0.28, metalness: 0.32
    });
    const outMesh = new THREE.Mesh(new THREE.BoxGeometry(0.54, outH, 0.54), outMat);
    outMesh.position.set(cx + 0.34, outH * 0.5, -0.25);
    outMesh.userData = { ...m, kind: "outflow" };
    group.add(outMesh);
    pillars.push(outMesh);
  });

  return pillars;
}
