/**
 * @file markdownParser.ts
 * @description Public facade re-exporting the modular GFM Markdown parser from {@link ./markdown} (SRP / OCP).
 */
export type {
  TableAlignment,
  AlertType,
  MarkdownBlockType,
  MarkdownBlock,
  InlineToken,
} from './markdown/types';
export { isSafeUrl, decodeHtmlEntities } from './markdown/htmlSanitizer';
export { splitTableCells, parseMarkdownBlocks } from './markdown/blockParser';
export { parseInlineTokens, plainTextFromMarkdown } from './markdown/inlineParser';
