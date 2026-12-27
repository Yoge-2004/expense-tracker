/**
 * @file blockParser.ts
 * @description GFM block-level parser (headings, fences, tables, lists, alerts, blockquotes) (SRP).
 */
import { AlertType, MarkdownBlock } from './types';
import {
  BLOCKQUOTE_RE,
  HR_RE,
  SETEXT_H1_RE,
  SETEXT_H2_RE,
  STANDALONE_HTML_WRAPPER_RE,
  SUMMARY_TAG_RE,
  matchFenceOpen,
} from './markdownConstants';
import { indentDepth, stripHtmlCommentsRespectingFences, stripInlineHtmlOutsideCode } from './htmlSanitizer';
import {
  hasUnescapedPipe,
  isTableSeparator,
  joinWrappedLines,
  matchAlertMarker,
  matchBullet,
  matchChangelogLink,
  matchHeading,
  matchOrdered,
  matchTaskPrefix,
  parseTableAlignments,
  splitTableCells,
  startsSpecialBlock,
} from './blockMatchers';

export { splitTableCells };

function collectListContinuation(
  lines: string[],
  startIdx: number,
  itemIndent: number,
  firstText: string
): { parts: string[]; nextIdx: number } {
  const parts = [firstText];
  let j = startIdx + 1;
  while (j < lines.length) {
    const contRaw = lines[j];
    if (!contRaw.trim()) break;
    const contIndent = (contRaw.match(/^\s*/) || [''])[0].replace(/\t/g, '  ').length;
    if (contIndent <= itemIndent || startsSpecialBlock(lines, j)) break;
    parts.push(contRaw);
    j++;
  }
  return { parts, nextIdx: j };
}

/**
 * Parses GitHub Flavored Markdown release notes into structured block nodes.
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  if (!markdown || !markdown.trim()) return [];

  const lines = stripHtmlCommentsRespectingFences(markdown.split(/\r?\n/));
  const blocks: MarkdownBlock[] = [];

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    if (!trimmed || STANDALONE_HTML_WRAPPER_RE.test(trimmed)) {
      i++;
      continue;
    }

    // 1. Fenced code block (```lang or ~~~lang)
    const fenceMatch = matchFenceOpen(rawLine);
    if (fenceMatch) {
      const language = fenceMatch.language || undefined;
      const closeRe = new RegExp(`^ {0,3}${fenceMatch.char}{${fenceMatch.len},}[ \\t]*$`);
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
      if (text) blocks.push({ type: 'heading', text, level: 4 });
      i++;
      continue;
    }

    // 3. Horizontal rule (---, ***, ___, - - -, <hr/>)
    if (HR_RE.test(rawLine)) {
      blocks.push({ type: 'divider', text: '' });
      i++;
      continue;
    }

    // 4. GFM table: header row + separator row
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
          rows.push(headers.map((_, colIdx) => stripInlineHtmlOutsideCode(rawCells[colIdx] ?? '').trim()));
          j++;
        }
        blocks.push({ type: 'table', text: '', headers, rows, alignments });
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

    // 6. Full changelog / compare link
    const changelog = matchChangelogLink(trimmed);
    if (changelog) {
      blocks.push({ type: 'changelog-link', text: changelog.text, url: changelog.url });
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
      const alertMatch = matchAlertMarker(quoteLines[0].trim());
      if (alertMatch) {
        alertType = alertMatch.type;
        if (alertMatch.rest.trim()) quoteLines[0] = alertMatch.rest.trim();
        else quoteLines.shift();
      }

      const text = stripInlineHtmlOutsideCode(
        quoteLines.map((l) => l.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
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
      const taskMatch = matchTaskPrefix(bulletMatch.rest);
      const firstText = taskMatch ? taskMatch.rest : bulletMatch.rest;
      const checked = taskMatch ? taskMatch.checked : undefined;
      const { parts, nextIdx } = collectListContinuation(lines, i, itemIndent, firstText);
      blocks.push({
        type: 'bullet',
        text: stripInlineHtmlOutsideCode(joinWrappedLines(parts)),
        ...(depth > 0 ? { depth } : {}),
        ...(checked !== undefined ? { checked } : {}),
      });
      i = nextIdx;
      continue;
    }

    // 9. Ordered list item
    const orderedMatch = matchOrdered(rawLine);
    if (orderedMatch) {
      const depth = indentDepth(orderedMatch.indent);
      const itemIndent = orderedMatch.indent.replace(/\t/g, '  ').length;
      const { parts, nextIdx } = collectListContinuation(lines, i, itemIndent, orderedMatch.rest);
      blocks.push({
        type: 'ordered',
        index: orderedMatch.index,
        text: stripInlineHtmlOutsideCode(joinWrappedLines(parts)),
        ...(depth > 0 ? { depth } : {}),
      });
      i = nextIdx;
      continue;
    }

    // 10. Setext heading
    if (i + 1 < lines.length && (SETEXT_H1_RE.test(lines[i + 1]) || SETEXT_H2_RE.test(lines[i + 1]))) {
      const level = SETEXT_H1_RE.test(lines[i + 1]) ? 1 : 2;
      blocks.push({ type: 'heading', text: stripInlineHtmlOutsideCode(trimmed), level });
      i += 2;
      continue;
    }

    // 11. Paragraph
    const paraLines = [rawLine];
    let j = i + 1;
    while (j < lines.length && !startsSpecialBlock(lines, j)) {
      if (j + 1 < lines.length && (SETEXT_H1_RE.test(lines[j + 1]) || SETEXT_H2_RE.test(lines[j + 1]))) break;
      paraLines.push(lines[j]);
      j++;
    }
    const joined = stripInlineHtmlOutsideCode(joinWrappedLines(paraLines)).trim();
    if (joined) blocks.push({ type: 'paragraph', text: joined });
    i = j;
  }

  return blocks;
}
