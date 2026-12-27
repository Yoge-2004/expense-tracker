/**
 * @file htmlSanitizer.ts
 * @description Fence-aware inline HTML stripping and HTML comment removal (SRP).
 * Re-exports entity decoding and URL safety helpers from `htmlEntities.ts`.
 */
import { WRAPPER_TAGS, findClosingTicks, matchFenceOpen } from './markdownConstants';
import { decodeHtmlEntities, isSafeUrl } from './htmlEntities';

export { decodeHtmlEntities, indentDepth, isBoundaryWordChar, isSafeUrl } from './htmlEntities';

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
