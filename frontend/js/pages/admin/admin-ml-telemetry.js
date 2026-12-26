/**
 * @fileoverview Pure ML Retraining Log & TQDM Progress Telemetry Renderers.
 *
 * Extracted from `admin-page.js` (SRP) to isolate ANSI escape stripping, structured ML log
 * line parsing, TQDM progress-bar extraction, and live progress card rendering.
 *
 * @module pages/admin/admin-ml-telemetry
 */
import { esc } from "../../core/formatters.js";
import { renderLogEntry } from "./admin-logs.js";

/**
 * Strips ANSI terminal escape codes and non-printable control characters from raw log output.
 *
 * @param {unknown} str - Raw log text.
 * @returns {string} Sanitized plain-text log string.
 */
export function stripAnsi(str) {
  return String(str || "")
    .replace(/\u001B\[[0-?]*[ -/]*[@-~]|\u001B[@-Z\\-_]/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}


/**
 * Parses an ML worker log line (timestamp, severity level, message) into an escaped HTML row.
 *
 * @param {string} line - Raw ML log line.
 * @returns {string} Escaped HTML markup produced by `renderLogEntry`.
 */
export function formatMlLogLine(line) {
  const trimmed = stripAnsi(line).trim();
  const tsMatch = trimmed.match(/^\[?(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2})(?:\.\d+)?Z?\]?/);
  let rest = tsMatch ? trimmed.slice(tsMatch[0].length).trimStart() : trimmed;
  const hasBracket = rest.startsWith("[");
  if (hasBracket) rest = rest.slice(1);
  const lvlMatch = rest.match(/^(ERROR|WARNING|WARN|INFO|DEBUG|TRACE|SUCCESS|CRITICAL)\b/i);
  if (lvlMatch) {
    let msg = rest.slice(lvlMatch[0].length);
    if (hasBracket && msg.startsWith("]")) msg = msg.slice(1);
    if (msg.startsWith(":")) msg = msg.slice(1);
    msg = msg.trimStart();
    return renderLogEntry({ ts: tsMatch ? tsMatch[1] : "", level: lvlMatch[1].toUpperCase(), msg: msg || line });
  }
  return renderLogEntry({ level: "", ts: tsMatch ? tsMatch[1] : "", msg: rest || line });
}


/**
 * Scans ML retraining log lines in reverse order to extract the most recent TQDM progress snapshot.
 *
 * @param {Array<string>} lines - Ordered ML worker log lines.
 * @returns {{stage: string, percent: number|null, detail: string, indeterminate: boolean}|null} Latest progress snapshot or `null`.
 */
export function parseLatestTqdm(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const clean = stripAnsi(lines[i] || "").replace(/^\[[^\]]+\]\s*/, "").trim();
    const pctMatch = clean.match(/^(.*?):?\s*(\d{1,3})%\|[^|]*\|\s*(.+)$/);
    if (pctMatch) {
      const pct = Math.max(0, Math.min(100, Number(pctMatch[2])));
      return {
        stage: (pctMatch[1] || "Training").replace(/:+$/, "").trim() || "Training",
        percent: pct,
        detail: pctMatch[3].trim(),
        indeterminate: false
      };
    }
    const rateMatch = clean.match(/^(.*?):\s*(\d+[\d,.]*\s+\S+)\s*\[([^\]]+)\]/);
    if (rateMatch && /\/(s|it|chunks|stage)/i.test(rateMatch[3])) {
      return {
        stage: rateMatch[1].trim() || "Preparing data",
        percent: null,
        detail: `${rateMatch[2]} [${rateMatch[3]}]`,
        indeterminate: true
      };
    }
  }
  return null;
}


/**
 * Renders the live ML retraining progress card from backend status metadata and terminal lines.
 *
 * @param {object|null|undefined} logsMap - Retraining status payload (`inProgress`, `activeRunId`).
 * @param {Array<string>} termLines - Captured terminal output lines.
 * @returns {string} Escaped HTML card markup, or empty string when idle with no progress data.
 */
export function renderMlTqdmProgress(logsMap, termLines) {
  const inProgress = Boolean(logsMap?.inProgress);
  const tqdm = parseLatestTqdm(termLines);
  if (!inProgress && !tqdm) return "";
  const pct = tqdm && !tqdm.indeterminate ? tqdm.percent : null;
  const stage = tqdm ? tqdm.stage : (inProgress ? "Initializing retraining pipeline" : "Last recorded stage");
  const detail = tqdm ? tqdm.detail : (inProgress ? "Waiting for first progress update…" : "");
  const runMeta = logsMap?.activeRunId ? ` · ${logsMap.activeRunId}` : "";
  const barWidth = pct != null ? `${pct}%` : "100%";
  const barOpacity = pct != null ? "1" : "0.45";
  return `
    <div class="card" style="padding:12px 14px !important;margin-bottom:10px;border:1px solid rgba(var(--c4-rgb),0.28);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="badge ${inProgress ? "badge-warn" : "badge-inflow"}">${inProgress ? "RUNNING LIVE" : "LAST STAGE"}</span>
          <strong style="font-size:0.8rem;">${esc(stage)}</strong>
        </div>
        <span class="mono plan-sub">${pct != null ? `${pct}%` : "Working"}${esc(runMeta)}</span>
      </div>
      <div style="height:8px;width:100%;border-radius:999px;background:var(--bg-input);overflow:hidden;border:1px solid var(--line-soft);">
        <div style="height:100%;width:${barWidth};opacity:${barOpacity};background:var(--c4, #3b82f6);transition:width 0.35s ease;"></div>
      </div>
      ${detail ? `<div class="mono plan-sub" style="margin-top:6px;font-size:0.72rem;">${esc(detail)}</div>` : ""}
    </div>`;
}
