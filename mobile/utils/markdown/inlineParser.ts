/**
 * @file inlineParser.ts
 * @description GFM inline tokenizer (bold, italic, code, links, images, autolinks, mentions) (SRP).
 */
import { InlineToken } from './types';
import { HTML_ESCAPABLE_PUNCT_RE, MAX_INLINE_DEPTH, findClosingTicks } from './markdownConstants';
import { decodeHtmlEntities, isBoundaryWordChar, isSafeUrl, stripInlineHtmlOutsideCode } from './htmlSanitizer';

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
