/**
 * @file blockParser.test.ts
 * @description Unit tests for GFM block-level parsing covering code fences, summaries,
 * dividers, tables, ATX/Setext headings, changelog links, alerts, lists, and paragraphs.
 */

import { parseMarkdownBlocks } from '../utils/markdown/blockParser';

describe('parseMarkdownBlocks', () => {
  it('returns empty array for empty or whitespace input', () => {
    expect(parseMarkdownBlocks('')).toEqual([]);
    expect(parseMarkdownBlocks('   \n  ')).toEqual([]);
  });

  it('parses fenced code blocks, summary tags, horizontal rules, and ATX/Setext headings', () => {
    const md = [
      '```ts',
      'const x = 1;',
      '```',
      '<summary>Details Title</summary>',
      '---',
      '## Heading Two',
      'Setext One',
      '===',
      'Setext Two',
      '---',
    ].join('\n');
    const blocks = parseMarkdownBlocks(md);
    expect(blocks).toEqual([
      { type: 'code-block', text: 'const x = 1;', language: 'ts' },
      { type: 'heading', text: 'Details Title', level: 4 },
      { type: 'divider', text: '' },
      { type: 'heading', text: 'Heading Two', level: 2 },
      { type: 'heading', text: 'Setext One', level: 1 },
      { type: 'heading', text: 'Setext Two', level: 2 },
    ]);
  });

  it('parses GFM tables with alignments and stops on non-row boundaries', () => {
    const md = [
      '| Name | Amt |',
      '| :--- | ---: |',
      '| Food | 200 |',
      '| Cab  | 150 |',
      '',
      'After table',
    ].join('\n');
    const blocks = parseMarkdownBlocks(md);
    expect(blocks[0]).toEqual({
      type: 'table',
      text: '',
      headers: ['Name', 'Amt'],
      rows: [
        ['Food', '200'],
        ['Cab', '150'],
      ],
      alignments: ['left', 'right'],
    });
    expect(blocks[1]).toEqual({ type: 'paragraph', text: 'After table' });
  });

  it('parses changelog links, blockquotes, GitHub alerts, bullets, tasks, and ordered lists', () => {
    const md = [
      '**Full Changelog**: https://github.com/Yoge-2004/expense-tracker/compare/v1...v2',
      '> [!NOTE] Heads up',
      '> More detail',
      '- [x] Done item',
      '  continued line',
      '- Plain bullet',
      '1. First step',
      '2. Second step',
    ].join('\n');
    const blocks = parseMarkdownBlocks(md);
    expect(blocks[0]).toMatchObject({ type: 'changelog-link' });
    expect(blocks[1]).toEqual({
      type: 'blockquote',
      alertType: 'note',
      text: 'Heads up\nMore detail',
    });
    expect(blocks[2]).toEqual({
      type: 'bullet',
      checked: true,
      text: 'Done item continued line',
    });
    expect(blocks[3]).toEqual({ type: 'bullet', text: 'Plain bullet' });
    expect(blocks[4]).toEqual({ type: 'ordered', index: '1', text: 'First step' });
    expect(blocks[5]).toEqual({ type: 'ordered', index: '2', text: 'Second step' });
  });
});
