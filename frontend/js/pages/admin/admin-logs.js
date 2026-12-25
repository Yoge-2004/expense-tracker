/**
 * @module pages/admin/admin-logs
 * @description Pure log classification, uptime formatting, prediction formatting, and list unwrapping helpers for the Admin Console (strict SRP).
 */
import { esc } from "../../core/formatters.js";

export const unwrapList = (data) =>
  Array.isArray(data) ? data : (Array.isArray(data?.content) ? data.content : (Array.isArray(data?.users) ? data.users : []));

export function classifyLogLevel(levelRaw = "", text = "") {
  const s = `${levelRaw} ${text}`.toUpperCase();
  if (/ERROR|FATAL|EXCEPTION|FAIL|DELETE|REVOKE|DENIED|5\d\d/.test(s)) return { cls: "lvl-error", label: levelRaw || "ERROR" };
  if (/WARN|LOCK|DISABLE|TIMEOUT|4\d\d|RETRY/.test(s)) return { cls: "lvl-warn", label: levelRaw || "WARN" };
  if (/SUCCESS|APPROVED|CREATE|READY|LOADED|STARTED|200|201|ONLINE/.test(s)) return { cls: "lvl-ok", label: levelRaw || "OK" };
  if (/DEBUG|TRACE/.test(s)) return { cls: "lvl-debug", label: levelRaw || "DEBUG" };
  return { cls: "lvl-info", label: levelRaw || "INFO" };
}

export function renderLogEntry({ level = "", ts = "", logger = "", msg = "" }) {
  const meta = classifyLogLevel(level, msg);
  return `<div class="log-entry ${meta.cls}" data-log-lvl="${meta.cls}">
    <span class="log-badge">${esc(meta.label)}</span>
    <span class="log-ts">${esc(ts)}</span>
    <span class="log-msg">${logger ? `<span class="log-logger">${esc(logger)}</span>` : ""}${esc(msg)}</span>
  </div>`;
}

export function renderStructuredLogLine(line) {
  if (line && typeof line === "object") {
    return renderLogEntry({
      level: line.level || "INFO",
      ts: String(line.timestamp || "").replace("T", " ").slice(0, 19),
      logger: String(line.logger || "").split(".").pop(),
      msg: line.message || "",
    });
  }
  const txt = String(line ?? "");
  const tsEnd = txt.indexOf(" ");
  if (tsEnd >= 19 && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}/.test(txt.slice(0, 19))) {
    const ts = txt.slice(0, tsEnd);
    const afterTs = txt.slice(tsEnd).trimStart();
    const lvlEnd = afterTs.indexOf(" ");
    const lvl = lvlEnd > 0 ? afterTs.slice(0, lvlEnd).toUpperCase() : "";
    if (["ERROR", "WARN", "INFO", "DEBUG", "TRACE"].includes(lvl)) {
      return renderLogEntry({ ts, level: lvl, msg: afterTs.slice(lvlEnd).trimStart() });
    }
  }
  return renderLogEntry({ msg: txt });
}

export function formatUptime(tel) {
  if (tel?.uptime) return `Uptime: ${tel.uptime}`;
  if (Number.isFinite(Number(tel?.uptimeSeconds))) {
    const s = Math.max(0, Math.floor(Number(tel.uptimeSeconds)));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `Uptime: ${d > 0 ? `${d}d ` : ""}${h}h ${m}m`;
  }
  return null;
}

export function formatPredictionOutput(r) {
  const cat = r?.predictedCategory || r?.category || r?.label || "Unknown";
  const confPct = r?.confidence != null
    ? `${(Number(r.confidence) <= 1 ? Number(r.confidence) * 100 : Number(r.confidence)).toFixed(1)}%`
    : "--";
  const alts = Array.isArray(r?.topPredictions)
    ? r.topPredictions.slice(1, 3).map(a => {
      const score = Number(a.confidence ?? a.score ?? 0);
      return `${a.category || a.label} (${(score <= 1 ? score * 100 : score).toFixed(0)}%)`;
    }).join(", ")
    : "";
  return `Predicted: ${cat} (${confPct})${alts ? " · Alternatives: " + alts : ""}`;
}
