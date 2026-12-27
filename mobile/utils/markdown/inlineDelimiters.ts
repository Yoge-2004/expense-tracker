/**
 * @file inlineDelimiters.ts
 * @description Delimiter scanning, bracket matching, link destination parsing, and token flattening helpers (SRP).
 */
import { InlineToken } from './types';
import { findClosingTicks } from './markdownConstants';
import { decodeHtmlEntities, isBoundaryWordChar } from './htmlSanitizer';

export function findClosingDelimiter(text: string, start: number, delimiter: string): number {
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

      if (len === 1 && (prev === char || next === char)) {
        let run = 0;
        while (i + run < text.length && text[i + run] === char) run++;
        i += run;
        continue;
      }

      if (len === 2 && char === '*' && next === '*') {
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

export function findMatchingBracket(text: string, openIdx: number): number {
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

export function parseLinkDestination(text: string, openParenIdx: number): { url: string; endIdx: number } | null {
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

export function trimAutolinkTrailingPunctuation(rawUrl: string): string {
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

export function flattenTokensToText(tokens: InlineToken[]): string {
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
