/**
 * @module pages/admin/admin-logs
 * @description Pure log classification, uptime formatting, prediction formatting, and list unwrapping helpers for the Admin Console (strict SRP).
 */
import { esc } from "../../core/formatters.js";

export const unwrapList = (data) =>
  Array.isArray(data) ? data : (Array.isArray(data?.content) ? data.content : (Array.isArray(data?.users) ? data.users : []));

export function classifyLogLevel(levelRaw = "", text = "") {
  const lvl = String(levelRaw || "").trim().toUpperCase();

  // 1. Honor explicit standard log levels first so message text (ports like :35648, words like "failed" in WARN) never corrupts badge colors
  if (lvl === "ERROR" || lvl === "FATAL" || lvl === "CRITICAL" || lvl === "SEVERE") {
    return { cls: "lvl-error", label: lvl };
  }
  if (lvl === "WARN" || lvl === "WARNING") {
    return { cls: "lvl-warn", label: "WARN" };
  }
  if (lvl === "INFO") {
    return { cls: "lvl-info", label: "INFO" };
  }
  if (lvl === "DEBUG" || lvl === "TRACE") {
    return { cls: "lvl-debug", label: lvl };
  }
  if (lvl === "OK" || lvl === "SUCCESS") {
    return { cls: "lvl-ok", label: lvl };
  }

  // 2. Fallback heuristic only for untyped lines (raw stdout, tqdm, or audit action names)
  const s = `${lvl} ${text}`.toUpperCase();
  if (/\b(ERROR|FATAL|CRITICAL|EXCEPTION|TRACEBACK|FAILED|FAIL|DENIED|REVOKED|DELETED)\b|(?:HTTP\/1\.[01]"\s+|STATUS\s+|->\s*)5\d\d\b/.test(s)) {
    return { cls: "lvl-error", label: lvl || "ERROR" };
  }
  if (/\b(WARN|WARNING|LOCKED|DISABLED|TIMEOUT|TIMED_OUT|RETRY)\b|(?:HTTP\/1\.[01]"\s+|STATUS\s+|->\s*)4\d\d\b/.test(s)) {
    return { cls: "lvl-warn", label: lvl || "WARN" };
  }
  if (/\b(SUCCESS|APPROVED|PROMOTED|COMPLETED|READY|ONLINE)\b/.test(s)) {
    return { cls: "lvl-ok", label: lvl || "OK" };
  }
  if (/\b(DEBUG|TRACE)\b/.test(s)) {
    return { cls: "lvl-debug", label: lvl || "DEBUG" };
  }
  return { cls: "lvl-info", label: lvl || "INFO" };
}

/**
 * Renders a single structured backend/ML log entry as an escaped HTML row with severity badge styling.
 *
 * @param {{level?: string, ts?: string, logger?: string, msg?: string}} entry - Structured log fields.
 * @returns {string} Escaped HTML markup for the log row.
 */
export function renderLogEntry({ level = "", ts = "", logger = "", msg = "" }) {
  const meta = classifyLogLevel(level, msg);
  return `<div class="log-entry ${meta.cls}" data-log-lvl="${meta.cls}">
    <span class="log-badge">${esc(meta.label)}</span>
    <span class="log-ts">${esc(ts)}</span>
    <span class="log-msg">${logger ? `<span class="log-logger">${esc(logger)}</span>` : ""}${esc(msg)}</span>
  </div>`;
}

/**
 * Parses a raw or JSON-formatted log line and renders it into a styled HTML log row.
 *
 * @param {string|object} line - Raw log text or parsed log record.
 * @returns {string} Escaped HTML markup.
 */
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
    if (["ERROR", "WARN", "WARNING", "INFO", "DEBUG", "TRACE"].includes(lvl)) {
      return renderLogEntry({ ts, level: lvl, msg: afterTs.slice(lvlEnd).trimStart() });
    }
  }
  return renderLogEntry({ msg: txt });
}

/**
 * Formats JVM/process uptime seconds from a telemetry snapshot into a readable `"Xd Xh Xm"` label.
 *
 * @param {object|null|undefined} tel - Admin telemetry response object.
 * @returns {string} Human-readable uptime string.
 */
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

/**
 * Formats an ML category inference sandbox response into escaped HTML with confidence bars.
 *
 * @param {object|null|undefined} r - Prediction response payload from the ML inference endpoint.
 * @returns {string} Escaped HTML summary of predicted category and probabilities.
 */
export function formatPredictionOutput(r) {
  const cat = r?.predictedCategory || r?.category || r?.label || "Unknown";
  const confPct = r?.confidence != null
    ? `${(Number(r.confidence) <= 1 ? Number(r.confidence) * 100 : Number(r.confidence)).toFixed(1)}%`
    : "--";
  const topList = Array.isArray(r?.topPredictions)
    ? r.topPredictions
    : (Array.isArray(r?.topK) ? r.topK : (Array.isArray(r?.top_k) ? r.top_k : []));
  const alts = topList.length > 1
    ? topList.slice(1, 3).map(a => {
      const score = Number(a.confidence ?? a.score ?? a.probability ?? 0);
      return `${a.category || a.label} (${(score <= 1 ? score * 100 : score).toFixed(0)}%)`;
    }).join(", ")
    : "";
  return `Predicted: ${cat} (${confPct})${alts ? " · Alternatives: " + alts : ""}`;
}
