import fs from 'fs';
import path from 'path';
import { parseReleaseNotes, FormattedReleaseNotes } from '../components/release-notes/FormattedReleaseNotes';
import {
  isSafeUrl,
  parseInlineTokens,
  plainTextFromMarkdown,
  splitTableCells,
} from '../utils/markdownParser';

describe('FormattedReleaseNotes and parseReleaseNotes', () => {
  it('exports a valid component', () => {
    expect(FormattedReleaseNotes).toBeDefined();
    expect(typeof FormattedReleaseNotes).toBe('object'); // React.memo component
  });

  it('parses empty or whitespace notes to empty array', () => {
    expect(parseReleaseNotes('')).toEqual([]);
    expect(parseReleaseNotes('   \n\n  ')).toEqual([]);
  });

  it('parses headings with smart icon mapping', () => {
    const markdown = [
      "## What's Changed",
      '## Bug Fixes',
      '### Performance Improvements',
      '## Documentation Updates',
      '## Miscellaneous',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toHaveLength(5);
    expect(blocks[0]).toMatchObject({
      type: 'heading',
      text: "What's Changed",
      level: 2,
      icon: 'sparkles-outline',
    });
    expect(blocks[1]).toMatchObject({
      type: 'heading',
      text: 'Bug Fixes',
      level: 2,
      icon: 'shield-checkmark-outline',
    });
    expect(blocks[2]).toMatchObject({
      type: 'heading',
      text: 'Performance Improvements',
      level: 3,
      icon: 'flash-outline',
    });
    expect(blocks[3]).toMatchObject({
      type: 'heading',
      text: 'Documentation Updates',
      level: 2,
      icon: 'document-text-outline',
    });
    expect(blocks[4]).toMatchObject({
      type: 'heading',
      text: 'Miscellaneous',
      level: 2,
      icon: 'cube-outline',
    });
  });

  it('preserves heading levels 1-6 and setext headings with inline markdown intact', () => {
    const markdown = [
      'Release Title',
      '===',
      '#### 1. **Inline** `code` Heading',
      '###### Deep Heading',
      'Section Title',
      '---',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toMatchObject({ type: 'heading', text: 'Release Title', level: 1 });
    expect(blocks[1]).toMatchObject({
      type: 'heading',
      text: '1. **Inline** `code` Heading',
      level: 4,
    });
    expect(blocks[2]).toMatchObject({ type: 'heading', text: 'Deep Heading', level: 6 });
    expect(blocks[3]).toMatchObject({ type: 'heading', text: 'Section Title', level: 2 });
  });

  it('parses bullet points accurately', () => {
    const markdown = [
      '* Add dark mode syncing by @alice in #101',
      '- Fix splash screen color flashing by @bob in #102',
      '+ Improve test execution reliability',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toMatchObject({
      type: 'bullet',
      text: 'Add dark mode syncing by @alice in #101',
    });
    expect(blocks[1]).toMatchObject({
      type: 'bullet',
      text: 'Fix splash screen color flashing by @bob in #102',
    });
    expect(blocks[2]).toMatchObject({
      type: 'bullet',
      text: 'Improve test execution reliability',
    });
  });

  it('parses nested lists, task lists, and indented blockquotes', () => {
    const markdown = [
      '- Parent item',
      '  - Child item',
      '    - [x] Done task',
      '    - [ ] Pending task',
      '  > *VirtualizedLists should never be nested*',
      '  1. Nested step',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toEqual([
      { type: 'bullet', text: 'Parent item' },
      { type: 'bullet', text: 'Child item', depth: 1 },
      { type: 'bullet', text: 'Done task', depth: 2, checked: true },
      { type: 'bullet', text: 'Pending task', depth: 2, checked: false },
      { type: 'blockquote', text: '*VirtualizedLists should never be nested*', depth: 1 },
      { type: 'ordered', index: '1', text: 'Nested step', depth: 1 },
    ]);
  });

  it('parses GitHub alerts and multi-line blockquotes', () => {
    const markdown = [
      '> [!WARNING]',
      '> Back up your ledger before upgrading.',
      '> Verify the checksum.',
      '',
      '> [!TIP] Enable auto-updates in Settings.',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toEqual([
      {
        type: 'blockquote',
        alertType: 'warning',
        text: 'Back up your ledger before upgrading.\nVerify the checksum.',
      },
      {
        type: 'blockquote',
        alertType: 'tip',
        text: 'Enable auto-updates in Settings.',
      },
    ]);
  });

  it('parses fenced code blocks without interpreting markdown or HTML comments inside', () => {
    const markdown = [
      '```bash',
      '# Not a heading',
      '<!-- keep comment -->',
      'sha256sum expense-tracker.apk',
      '```',
      '',
      '~~~json',
      '{"ok": true}',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toEqual([
      {
        type: 'code-block',
        language: 'bash',
        text: '# Not a heading\n<!-- keep comment -->\nsha256sum expense-tracker.apk',
      },
      {
        type: 'code-block',
        language: 'json',
        text: '{"ok": true}',
      },
    ]);
  });

  it('parses changelog compare links strictly without swallowing regular prose', () => {
    const markdown = [
      '**Full Changelog**: https://github.com/org/repo/compare/v1.0.11...v1.0.12',
      '**[Full Changelog](https://github.com/org/repo/compare/v1.1.0...v1.1.1)**',
      '**Full Changelog**: [v1.1.0...v1.1.1](https://github.com/org/repo/compare/v1.1.0...v1.1.1)',
      'Please compare https://example.com/a and https://example.com/b carefully.',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toEqual([
      {
        type: 'changelog-link',
        text: 'View Full Commit Changelog',
        url: 'https://github.com/org/repo/compare/v1.0.11...v1.0.12',
      },
      {
        type: 'changelog-link',
        text: 'Full Changelog',
        url: 'https://github.com/org/repo/compare/v1.1.0...v1.1.1',
      },
      {
        type: 'changelog-link',
        text: 'Full Changelog (v1.1.0...v1.1.1)',
        url: 'https://github.com/org/repo/compare/v1.1.0...v1.1.1',
      },
      {
        type: 'paragraph',
        text: 'Please compare https://example.com/a and https://example.com/b carefully.',
      },
    ]);
  });

  it('parses GFM tables, horizontal dividers, and ordered lists cleanly', () => {
    const markdown = [
      '---',
      '| Attribute | Details |',
      '| :--- | ---: |',
      '| **Release Version** | 1.1.0 |',
      '| **Package ID** | `com.yoge.expensetracker` |',
      '1. Download the APK asset.',
      '2. Verify SHA-256 checksum.',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toEqual({ type: 'divider', text: '' });
    expect(blocks[1]).toEqual({
      type: 'table',
      text: '',
      headers: ['Attribute', 'Details'],
      rows: [
        ['**Release Version**', '1.1.0'],
        ['**Package ID**', '`com.yoge.expensetracker`'],
      ],
      alignments: ['left', 'right'],
    });
    expect(blocks[2]).toEqual({ type: 'ordered', index: '1', text: 'Download the APK asset.' });
    expect(blocks[3]).toEqual({ type: 'ordered', index: '2', text: 'Verify SHA-256 checksum.' });
  });

  it('handles escaped pipes, code pipes, single-dash separators, pipe-less tables, and <br> in cells', () => {
    expect(splitTableCells('| A \\| B | `x | y` | C |')).toEqual(['A | B', '`x | y`', 'C']);

    const markdown = [
      'Col A | Col B | Col C',
      '- | :-: | -:',
      'One\\|Two | `a | b` | Line1<br/>Line2',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toEqual([
      {
        type: 'table',
        text: '',
        headers: ['Col A', 'Col B', 'Col C'],
        rows: [['One|Two', '`a | b`', 'Line1\nLine2']],
        alignments: ['left', 'center', 'right'],
      },
    ]);
  });

  it('joins wrapped paragraph lines and strips HTML comments and wrapper tags outside code spans', () => {
    const markdown = [
      '<!-- internal note',
      'multi-line comment -->',
      'First line of paragraph',
      'second line continues.',
      '',
      '<details>',
      '<summary>More Details</summary>',
      'Press <kbd>Ctrl</kbd> + <strong>K</strong> &amp; check `<ScrollContext.Provider value={null}>`',
      '</details>',
    ].join('\n');

    const blocks = parseReleaseNotes(markdown);
    expect(blocks).toEqual([
      { type: 'paragraph', text: 'First line of paragraph second line continues.' },
      { type: 'heading', text: 'More Details', level: 4, icon: 'cube-outline' },
      {
        type: 'paragraph',
        text: 'Press `Ctrl` + **K** &amp; check `<ScrollContext.Provider value={null}>`',
      },
    ]);
  });

  it('parses the actual mobile/release-notes.md file cleanly', () => {
    const filePath = path.resolve(__dirname, '../release-notes.md');
    const content = fs.readFileSync(filePath, 'utf8');
    const blocks = parseReleaseNotes(content);

    expect(blocks.some((b) => b.type === 'heading' && b.level === 1)).toBe(true);
    expect(blocks.some((b) => b.type === 'table' && b.headers?.length === 2)).toBe(true);
    // The file is regenerated for every release, so only require that bullet lists parse, not a release-specific count.
    expect(blocks.filter((b) => b.type === 'bullet').length).toBeGreaterThanOrEqual(5);
    expect(blocks.filter((b) => b.type === 'ordered')).toHaveLength(2);
    expect(blocks.filter((b) => b.type === 'divider').length).toBeGreaterThanOrEqual(3);
  });
});

describe('parseInlineTokens', () => {
  it('supports nested bold, italic, bold-italic, strikethrough, code, and links', () => {
    expect(parseInlineTokens('**bold *italic* bold**')).toEqual([
      {
        type: 'bold',
        children: [
          { type: 'text', value: 'bold ' },
          { type: 'italic', children: [{ type: 'text', value: 'italic' }] },
          { type: 'text', value: ' bold' },
        ],
      },
    ]);

    expect(parseInlineTokens('***both*** and ~~gone~~')).toEqual([
      { type: 'bold-italic', children: [{ type: 'text', value: 'both' }] },
      { type: 'text', value: ' and ' },
      { type: 'strike', children: [{ type: 'text', value: 'gone' }] },
    ]);

    expect(parseInlineTokens('**[Docs](https://example.com/docs)** and **`code`**')).toEqual([
      {
        type: 'bold',
        children: [
          {
            type: 'link',
            label: [{ type: 'text', value: 'Docs' }],
            url: 'https://example.com/docs',
          },
        ],
      },
      { type: 'text', value: ' and ' },
      {
        type: 'bold',
        children: [{ type: 'code', value: 'code' }],
      },
    ]);
  });

  it('preserves snake_case, skips emails for mentions, decodes entities outside code, and handles escapes', () => {
    expect(parseInlineTokens('snake_case_name and _em_')).toEqual([
      { type: 'text', value: 'snake_case_name and ' },
      { type: 'italic', children: [{ type: 'text', value: 'em' }] },
    ]);

    expect(parseInlineTokens('user@gmail.com and @alice in #42')).toEqual([
      { type: 'text', value: 'user@gmail.com and ' },
      { type: 'mention', value: '@alice' },
      { type: 'text', value: ' in ' },
      { type: 'pr', value: '#42' },
    ]);

    expect(parseInlineTokens('**\\"Browse Receipt\\"** &amp; `&amp;`')).toEqual([
      { type: 'bold', children: [{ type: 'text', value: '"Browse Receipt"' }] },
      { type: 'text', value: ' & ' },
      { type: 'code', value: '&amp;' },
    ]);
  });

  it('handles autolinks, images, and blocks unsafe URL schemes', () => {
    expect(parseInlineTokens('See https://example.com/path.')).toEqual([
      { type: 'text', value: 'See ' },
      { type: 'autolink', url: 'https://example.com/path' },
      { type: 'text', value: '.' },
    ]);

    expect(parseInlineTokens('![Badge](https://example.com/badge.png)')).toEqual([
      { type: 'image', alt: 'Badge', url: 'https://example.com/badge.png' },
    ]);

    expect(parseInlineTokens('[Click](javascript:alert(1))')).toEqual([
      { type: 'text', value: 'Click' },
    ]);

    expect(isSafeUrl('https://example.com')).toBe(true);
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(plainTextFromMarkdown('**Release** `1.1.1` [notes](https://x.test)')).toBe('Release 1.1.1 notes');
  });
});
