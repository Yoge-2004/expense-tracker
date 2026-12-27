/**
 * @file blockMatchers.ts
 * @description Line-level GFM block matchers, table cell splitting, and wrapped-line
 * joining helpers extracted from {@link ./blockParser} for SRP.
 */
import { AlertType, TableAlignment } from './types';
import {
  ALERT_TYPES,
  BLOCKQUOTE_RE,
  CHANGELOG_LABELLED_MD_LINK_RE,
  CHANGELOG_MD_LINK_RE,
  CHANGELOG_PLAIN_RE,
  HR_RE,
  STANDALONE_HTML_WRAPPER_RE,
  SUMMARY_TAG_RE,
  matchFenceOpen,
} from './markdownConstants';
import { isSafeUrl } from './htmlSanitizer';

export function matchHeading(line: string): { level: number; text: string } | null {
  let pos = 0;
  while (pos < line.length && pos < 3 && line[pos] === ' ') pos++;
  let hashEnd = pos;
  while (hashEnd < line.length && line[hashEnd] === '#') hashEnd++;
  const level = hashEnd - pos;
  if (level < 1 || level > 6 || hashEnd >= line.length || !/\s/.test(line[hashEnd])) return null;
  let textStart = hashEnd;
  while (textStart < line.length && /\s/.test(line[textStart])) textStart++;
  let textEnd = line.length;
  while (textEnd > textStart && (line[textEnd - 1] === ' ' || line[textEnd - 1] === '\t')) textEnd--;
  let hashTail = textEnd;
  while (hashTail > textStart && line[hashTail - 1] === '#') hashTail--;
  if (hashTail < textEnd && hashTail > textStart && /\s/.test(line[hashTail - 1])) {
    while (hashTail > textStart && /\s/.test(line[hashTail - 1])) hashTail--;
    textEnd = hashTail;
  }
  if (textEnd <= textStart) return null;
  return { level, text: line.slice(textStart, textEnd) };
}

export function matchAlertMarker(trimmed: string): { type: AlertType; rest: string } | null {
  if (!trimmed.startsWith('[!')) return null;
  const close = trimmed.indexOf(']', 2);
  if (close < 0) return null;
  const name = trimmed.slice(2, close).toUpperCase();
  if (!ALERT_TYPES.has(name)) return null;
  let pos = close + 1;
  while (pos < trimmed.length && (trimmed[pos] === ' ' || trimmed[pos] === '\t')) pos++;
  return { type: name.toLowerCase() as AlertType, rest: trimmed.slice(pos) };
}

export function matchBullet(line: string): { indent: string; rest: string } | null {
  let pos = 0;
  while (pos < line.length && /\s/.test(line[pos])) pos++;
  if (pos >= line.length || !'-*+'.includes(line[pos])) return null;
  const after = pos + 1;
  if (after >= line.length || (line[after] !== ' ' && line[after] !== '\t')) return null;
  let restStart = after;
  while (restStart < line.length && (line[restStart] === ' ' || line[restStart] === '\t')) restStart++;
  return { indent: line.slice(0, pos), rest: line.slice(restStart) };
}

export function matchTaskPrefix(text: string): { checked: boolean; rest: string } | null {
  if (text.length < 4 || text[0] !== '[' || text[2] !== ']') return null;
  if (!' xX'.includes(text[1])) return null;
  if (text[3] !== ' ' && text[3] !== '\t') return null;
  let pos = 3;
  while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t')) pos++;
  return { checked: text[1].toLowerCase() === 'x', rest: text.slice(pos) };
}

export function matchOrdered(line: string): { indent: string; index: string; rest: string } | null {
  let pos = 0;
  while (pos < line.length && /\s/.test(line[pos])) pos++;
  let digEnd = pos;
  while (digEnd < line.length && line[digEnd] >= '0' && line[digEnd] <= '9') digEnd++;
  if (digEnd === pos || digEnd >= line.length || (line[digEnd] !== '.' && line[digEnd] !== ')')) return null;
  const after = digEnd + 1;
  if (after >= line.length || (line[after] !== ' ' && line[after] !== '\t')) return null;
  let restStart = after;
  while (restStart < line.length && (line[restStart] === ' ' || line[restStart] === '\t')) restStart++;
  return { indent: line.slice(0, pos), index: line.slice(pos, digEnd), rest: line.slice(restStart) };
}

export function splitTableCells(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let i = 0;
  let inTicks = 0;
  const trimmed = line.trim();

  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (ch === '\\' && inTicks === 0 && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      current += '|';
      i += 2;
      continue;
    }
    if (ch === '`') {
      let tickLen = 0;
      while (i + tickLen < trimmed.length && trimmed[i + tickLen] === '`') tickLen++;
      if (inTicks === 0) inTicks = tickLen;
      else if (tickLen === inTicks) inTicks = 0;
      current += trimmed.slice(i, i + tickLen);
      i += tickLen;
      continue;
    }
    if (ch === '|' && inTicks === 0) {
      cells.push(current.trim());
      current = '';
      i++;
      continue;
    }
    current += ch;
    i++;
  }
  cells.push(current.trim());

  if (trimmed.startsWith('|') && cells.length > 0 && cells[0] === '') cells.shift();
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|') && cells.length > 0 && cells[cells.length - 1] === '') {
    cells.pop();
  }
  return cells;
}

export function hasUnescapedPipe(line: string): boolean {
  let inTicks = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && inTicks === 0 && i + 1 < line.length && line[i + 1] === '|') {
      i++;
      continue;
    }
    if (ch === '`') {
      let tickLen = 0;
      while (i + tickLen < line.length && line[i + tickLen] === '`') tickLen++;
      if (inTicks === 0) inTicks = tickLen;
      else if (tickLen === inTicks) inTicks = 0;
      i += tickLen - 1;
      continue;
    }
    if (ch === '|' && inTicks === 0) return true;
  }
  return false;
}

export function isTableSeparator(line: string): boolean {
  if (!hasUnescapedPipe(line)) return false;
  const cells = splitTableCells(line);
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
}

export function parseTableAlignments(line: string): TableAlignment[] {
  return splitTableCells(line).map((c) => {
    if (c.startsWith(':') && c.endsWith(':') && c.length >= 2) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

export function matchChangelogLink(trimmed: string): { text: string; url: string } | null {
  const plain = trimmed.match(CHANGELOG_PLAIN_RE);
  if (plain && isSafeUrl(plain[1], false)) {
    return { text: 'View Full Commit Changelog', url: plain[1] };
  }
  const mdLink = trimmed.match(CHANGELOG_MD_LINK_RE);
  if (mdLink && isSafeUrl(mdLink[2], false)) {
    return { text: mdLink[1].trim() || 'View Full Commit Changelog', url: mdLink[2] };
  }
  const labelled = trimmed.match(CHANGELOG_LABELLED_MD_LINK_RE);
  if (labelled && isSafeUrl(labelled[2], false)) {
    return { text: `Full Changelog (${labelled[1].trim()})`, url: labelled[2] };
  }
  return null;
}

export function startsSpecialBlock(lines: string[], idx: number): boolean {
  const raw = lines[idx];
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (STANDALONE_HTML_WRAPPER_RE.test(trimmed)) return true;
  if (SUMMARY_TAG_RE.test(trimmed)) return true;
  if (matchFenceOpen(raw) || HR_RE.test(raw) || matchHeading(raw)) return true;
  if (BLOCKQUOTE_RE.test(raw) || matchBullet(raw) || matchOrdered(raw)) return true;
  if (matchChangelogLink(trimmed)) return true;
  if (
    idx + 1 < lines.length &&
    hasUnescapedPipe(raw) &&
    isTableSeparator(lines[idx + 1]) &&
    splitTableCells(raw).length === splitTableCells(lines[idx + 1]).length
  ) {
    return true;
  }
  return false;
}

export function joinWrappedLines(parts: string[]): string {
  let result = '';
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i];
    if (i === parts.length - 1) {
      result += raw.trim();
      break;
    }
    if (raw.endsWith('  ')) {
      result += `${raw.trim()}\n`;
    } else if (/\\$/.test(raw.trimEnd())) {
      result += `${raw.trimEnd().slice(0, -1).trim()}\n`;
    } else {
      result += `${raw.trim()} `;
    }
  }
  return result.trim();
}
