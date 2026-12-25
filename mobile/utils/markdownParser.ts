/**
 * @file markdownParser.ts
 * @description Pure GitHub Flavored Markdown (GFM) block parser and recursive inline tokenizer
 * for React Native release notes and changelogs. Zero React/RN dependencies so it stays
 * fast, deterministic, and easy to unit-test in isolation.
 */

export type TableAlignment = 'left' | 'center' | 'right';

export type AlertType = 'note' | 'tip' | 'important' | 'warning' | 'caution';

export type MarkdownBlockType =
  | 'heading'
  | 'bullet'
  | 'ordered'
  | 'blockquote'
  | 'code-block'
  | 'table'
  | 'divider'
  | 'paragraph'
  | 'changelog-link';

export interface MarkdownBlock {
  type: MarkdownBlockType;
  text: string;
  level?: number;
  depth?: number;
  checked?: boolean;
  alertType?: AlertType;
  language?: string;
  url?: string;
  index?: string;
  headers?: string[];
  rows?: string[][];
  alignments?: TableAlignment[];
}

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; children: InlineToken[] }
  | { type: 'italic'; children: InlineToken[] }
  | { type: 'bold-italic'; children: InlineToken[] }
  | { type: 'strike'; children: InlineToken[] }
  | { type: 'code'; value: string }
  | { type: 'link'; label: InlineToken[]; url: string }
  | { type: 'image'; alt: string; url: string }
  | { type: 'autolink'; url: string }
  | { type: 'pr'; value: string }
  | { type: 'mention'; value: string };

const MAX_INLINE_DEPTH = 6;
const SAFE_URL_RE = /^(?:https?:\/\/|mailto:)/i;
const SAFE_IMAGE_URL_RE = /^https?:\/\//i;
const SETEXT_H1_RE = /^ {0,3}=+[ \t]*$/;
const SETEXT_H2_RE = /^ {0,3}-+[ \t]*$/;
const HR_RE = /^ {0,3}(?:([-*_])(?:[ \t]*\1){2,}|<hr\s*\/?>)[ \t]*$/i;
const BLOCKQUOTE_RE = /^(\s*)>[ \t]?(.*)$/;
const SUMMARY_TAG_RE = /^<summary>([\s\S]*?)<\/summary>$/i;
const ALERT_TYPES = new Set(['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']);
const WRAPPER_TAGS = new Set(['span', 'small', 'sup', 'sub', 'p', 'div', 'summary', 'details']);

function matchFenceOpen(line: string): { char: string; len: number; language: string } | null {
  let pos = 0;
  while (pos < line.length && pos < 3 && line[pos] === ' ') pos++;
  if (pos >= line.length) return null;
  const ch = line[pos];
  if (ch !== '`' && ch !== '~') return null;
  let end = pos;
  while (end < line.length && line[end] === ch) end++;
  const len = end - pos;
  if (len < 3) return null;
  let langStart = end;
  while (langStart < line.length && (line[langStart] === ' ' || line[langStart] === '\t')) langStart++;
  let langEnd = langStart;
  while (langEnd < line.length && !/\s/.test(line[langEnd])) {
    if (line[langEnd] === '`' || line[langEnd] === '~') return null;
    langEnd++;
  }
  for (let k = langEnd; k < line.length; k++) {
    if (line[k] !== ' ' && line[k] !== '\t') return null;
  }
  return { char: ch, len, language: line.slice(langStart, langEnd) };
}

function matchHeading(line: string): { level: number; text: string } | null {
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

function matchAlertMarker(trimmed: string): { type: AlertType; rest: string } | null {
  if (!trimmed.startsWith('[!')) return null;
  const close = trimmed.indexOf(']', 2);
  if (close < 0) return null;
  const name = trimmed.slice(2, close).toUpperCase();
  if (!ALERT_TYPES.has(name)) return null;
  let pos = close + 1;
  while (pos < trimmed.length && (trimmed[pos] === ' ' || trimmed[pos] === '\t')) pos++;
  return { type: name.toLowerCase() as AlertType, rest: trimmed.slice(pos) };
}

function matchBullet(line: string): { indent: string; rest: string } | null {
  let pos = 0;
  while (pos < line.length && /\s/.test(line[pos])) pos++;
  if (pos >= line.length || !'-*+'.includes(line[pos])) return null;
  const after = pos + 1;
  if (after >= line.length || (line[after] !== ' ' && line[after] !== '\t')) return null;
  let restStart = after;
  while (restStart < line.length && (line[restStart] === ' ' || line[restStart] === '\t')) restStart++;
  return { indent: line.slice(0, pos), rest: line.slice(restStart) };
}

function matchTaskPrefix(text: string): { checked: boolean; rest: string } | null {
  if (text.length < 4 || text[0] !== '[' || text[2] !== ']') return null;
  if (!' xX'.includes(text[1])) return null;
  if (text[3] !== ' ' && text[3] !== '\t') return null;
  let pos = 3;
  while (pos < text.length && (text[pos] === ' ' || text[pos] === '\t')) pos++;
  return { checked: text[1].toLowerCase() === 'x', rest: text.slice(pos) };
}

function matchOrdered(line: string): { indent: string; index: string; rest: string } | null {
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

function matchInlineAnchor(rest: string): { length: number; href: string; body: string } | null {
  if (rest.length < 7 || rest[0] !== '<' || rest[1].toLowerCase() !== 'a' || !/\s/.test(rest[2])) return null;
  const openEnd = rest.indexOf('>', 3);
  if (openEnd < 0) return null;
  const attrs = rest.slice(2, openEnd);
  const hrefIdx = attrs.toLowerCase().indexOf('href=');
  if (hrefIdx < 0) return null;
  const quote = attrs[hrefIdx + 5];
  if (quote !== '"' && quote !== "'") return null;
  const hrefEnd = attrs.indexOf(quote, hrefIdx + 6);
  if (hrefEnd <= hrefIdx + 6) return null;
  const closeIdx = rest.toLowerCase().indexOf('</a>', openEnd + 1);
  if (closeIdx < 0) return null;
  return { length: closeIdx + 4, href: attrs.slice(hrefIdx + 6, hrefEnd), body: rest.slice(openEnd + 1, closeIdx) };
}

function matchInlineWrapperTag(rest: string): number {
  if (rest.length < 3 || rest[0] !== '<') return 0;
  let pos = rest[1] === '/' ? 2 : 1;
  let nameEnd = pos;
  while (nameEnd < rest.length && /[a-zA-Z]/.test(rest[nameEnd])) nameEnd++;
  if (nameEnd === pos || nameEnd >= rest.length) return 0;
  const tag = rest.slice(pos, nameEnd).toLowerCase();
  if (!WRAPPER_TAGS.has(tag)) return 0;
  if (rest[nameEnd] !== '>' && !/\s/.test(rest[nameEnd])) return 0;
  const gt = rest.indexOf('>', nameEnd);
  return gt >= 0 ? gt + 1 : 0;
}
const STANDALONE_HTML_WRAPPER_RE = /^<\/?(?:details|div|section|article|p|br\s*\/?)>$/i;
const CHANGELOG_PLAIN_RE =
  /^(?:\*\*|\*|__|_)?(?:full changelog|compare)(?:\*\*|\*|__|_)?[ \t]*[:：][ \t]*<?(https?:\/\/[^\s>)]+)>?$/i;
const CHANGELOG_MD_LINK_RE =
  /^(?:\*\*|\*|__|_)?\[([^\]]*(?:full changelog|compare)[^\]]*)\]\((https?:\/\/[^\s)]+)\)(?:\*\*|\*|__|_)?$/i;
const CHANGELOG_LABELLED_MD_LINK_RE =
  /^(?:\*\*|\*|__|_)?(?:full changelog|compare)(?:\*\*|\*|__|_)?[ \t]*[:：][ \t]*\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/i;
const HTML_ESCAPABLE_PUNCT_RE = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/;

const NAMED_HTML_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '\u2014',
  ndash: '\u2013',
  hellip: '\u2026',
  bull: '\u2022',
  middot: '\u00B7',
  rarr: '\u2192',
  larr: '\u2190',
  uarr: '\u2191',
  darr: '\u2193',
  harr: '\u2194',
  times: '\u00D7',
  divide: '\u00F7',
  plusmn: '\u00B1',
  asymp: '\u2248',
  le: '\u2264',
  ge: '\u2265',
  ne: '\u2260',
  infin: '\u221E',
  check: '\u2713',
  cross: '\u2717',
  starf: '\u2605',
  euro: '\u20AC',
  pound: '\u00A3',
  yen: '\u00A5',
  deg: '\u00B0',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201C',
  rdquo: '\u201D',
  copy: '\u00A9',
  reg: '\u00AE',
  trade: '\u2122',
};

/** Checks whether a URL uses an allowed scheme before opening it externally. */
export function isSafeUrl(url: string, allowMailto = true): boolean {
  const trimmed = url.trim();
  return allowMailto ? SAFE_URL_RE.test(trimmed) : SAFE_IMAGE_URL_RE.test(trimmed);
}

/** Decodes common named and numeric HTML entities outside code spans. */
export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return code >= 0x20 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return code >= 0x20 && code <= 0x10ffff ? String.fromCodePoint(code) : full;
    }
    return NAMED_HTML_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

function indentDepth(rawIndent: string): number {
  const normalized = rawIndent.replace(/\t/g, '  ');
  return Math.min(4, Math.floor(normalized.length / 2));
}

function isBoundaryWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}

function stripInlineHtmlOutsideCode(input: string): string {
  let out = '';
  let i = 0;

  while (i < input.length) {
    if (input[i] === '`') {
      let tickLen = 0;
      while (i + tickLen < input.length && input[i + tickLen] === '`') tickLen++;
      const closeIdx = findClosingTicks(input, i + tickLen, tickLen);
      if (closeIdx !== -1) {
        out += input.slice(i, closeIdx + tickLen);
        i = closeIdx + tickLen;
        continue;
      }
      out += input.slice(i, i + tickLen);
      i += tickLen;
      continue;
    }

    if (input[i] === '<') {
      const rest = input.slice(i);

      const brMatch = rest.match(/^<br\s*\/?>/i);
      if (brMatch) {
        out += '\n';
        i += brMatch[0].length;
        continue;
      }

      const anchorMatch = matchInlineAnchor(rest);
      if (anchorMatch && isSafeUrl(anchorMatch.href)) {
        out += `[${anchorMatch.body}](${anchorMatch.href})`;
        i += anchorMatch.length;
        continue;
      }

      const codeMatch = rest.match(/^<(?:code|kbd)>([\s\S]*?)<\/(?:code|kbd)>/i);
      if (codeMatch) {
        const inner = decodeHtmlEntities(codeMatch[1]);
        const fence = inner.includes('`') ? '``' : '`';
        const pad = inner.startsWith('`') || inner.endsWith('`') ? ' ' : '';
        out += `${fence}${pad}${inner}${pad}${fence}`;
        i += codeMatch[0].length;
        continue;
      }

      const strongMatch = rest.match(/^<(?:strong|b)>([\s\S]*?)<\/(?:strong|b)>/i);
      if (strongMatch) {
        out += `**${strongMatch[1]}**`;
        i += strongMatch[0].length;
        continue;
      }

      const emMatch = rest.match(/^<(?:em|i)>([\s\S]*?)<\/(?:em|i)>/i);
      if (emMatch) {
        out += `*${emMatch[1]}*`;
        i += emMatch[0].length;
        continue;
      }

      const delMatch = rest.match(/^<(?:del|s|strike)>([\s\S]*?)<\/(?:del|s|strike)>/i);
      if (delMatch) {
        out += `~~${delMatch[1]}~~`;
        i += delMatch[0].length;
        continue;
      }

      const wrapperLen = matchInlineWrapperTag(rest);
      if (wrapperLen > 0) {
        i += wrapperLen;
        continue;
      }
    }

    out += input[i];
    i++;
  }

  return out;
}

function stripHtmlCommentsRespectingFences(lines: string[]): string[] {
  const result: string[] = [];
  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;
  let inComment = false;

  for (const line of lines) {
    if (activeFenceChar) {
      result.push(line);
      const closeRe = new RegExp(`^ {0,3}${activeFenceChar}{${activeFenceLen},}[ \\t]*$`);
      if (closeRe.test(line)) {
        activeFenceChar = null;
        activeFenceLen = 0;
      }
      continue;
    }

    const fenceMatch = matchFenceOpen(line);
    if (fenceMatch && !inComment) {
      activeFenceChar = fenceMatch.char;
      activeFenceLen = fenceMatch.len;
      result.push(line);
      continue;
    }

    let out = '';
    let i = 0;
    while (i < line.length) {
      if (inComment) {
        const endIdx = line.indexOf('-->', i);
        if (endIdx === -1) {
          i = line.length;
          break;
        }
        inComment = false;
        i = endIdx + 3;
        continue;
      }

      if (line[i] === '`') {
        let tickLen = 0;
        while (i + tickLen < line.length && line[i + tickLen] === '`') tickLen++;
        const closeIdx = findClosingTicks(line, i + tickLen, tickLen);
        if (closeIdx !== -1) {
          out += line.slice(i, closeIdx + tickLen);
          i = closeIdx + tickLen;
          continue;
        }
        out += line.slice(i, i + tickLen);
        i += tickLen;
        continue;
      }

      if (line.startsWith('<!--', i)) {
        const endIdx = line.indexOf('-->', i + 4);
        if (endIdx !== -1) {
          i = endIdx + 3;
          continue;
        }
        inComment = true;
        break;
      }

      out += line[i];
      i++;
    }

    // Keep blank lines untouched if the original line was blank; drop lines emptied strictly by comments.
    if (out.length > 0 || line.trim().length === 0) {
      result.push(out);
    }
  }

  return result;
}

/**
 * Splits a GFM table row into trimmed cells while preserving escaped pipes (`\|`)
 * and pipes inside inline backtick code spans (`` `a | b` ``).
 */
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
      if (inTicks === 0) {
        inTicks = tickLen;
      } else if (tickLen === inTicks) {
        inTicks = 0;
      }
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

  if (trimmed.startsWith('|') && cells.length > 0 && cells[0] === '') {
    cells.shift();
  }
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|') && cells.length > 0 && cells[cells.length - 1] === '') {
    cells.pop();
  }

  return cells;
}

function hasUnescapedPipe(line: string): boolean {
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

function isTableSeparator(line: string): boolean {
  if (!hasUnescapedPipe(line)) return false;
  const cells = splitTableCells(line);
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c));
}

function parseTableAlignments(line: string): TableAlignment[] {
  return splitTableCells(line).map((c) => {
    if (c.startsWith(':') && c.endsWith(':') && c.length >= 2) return 'center';
    if (c.endsWith(':')) return 'right';
    return 'left';
  });
}

function matchChangelogLink(trimmed: string): { text: string; url: string } | null {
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
    return {
      text: `Full Changelog (${labelled[1].trim()})`,
      url: labelled[2],
    };
  }
  return null;
}

function startsSpecialBlock(lines: string[], idx: number): boolean {
  const raw = lines[idx];
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (STANDALONE_HTML_WRAPPER_RE.test(trimmed)) return true;
  if (SUMMARY_TAG_RE.test(trimmed)) return true;
  if (matchFenceOpen(raw)) return true;
  if (HR_RE.test(raw)) return true;
  if (matchHeading(raw)) return true;
  if (BLOCKQUOTE_RE.test(raw)) return true;
  if (matchBullet(raw)) return true;
  if (matchOrdered(raw)) return true;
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

function joinWrappedLines(parts: string[]): string {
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

/**
 * Parses GitHub Flavored Markdown release notes into structured block nodes.
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  if (!markdown || !markdown.trim()) return [];

  const rawLines = markdown.split(/\r?\n/);
  const lines = stripHtmlCommentsRespectingFences(rawLines);
  const blocks: MarkdownBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    if (STANDALONE_HTML_WRAPPER_RE.test(trimmed)) {
      i++;
      continue;
    }

    // 1. Fenced code block (```lang or ~~~lang)
    const fenceMatch = matchFenceOpen(rawLine);
    if (fenceMatch) {
      const fenceChar = fenceMatch.char;
      const fenceLen = fenceMatch.len;
      const language = fenceMatch.language || undefined;
      const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && !closeRe.test(lines[j])) {
        codeLines.push(lines[j]);
        j++;
      }
      blocks.push({
        type: 'code-block',
        text: codeLines.join('\n'),
        ...(language ? { language } : {}),
      });
      i = j + 1;
      continue;
    }

    // 2. HTML <summary>...</summary> tag from collapsible <details> sections
    const summaryMatch = trimmed.match(SUMMARY_TAG_RE);
    if (summaryMatch) {
      const text = stripInlineHtmlOutsideCode(summaryMatch[1]).trim();
      if (text) {
        blocks.push({ type: 'heading', text, level: 4 });
      }
      i++;
      continue;
    }

    // 3. Horizontal rule (---, ***, ___, - - -, <hr/>)
    if (HR_RE.test(rawLine)) {
      blocks.push({ type: 'divider', text: '' });
      i++;
      continue;
    }

    // 4. GFM table: header row + separator row (supports \|, pipes in code, single-dash, pipe-less)
    if (i + 1 < lines.length && hasUnescapedPipe(rawLine) && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(rawLine).map((cell) => stripInlineHtmlOutsideCode(cell).trim());
      const alignments = parseTableAlignments(lines[i + 1]);
      if (headers.length === alignments.length) {
        const rows: string[][] = [];
        let j = i + 2;
        while (j < lines.length) {
          const rowLine = lines[j];
          if (!rowLine.trim() || !hasUnescapedPipe(rowLine)) break;
          if (matchFenceOpen(rowLine) || matchHeading(rowLine) || HR_RE.test(rowLine) || BLOCKQUOTE_RE.test(rowLine)) {
            break;
          }
          const rawCells = splitTableCells(rowLine);
          const normalized = headers.map((_, colIdx) => stripInlineHtmlOutsideCode(rawCells[colIdx] ?? '').trim());
          rows.push(normalized);
          j++;
        }
        blocks.push({
          type: 'table',
          text: '',
          headers,
          rows,
          alignments,
        });
        i = j;
        continue;
      }
    }

    // 5. ATX Heading (# .. ######)
    const headingMatch = matchHeading(rawLine);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        text: stripInlineHtmlOutsideCode(headingMatch.text).trim(),
        level: headingMatch.level,
      });
      i++;
      continue;
    }

    // 6. Full changelog / compare link (strictly full-line match)
    const changelog = matchChangelogLink(trimmed);
    if (changelog) {
      blocks.push({
        type: 'changelog-link',
        text: changelog.text,
        url: changelog.url,
      });
      i++;
      continue;
    }

    // 7. Blockquote / GitHub Alert (> [!NOTE] ...)
    const quoteMatch = rawLine.match(BLOCKQUOTE_RE);
    if (quoteMatch) {
      const depth = indentDepth(quoteMatch[1]);
      const quoteLines: string[] = [quoteMatch[2]];
      let j = i + 1;
      while (j < lines.length) {
        const nextQuote = lines[j].match(BLOCKQUOTE_RE);
        if (!nextQuote) break;
        quoteLines.push(nextQuote[2]);
        j++;
      }

      let alertType: AlertType | undefined;
      const firstLineTrimmed = quoteLines[0].trim();
      const alertMatch = matchAlertMarker(firstLineTrimmed);
      if (alertMatch) {
        alertType = alertMatch.type;
        if (alertMatch.rest.trim()) {
          quoteLines[0] = alertMatch.rest.trim();
        } else {
          quoteLines.shift();
        }
      }

      const text = stripInlineHtmlOutsideCode(
        quoteLines
          .map((l) => l.trim())
          .join('\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
      );
      blocks.push({
        type: 'blockquote',
        text,
        ...(alertType ? { alertType } : {}),
        ...(depth > 0 ? { depth } : {}),
      });
      i = j;
      continue;
    }

    // 8. Bullet / Task list item
    const bulletMatch = matchBullet(rawLine);
    if (bulletMatch) {
      const depth = indentDepth(bulletMatch.indent);
      const itemIndent = bulletMatch.indent.replace(/\t/g, '  ').length;
      let firstText = bulletMatch.rest;
      let checked: boolean | undefined;
      const taskMatch = matchTaskPrefix(firstText);
      if (taskMatch) {
        checked = taskMatch.checked;
        firstText = taskMatch.rest;
      }

      const parts = [firstText];
      let j = i + 1;
      while (j < lines.length) {
        const contRaw = lines[j];
        if (!contRaw.trim()) break;
        const contIndent = (contRaw.match(/^\s*/) || [''])[0].replace(/\t/g, '  ').length;
        if (contIndent <= itemIndent || startsSpecialBlock(lines, j)) break;
        parts.push(contRaw);
        j++;
      }

      blocks.push({
        type: 'bullet',
        text: stripInlineHtmlOutsideCode(joinWrappedLines(parts)),
        ...(depth > 0 ? { depth } : {}),
        ...(checked !== undefined ? { checked } : {}),
      });
      i = j;
      continue;
    }

    // 9. Ordered list item
    const orderedMatch = matchOrdered(rawLine);
    if (orderedMatch) {
      const depth = indentDepth(orderedMatch.indent);
      const itemIndent = orderedMatch.indent.replace(/\t/g, '  ').length;
      const parts = [orderedMatch.rest];
      let j = i + 1;
      while (j < lines.length) {
        const contRaw = lines[j];
        if (!contRaw.trim()) break;
        const contIndent = (contRaw.match(/^\s*/) || [''])[0].replace(/\t/g, '  ').length;
        if (contIndent <= itemIndent || startsSpecialBlock(lines, j)) break;
        parts.push(contRaw);
        j++;
      }

      blocks.push({
        type: 'ordered',
        index: orderedMatch.index,
        text: stripInlineHtmlOutsideCode(joinWrappedLines(parts)),
        ...(depth > 0 ? { depth } : {}),
      });
      i = j;
      continue;
    }

    // 10. Setext heading (single-line title followed immediately by === or ---)
    if (i + 1 < lines.length && (SETEXT_H1_RE.test(lines[i + 1]) || SETEXT_H2_RE.test(lines[i + 1]))) {
      const level = SETEXT_H1_RE.test(lines[i + 1]) ? 1 : 2;
      blocks.push({
        type: 'heading',
        text: stripInlineHtmlOutsideCode(trimmed),
        level,
      });
      i += 2;
      continue;
    }

    // 11. Paragraph (joins consecutive plain lines)
    const paraLines = [rawLine];
    let j = i + 1;
    while (j < lines.length && !startsSpecialBlock(lines, j)) {
      if (j + 1 < lines.length && (SETEXT_H1_RE.test(lines[j + 1]) || SETEXT_H2_RE.test(lines[j + 1]))) {
        break;
      }
      paraLines.push(lines[j]);
      j++;
    }

    const joined = stripInlineHtmlOutsideCode(joinWrappedLines(paraLines)).trim();
    if (joined) {
      blocks.push({ type: 'paragraph', text: joined });
    }
    i = j;
  }

  return blocks;
}

function findClosingTicks(text: string, start: number, tickLen: number): number {
  let pos = start;
  while (pos < text.length) {
    const idx = text.indexOf('`', pos);
    if (idx === -1) return -1;
    let run = 0;
    while (idx + run < text.length && text[idx + run] === '`') run++;
    if (run === tickLen) return idx;
    pos = idx + run;
  }
  return -1;
}

/** Finds a matching closing delimiter (`**`, `__`, `*`, `_`, `***`, `~~`), skipping code spans and nested pairs. */
function findClosingDelimiter(text: string, start: number, delimiter: string): number {
  const len = delimiter.length;
  const char = delimiter[0];
  let i = start;
  let nestedPairs = 0;

  while (i <= text.length - len) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }

    if (text[i] === '`') {
      let tickLen = 0;
      while (i + tickLen < text.length && text[i + tickLen] === '`') tickLen++;
      const closeTick = findClosingTicks(text, i + tickLen, tickLen);
      if (closeTick !== -1) {
        i = closeTick + tickLen;
        continue;
      }
      i += tickLen;
      continue;
    }

    if (text.startsWith(delimiter, i)) {
      const prev = i > 0 ? text[i - 1] : undefined;
      const next = i + len < text.length ? text[i + len] : undefined;
      const isUnderscore = char === '_';
      const canClose =
        prev !== undefined &&
        !/\s/.test(prev) &&
        (!isUnderscore || !isBoundaryWordChar(next));

      // Skip runs longer than `len` when looking for single `*`/`_` (e.g. `**bold**` inside `*italic*`).
      if (len === 1 && (prev === char || next === char)) {
        let run = 0;
        while (i + run < text.length && text[i + run] === char) run++;
        i += run;
        continue;
      }

      if (len === 2 && char === '*' && next === '*') {
        // Encountered `***` inside `**...`: treat the closing `**` at the end of the triple run carefully.
        if (canClose && i > start) return i + 1;
      }

      if (canClose && i > start) {
        if (nestedPairs === 0) return i;
        nestedPairs--;
        i += len;
        continue;
      }

      const canOpen =
        next !== undefined &&
        !/\s/.test(next) &&
        (!isUnderscore || !isBoundaryWordChar(prev));
      if (canOpen) {
        nestedPairs++;
        i += len;
        continue;
      }
    }

    i++;
  }

  return -1;
}

function findMatchingBracket(text: string, openIdx: number): number {
  let depth = 0;
  let i = openIdx;
  while (i < text.length) {
    if (text[i] === '\\' && i + 1 < text.length) {
      i += 2;
      continue;
    }
    if (text[i] === '`') {
      let tickLen = 0;
      while (i + tickLen < text.length && text[i + tickLen] === '`') tickLen++;
      const closeTick = findClosingTicks(text, i + tickLen, tickLen);
      if (closeTick !== -1) {
        i = closeTick + tickLen;
        continue;
      }
    }
    if (text[i] === '[') depth++;
    else if (text[i] === ']') {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

function parseLinkDestination(text: string, openParenIdx: number): { url: string; endIdx: number } | null {
  let i = openParenIdx + 1;
  while (i < text.length && /\s/.test(text[i])) i++;
  if (i >= text.length) return null;

  let url = '';
  if (text[i] === '<') {
    const closeAngle = text.indexOf('>', i + 1);
    if (closeAngle === -1) return null;
    url = text.slice(i + 1, closeAngle).trim();
    i = closeAngle + 1;
  } else {
    let parenDepth = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '\\' && i + 1 < text.length) {
        url += text[i + 1];
        i += 2;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
        url += ch;
        i++;
        continue;
      }
      if (ch === ')') {
        if (parenDepth === 0) break;
        parenDepth--;
        url += ch;
        i++;
        continue;
      }
      if (/\s/.test(ch)) break;
      url += ch;
      i++;
    }
  }

  while (i < text.length && /\s/.test(text[i])) i++;
  // Optional link title: "title" or 'title'
  if (i < text.length && (text[i] === '"' || text[i] === "'")) {
    const quote = text[i];
    i++;
    while (i < text.length && text[i] !== quote) {
      if (text[i] === '\\' && i + 1 < text.length) i++;
      i++;
    }
    if (i >= text.length) return null;
    i++;
    while (i < text.length && /\s/.test(text[i])) i++;
  }

  if (i >= text.length || text[i] !== ')') return null;
  return { url: decodeHtmlEntities(url.trim()), endIdx: i };
}

function trimAutolinkTrailingPunctuation(rawUrl: string): string {
  let url = rawUrl;
  while (url.length > 0) {
    const last = url[url.length - 1];
    if (/[.,;:!?]/.test(last)) {
      url = url.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const opens = (url.match(/\(/g) || []).length;
      const closes = (url.match(/\)/g) || []).length;
      if (closes > opens) {
        url = url.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return url;
}

/**
 * Parses inline GFM syntax into nested tokens supporting bold, italic, bold-italic,
 * strikethrough, inline code (single/multi backtick), links, images, autolinks,
 * `#123` references, `@mentions`, backslash escapes, and HTML entities.
 */
export function parseInlineTokens(text: string, depth = 0): InlineToken[] {
  if (!text) return [];
  if (depth >= MAX_INLINE_DEPTH) {
    return [{ type: 'text', value: decodeHtmlEntities(text) }];
  }

  const tokens: InlineToken[] = [];
  let buf = '';

  const flush = () => {
    if (buf.length > 0) {
      tokens.push({ type: 'text', value: decodeHtmlEntities(buf) });
      buf = '';
    }
  };

  let i = 0;
  while (i < text.length) {
    const ch = text[i];

    // 1. Backslash escape (e.g. \"Browse Receipt\", \|, \*)
    if (ch === '\\' && i + 1 < text.length && HTML_ESCAPABLE_PUNCT_RE.test(text[i + 1])) {
      buf += text[i + 1];
      i += 2;
      continue;
    }

    // 2. Inline code span (`code` or ``code with `tick` ``)
    if (ch === '`') {
      let tickLen = 0;
      while (i + tickLen < text.length && text[i + tickLen] === '`') tickLen++;
      const closeIdx = findClosingTicks(text, i + tickLen, tickLen);
      if (closeIdx !== -1) {
        let code = text.slice(i + tickLen, closeIdx).replace(/\n/g, ' ');
        if (code.length >= 2 && code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code)) {
          code = code.slice(1, -1);
        }
        flush();
        tokens.push({ type: 'code', value: code });
        i = closeIdx + tickLen;
        continue;
      }
      buf += text.slice(i, i + tickLen);
      i += tickLen;
      continue;
    }

    // 3. Markdown image: ![alt](url)
    if (ch === '!' && text[i + 1] === '[') {
      const closeBracket = findMatchingBracket(text, i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const dest = parseLinkDestination(text, closeBracket + 1);
        if (dest) {
          const alt = decodeHtmlEntities(text.slice(i + 2, closeBracket).trim());
          flush();
          if (isSafeUrl(dest.url, false)) {
            tokens.push({ type: 'image', alt: alt || 'Image', url: dest.url });
          } else if (alt) {
            tokens.push({ type: 'text', value: alt });
          }
          i = dest.endIdx + 1;
          continue;
        }
      }
    }

    // 4. Markdown link: [label](url)
    if (ch === '[') {
      const closeBracket = findMatchingBracket(text, i);
      if (closeBracket !== -1 && text[closeBracket + 1] === '(') {
        const dest = parseLinkDestination(text, closeBracket + 1);
        if (dest) {
          const rawLabel = text.slice(i + 1, closeBracket);
          const labelTokens = parseInlineTokens(rawLabel, depth + 1);
          flush();
          if (isSafeUrl(dest.url)) {
            tokens.push({ type: 'link', label: labelTokens, url: dest.url });
          } else {
            tokens.push(...labelTokens);
          }
          i = dest.endIdx + 1;
          continue;
        }
      }
    }

    // 5. Angle-bracket autolink: <https://...> or <mailto:...>
    if (ch === '<') {
      const angleMatch = text.slice(i).match(/^<((?:https?:\/\/|mailto:)[^\s>]+)>/i);
      if (angleMatch && isSafeUrl(angleMatch[1])) {
        flush();
        tokens.push({ type: 'autolink', url: decodeHtmlEntities(angleMatch[1]) });
        i += angleMatch[0].length;
        continue;
      }
    }

    // 6. Bare URL autolink: https://... or http://...
    if ((ch === 'h' || ch === 'H') && /^https?:\/\//i.test(text.slice(i))) {
      const prev = i > 0 ? text[i - 1] : undefined;
      if (!isBoundaryWordChar(prev)) {
        const urlMatch = text.slice(i).match(/^https?:\/\/[^\s<>]+/i);
        if (urlMatch) {
          const cleanUrl = trimAutolinkTrailingPunctuation(urlMatch[0]);
          if (cleanUrl.length > 8 && isSafeUrl(cleanUrl, false)) {
            flush();
            tokens.push({ type: 'autolink', url: cleanUrl });
            i += cleanUrl.length;
            continue;
          }
        }
      }
    }

    // 7. Bold + italic: ***text*** or ___text___
    if (
      (text.startsWith('***', i) || text.startsWith('___', i)) &&
      i + 3 < text.length &&
      !/\s/.test(text[i + 3])
    ) {
      const delim = text.slice(i, i + 3);
      const prev = i > 0 ? text[i - 1] : undefined;
      if (delim !== '___' || !isBoundaryWordChar(prev)) {
        const closeIdx = findClosingDelimiter(text, i + 3, delim);
        if (closeIdx !== -1) {
          flush();
          tokens.push({
            type: 'bold-italic',
            children: parseInlineTokens(text.slice(i + 3, closeIdx), depth + 1),
          });
          i = closeIdx + 3;
          continue;
        }
      }
    }

    // 8. Bold: **text** or __text__
    if (
      (text.startsWith('**', i) || text.startsWith('__', i)) &&
      i + 2 < text.length &&
      !/\s/.test(text[i + 2])
    ) {
      const delim = text.slice(i, i + 2);
      const prev = i > 0 ? text[i - 1] : undefined;
      if (delim !== '__' || !isBoundaryWordChar(prev)) {
        const closeIdx = findClosingDelimiter(text, i + 2, delim);
        if (closeIdx !== -1) {
          flush();
          tokens.push({
            type: 'bold',
            children: parseInlineTokens(text.slice(i + 2, closeIdx), depth + 1),
          });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // 9. Strikethrough: ~~text~~
    if (text.startsWith('~~', i) && i + 2 < text.length && !/\s/.test(text[i + 2])) {
      const closeIdx = findClosingDelimiter(text, i + 2, '~~');
      if (closeIdx !== -1) {
        flush();
        tokens.push({
          type: 'strike',
          children: parseInlineTokens(text.slice(i + 2, closeIdx), depth + 1),
        });
        i = closeIdx + 2;
        continue;
      }
    }

    // 10. Italic: *text* or _text_ (respects word boundaries so snake_case is preserved)
    if ((ch === '*' || ch === '_') && i + 1 < text.length && !/\s/.test(text[i + 1]) && text[i + 1] !== ch) {
      const prev = i > 0 ? text[i - 1] : undefined;
      if (ch !== '_' || !isBoundaryWordChar(prev)) {
        const closeIdx = findClosingDelimiter(text, i + 1, ch);
        if (closeIdx !== -1) {
          flush();
          tokens.push({
            type: 'italic',
            children: parseInlineTokens(text.slice(i + 1, closeIdx), depth + 1),
          });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    // 11. PR / Issue reference: #123
    if (ch === '#') {
      const prev = i > 0 ? text[i - 1] : undefined;
      if (!isBoundaryWordChar(prev)) {
        const prMatch = text.slice(i).match(/^#\d+\b/);
        if (prMatch) {
          flush();
          tokens.push({ type: 'pr', value: prMatch[0] });
          i += prMatch[0].length;
          continue;
        }
      }
    }

    // 12. Contributor mention: @username (skips email addresses like user@gmail.com)
    if (ch === '@') {
      const prev = i > 0 ? text[i - 1] : undefined;
      const isEmailLike = prev !== undefined && /[A-Za-z0-9._+-]/.test(prev);
      if (!isEmailLike) {
        const mentionMatch = text.slice(i).match(/^@[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?/);
        if (mentionMatch) {
          flush();
          tokens.push({ type: 'mention', value: mentionMatch[0] });
          i += mentionMatch[0].length;
          continue;
        }
      }
    }

    buf += ch;
    i++;
  }

  flush();
  return tokens;
}

function flattenTokensToText(tokens: InlineToken[]): string {
  let out = '';
  for (const token of tokens) {
    switch (token.type) {
      case 'text':
      case 'code':
      case 'pr':
      case 'mention':
        out += token.value;
        break;
      case 'bold':
      case 'italic':
      case 'bold-italic':
      case 'strike':
        out += flattenTokensToText(token.children);
        break;
      case 'link':
        out += flattenTokensToText(token.label);
        break;
      case 'image':
        out += token.alt;
        break;
      case 'autolink':
        out += token.url;
        break;
    }
  }
  return out;
}

/** Extracts plain visible text from inline Markdown for column sizing and icon matching. */
export function plainTextFromMarkdown(markdown: string): string {
  return flattenTokensToText(parseInlineTokens(markdown));
}
