/**
 * @file markdownConstants.ts
 * @description Shared regexes, limits, and low-level fence/backtick scanners for the GFM parser (SRP).
 */
import { AlertType } from './types';

export const MAX_INLINE_DEPTH = 6;
export const SAFE_URL_RE = /^(?:https?:\/\/|mailto:)/i;
export const SAFE_IMAGE_URL_RE = /^https?:\/\//i;
export const SETEXT_H1_RE = /^ {0,3}=+[ \t]*$/;
export const SETEXT_H2_RE = /^ {0,3}-+[ \t]*$/;
export const HR_RE = /^ {0,3}(?:([-*_])(?:[ \t]*\1){2,}|<hr\s*\/?>)[ \t]*$/i;
export const BLOCKQUOTE_RE = /^(\s*)>[ \t]?(.*)$/;
export const SUMMARY_TAG_RE = /^<summary>([\s\S]*?)<\/summary>$/i;
export const ALERT_TYPES = new Set(['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION']);
export const WRAPPER_TAGS = new Set(['span', 'small', 'sup', 'sub', 'p', 'div', 'summary', 'details']);

export function matchFenceOpen(line: string): { char: string; len: number; language: string } | null {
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

export function findClosingTicks(text: string, start: number, tickLen: number): number {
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

export const CHANGELOG_LABELLED_MD_LINK_RE =
  /^(?:\*\*|\*|__|_)?(?:full changelog|compare)(?:\*\*|\*|__|_)?[ \t]*[:：][ \t]*\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/i;
export const CHANGELOG_MD_LINK_RE =
  /^(?:\*\*|\*|__|_)?\[([^\]]*(?:full changelog|compare)[^\]]*)\]\((https?:\/\/[^\s)]+)\)(?:\*\*|\*|__|_)?$/i;
export const CHANGELOG_PLAIN_RE =
  /^(?:\*\*|\*|__|_)?(?:full changelog|compare)(?:\*\*|\*|__|_)?[ \t]*[:：][ \t]*<?(https?:\/\/[^\s>)]+)>?$/i;
export const STANDALONE_HTML_WRAPPER_RE = /^<\/?(?:details|div|section|article|p|br\s*\/?)>$/i;
export const HTML_ESCAPABLE_PUNCT_RE = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]$/;
