/**
 * @file types.ts
 * @description AST block and inline token contracts for the GFM Markdown parser (SRP / ISP).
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
