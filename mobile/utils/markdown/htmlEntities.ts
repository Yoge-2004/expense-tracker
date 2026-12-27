/**
 * @file htmlEntities.ts
 * @description Named/numeric HTML entity decoding, safe URL scheme checks, and markdown token boundary helpers.
 */
import { SAFE_IMAGE_URL_RE, SAFE_URL_RE } from './markdownConstants';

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
