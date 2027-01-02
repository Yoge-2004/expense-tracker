/**
 * @module pages/admin/admin-utilities-panel
 * @description Extended admin utilities: RBAC matrix sync, trends chart, global platform ledger,
 * container/JVM telemetry grid, structured system log search, JSON export, and snapshot triggers.
 */
import { esc, todayISO } from "../../core/formatters.js";
import { unwrapList, renderStructuredLogLine, formatUptime } from "./admin-logs.js";
import { applyRbacMatrix } from "./admin-tabs.js";

function filterLedgerTable(bodyId, countId, query, emptyLabel, totalCount = null) {
  const tbody = document.getElementById(bodyId);
  if (!tbody) return;
  const rows = typeof tbody.querySelectorAll === "function"
    ? Array.from(tbody.querySelectorAll("tr[data-ledger-row]"))
    : Array.from(document.querySelectorAll(`#${bodyId} tr`));
  let visible = 0;
  rows.forEach((tr) => {
    const show = !query || tr.textContent.toLowerCase().includes(query);
    tr.style.display = show ? "" : "none";
    if (show) visible += 1;
  });
  tbody.querySelector?.("tr[data-empty-filter]")?.remove();
  if (rows.length > 0 && visible === 0 && typeof tbody.insertAdjacentHTML === "function") {
    tbody.insertAdjacentHTML("beforeend", `<tr data-empty-filter="true"><td colspan="4" style="color:var(--muted);text-align:center;">${esc(emptyLabel)}</td></tr>`);
  }
  const badge = document.getElementById(countId);
  if (badge) badge.textContent = query ? `${visible} / ${rows.length}` : String(totalCount ?? rows.length);
}

/**
 * Creates the extended admin utilities controller.
 * @param {{ admin: object, session: object, toast: object, askStepUpPin: Function, triggerBlobDownload: Function }} deps
 */
export function createAdminUtilitiesPanel({ admin, session, toast, askStepUpPin, triggerBlobDownload }) {
  let trendsChartInstance = null;
  let expTotal = null;
  let incTotal = null;

  function applyLedgerFilter() {
    const q = (document.getElementById("adminLedgerSearch")?.value || "").trim().toLowerCase();
    filterLedgerTable("adminExpensesBody", "admExpCount", q, "No matching platform expenses.", expTotal);
    filterLedgerTable("adminIncomesBody", "admIncCount", q, "No matching platform incomes.", incTotal);
  }

  function applySysLogFilter() {
    const q = (document.getElementById("sysLogSearch")?.value || "").trim().toLowerCase();
    document.querySelectorAll("#sysLogsConsole .log-entry").forEach(el => {
      el.style.display = !q || el.textContent.toLowerCase().includes(q) ? "" : "none";
    });
  }

  async function loadExtendedAdminUtilities() {
    try {
      applyRbacMatrix(await admin.mePermissions(), session.role || "ADMIN");
    } catch {
      applyRbacMatrix(null, session.role || "ADMIN");
    }

    try {
      const tr = await admin.trends();
      const list = Array.isArray(tr) ? tr : (tr?.series || tr?.trends || tr?.monthly || []);
      const labels = list.length ? list.map((x, i) => x.label || x.month || x.date || `P${i + 1}`) : ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const expData = list.length ? list.map(x => Number(x.expenses ?? x.expenseCount ?? x.totalExpenses ?? x.value ?? 0)) : [0, 0, 0, 0, 0, 0];
      const usrData = list.length ? list.map(x => Number(x.users ?? x.newUsers ?? x.activeUsers ?? 0)) : [0, 0, 0, 0, 0, 0];
      const meta = document.getElementById("admTrendsMeta");
      if (meta) meta.textContent = `${labels.length} periods tracked`;
      const canvas = document.getElementById("adminTrendsChart");
      if (canvas && window.Chart) {
        if (trendsChartInstance) {
          trendsChartInstance.data.labels = labels;
          trendsChartInstance.data.datasets[0].data = expData;
          trendsChartInstance.data.datasets[1].data = usrData;
          trendsChartInstance.update("none");
        } else {
          trendsChartInstance = new window.Chart(canvas, {
            type: "line",
            data: {
              labels,
              datasets: [
                { label: "Expenses Activity", data: expData, borderColor: "#d4ae6d", backgroundColor: "rgba(212,174,109,0.16)", fill: true, tension: 0.35, borderWidth: 2 },
                { label: "User Growth", data: usrData, borderColor: "#4b9aab", backgroundColor: "rgba(75,154,171,0.14)", fill: true, tension: 0.35, borderWidth: 2 },
              ],
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { labels: { color: "#cfd8dc", font: { size: 11 } } } },
              scales: {
                x: { ticks: { color: "#90a4ae", font: { size: 11 } }, grid: { color: "rgba(255,255,255,0.05)" } },
                y: { ticks: { color: "#90a4ae", font: { size: 11 } }, grid: { color: "rgba(255,255,255,0.06)" } },
              },
            },
          });
        }
      }
    } catch {}

    try {
      const [exRaw, inRaw] = await Promise.all([admin.expenses().catch(() => []), admin.incomes().catch(() => [])]);
      const exps = unwrapList(exRaw);
      const incs = unwrapList(inRaw);
      const eb = document.getElementById("adminExpensesBody");
      const ib = document.getElementById("adminIncomesBody");
      if (eb) eb.innerHTML = exps.slice(0, 60).map(x => `<tr data-ledger-row="true"><td class="mono">${esc(String(x.expenseDate || x.date || "—").slice(0, 10))}</td><td>${esc(x.description || "—")}</td><td><span class="badge badge-sec">${esc(x.category || x.categoryName || "General")}</span></td><td class="mono" style="color:var(--outflow);">${esc(String(x.amount ?? 0))}</td></tr>`).join("") || `<tr><td colspan="4" style="color:var(--muted);">No platform expenses found.</td></tr>`;
      if (ib) ib.innerHTML = incs.slice(0, 60).map(x => `<tr data-ledger-row="true"><td class="mono">${esc(String(x.incomeDate || x.date || "—").slice(0, 10))}</td><td>${esc(x.source || x.description || "—")}</td><td><span class="badge badge-inflow">${esc(x.category || "Income")}</span></td><td class="mono" style="color:var(--inflow);">${esc(String(x.amount ?? 0))}</td></tr>`).join("") || `<tr><td colspan="4" style="color:var(--muted);">No platform incomes found.</td></tr>`;
      expTotal = exps.length;
      incTotal = incs.length;
      const ec = document.getElementById("admExpCount");
      if (ec) ec.textContent = String(expTotal);
      const ic = document.getElementById("admIncCount");
      if (ic) ic.textContent = String(incTotal);
      applyLedgerFilter();
    } catch {}

    try {
      const [tel, logsRaw, pendRaw] = await Promise.all([
        admin.telemetry().catch(() => ({})),
        admin.systemLogs().catch(() => []),
        admin.pendingFeedback().catch(() => []),
      ]);
      const pend = unwrapList(pendRaw);
      const pendTotal = Number.isFinite(Number(pendRaw?.totalElements)) ? Number(pendRaw.totalElements) : pend.length;
      const mq = document.getElementById("admMlQueue");
      if (mq) mq.textContent = String(pendTotal);

      const heapUsed = Number(tel?.heapUsedMb ?? tel?.usedMemoryMb ?? tel?.memoryUsedMb ?? 0);
      const heapMax = Number(tel?.heapMaxMb ?? tel?.maxMemoryMb ?? tel?.memoryMaxMb ?? 0);
      const physUsed = Number(tel?.physicalRamUsedMb ?? 0);
      const physTotal = Number(tel?.physicalRamTotalMb ?? 0);
      const fmtMem = (mb) => mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;

      const jm = document.getElementById("admJvmMem");
      const js = document.getElementById("admJvmSub");
      if (jm) jm.textContent = physTotal > 0 ? `${fmtMem(physUsed)} / ${fmtMem(physTotal)}` : `${Math.round(heapUsed)} MB`;
      if (js) {
        const cpuPart = tel?.systemCpuPercent != null ? `CPU ${Number(tel.systemCpuPercent).toFixed(1)}%` : null;
        const heapPart = heapMax > 0 ? `JVM ${Math.round(heapUsed)}/${Math.round(heapMax)} MB` : null;
        js.textContent = [cpuPart, heapPart].filter(Boolean).join(" · ") || "Container + JVM RAM";
      }
      const up = document.getElementById("admUptimeSub");
      const upText = formatUptime(tel);
      if (up && upText) up.textContent = upText;

      const tg = document.getElementById("sysTelemetryGrid");
      if (tg && tel && Object.keys(tel).length) {
        const pct = (u, t) => (t > 0 ? Math.min(100, Math.round((u / t) * 100)) : 0);
        const ramPct = pct(physUsed, physTotal);
        const heapPct = pct(heapUsed, heapMax);
        const diskUsed = Number(tel.diskUsedGb ?? 0);
        const diskTotal = Number(tel.diskTotalGb ?? 0);
        const diskFree = Number(tel.diskFreeGb ?? Math.max(0, diskTotal - diskUsed));
        const diskPct = pct(diskUsed, diskTotal);
        const bar = (p, color = "var(--c4)") =>
          `<div style="height:5px;width:100%;border-radius:999px;background:var(--bg-input);overflow:hidden;margin-top:6px;"><div style="height:100%;width:${p}%;background:${p >= 85 ? "var(--outflow)" : color};border-radius:999px;"></div></div>`;

        const tiles = [
          { label: "Container / System RAM", val: physTotal > 0 ? `${fmtMem(physUsed)} / ${fmtMem(physTotal)}` : "--", sub: physTotal > 0 ? `${ramPct}% used · ${fmtMem(Math.max(0, physTotal - physUsed))} free` : "Probing OS RAM", barHtml: physTotal > 0 ? bar(ramPct, "var(--inflow)") : "" },
          { label: "JVM Heap Memory", val: heapMax > 0 ? `${Math.round(heapUsed)} / ${Math.round(heapMax)} MB` : "--", sub: `${heapPct}% heap · Non-heap ${Math.round(Number(tel.nonHeapMemoryMb ?? 0))} MB`, barHtml: heapMax > 0 ? bar(heapPct, "var(--c4)") : "" },
          { label: "CPU Utilization", val: `${Number(tel.systemCpuPercent ?? 0).toFixed(1)}% Sys`, sub: `JVM ${Number(tel.processCpuPercent ?? 0).toFixed(1)}% · ${tel.availableProcessors ?? "--"} vCPUs`, barHtml: bar(Math.min(100, Math.round(Number(tel.systemCpuPercent ?? 0))), "var(--c1)") },
          { label: "Disk Storage", val: diskTotal > 0 ? `${diskUsed} / ${diskTotal} GB` : "--", sub: diskTotal > 0 ? `${diskPct}% used · ${diskFree} GB free` : "Probing storage", barHtml: diskTotal > 0 ? bar(diskPct, "var(--c2)") : "" },
          { label: "Threads & Runtime", val: `${tel.liveThreadCount ?? "--"} live / ${tel.peakThreadCount ?? "--"} peak`, sub: `Java ${tel.jvmVersion || "--"} · VThreads ${tel.virtualThreadsEnabled ? "ON" : "OFF"}`, barHtml: "" },
          { label: "Database & Hikari Pool", val: `${tel.hikariActiveConnections ?? 0} active / ${tel.hikariTotalConnections ?? 0} total`, sub: `${tel.databaseProductName || "DB"} · Max pool ${tel.hikariMaxPoolSize ?? 10}`, barHtml: "" },
          { label: "OS & Uptime", val: upText ? upText.replace(/^Uptime:\s*/i, "") : `${tel.uptimeSeconds ?? 0}s`, sub: `${tel.osName || "Linux"} · Cache ${tel.cacheSize ?? 0}`, barHtml: "" },
        ];
        tg.innerHTML = tiles.map(t => `
          <div class="card" style="padding:12px 14px;">
            <div class="eyebrow">${esc(t.label)}</div>
            <div class="mono" style="font-size:0.98rem;font-weight:600;margin-top:4px;word-break:break-word;">${esc(t.val)}</div>
            <div class="plan-sub mono" style="font-size:0.7rem;margin-top:3px;">${esc(t.sub)}</div>
            ${t.barHtml}
          </div>`).join("");
      }

      const lines = Array.isArray(logsRaw) ? logsRaw : (Array.isArray(logsRaw?.logs) ? logsRaw.logs : String(logsRaw?.content || logsRaw || "").split(/\r?\n/).filter(Boolean));
      const con = document.getElementById("sysLogsConsole");
      if (con) {
        const prevScrollTop = con.scrollTop ?? 0;
        con.innerHTML = lines.slice(-160).reverse().map(renderStructuredLogLine).join("") || `<div class="plan-sub">No system logs available yet.</div>`;
        applySysLogFilter();
        if (prevScrollTop > 0) con.scrollTop = prevScrollTop;
      }
    } catch {}
  }

  function bindEvents() {
    document.getElementById("adminLedgerSearch")?.addEventListener("input", applyLedgerFilter);
    document.getElementById("sysLogSearch")?.addEventListener("input", applySysLogFilter);
    document.getElementById("refreshSysLogsBtn")?.addEventListener("click", loadExtendedAdminUtilities);

    document.getElementById("exportLedgerJsonBtn")?.addEventListener("click", async () => {
      const pin = await askStepUpPin("export the full platform JSON ledger");
      if (pin === null) return;
      try {
        const data = await admin.exportJson(pin.trim());
        const blob = new Blob([typeof data === "string" ? data : JSON.stringify(data, null, 2)], { type: "application/json" });
        triggerBlobDownload(blob, `expense-tracker-ledger-${todayISO()}.json`);
        toast.show("Exported full platform JSON ledger");
      } catch (err) {
        toast.error(err.message || "Export failed");
      }
    });

    document.getElementById("triggerSnapshotBtn")?.addEventListener("click", async () => {
      const pin = (await askStepUpPin("trigger a database snapshot"))?.trim();
      if (!pin) return;
      try {
        const res = await admin.triggerSnapshot(pin);
        if (res?.success === false) toast.error(res.message || "Database snapshot failed");
        else toast.show(res?.message || "Database snapshot triggered");
      } catch (err) {
        toast.error(err.message || "Snapshot trigger failed");
      }
    });
  }

  return { loadExtendedAdminUtilities, bindEvents };
}
