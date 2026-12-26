import { SAFE_IMAGE_URL_RE, SAFE_URL_RE, WRAPPER_TAGS, findClosingTicks, matchFenceOpen } from './markdownConstants';
/**
 * @file htmlSanitizer.ts
 * @description HTML entity decoding, safe URL validation, and fence-aware inline HTML stripping (SRP).
 */

export function matchInlineAnchor(rest: string): { length: number; href: string; body: string } | null {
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

export function matchInlineWrapperTag(rest: string): number {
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

export function indentDepth(rawIndent: string): number {
  const normalized = rawIndent.replace(/\t/g, '  ');
  return Math.min(4, Math.floor(normalized.length / 2));
}

export function isBoundaryWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[A-Za-z0-9]/.test(ch);
}

export function stripInlineHtmlOutsideCode(input: string): string {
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

export function stripHtmlCommentsRespectingFences(lines: string[]): string[] {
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
