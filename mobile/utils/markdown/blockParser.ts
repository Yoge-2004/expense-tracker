/**
 * @file blockParser.ts
 * @description GFM block-level parser (headings, fences, tables, lists, alerts, blockquotes) (SRP).
 */
import { AlertType, MarkdownBlock, TableAlignment } from './types';
import {
  ALERT_TYPES,
  BLOCKQUOTE_RE,
  CHANGELOG_LABELLED_MD_LINK_RE,
  CHANGELOG_MD_LINK_RE,
  CHANGELOG_PLAIN_RE,
  HR_RE,
  SETEXT_H1_RE,
  SETEXT_H2_RE,
  STANDALONE_HTML_WRAPPER_RE,
  SUMMARY_TAG_RE,
  matchFenceOpen,
} from './markdownConstants';
import { indentDepth, isSafeUrl, stripHtmlCommentsRespectingFences, stripInlineHtmlOutsideCode } from './htmlSanitizer';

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

