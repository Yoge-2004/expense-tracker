/**
 * @file inlineParser.test.ts
 * @description Unit tests for GFM inline tokenization covering escapes, code spans,
 * images, links, autolinks, emphasis, strikethrough, PR refs, and mentions.
 */

import { parseInlineTokens, plainTextFromMarkdown } from '../utils/markdown/inlineParser';

describe('parseInlineTokens', () => {
  it('handles empty text and enforces recursion depth guard', () => {
    expect(parseInlineTokens('')).toEqual([]);
    expect(parseInlineTokens('a &amp; b', 10)).toEqual([{ type: 'text', value: 'a & b' }]);
  });

  it('parses backslash escapes and single/multi-backtick inline code spans', () => {
    expect(parseInlineTokens('\\*literal\\* and `` `x` `` and `unclosed')).toEqual([
      { type: 'text', value: '*literal* and ' },
      { type: 'code', value: '`x`' },
      { type: 'text', value: ' and `unclosed' },
    ]);
  });

  it('parses images and links while sanitizing unsafe URLs', () => {
    expect(parseInlineTokens('![Logo](https://a.b/l.png) ![Bad](javascript:x)')).toEqual([
      { type: 'image', alt: 'Logo', url: 'https://a.b/l.png' },
      { type: 'text', value: ' ' },
      { type: 'text', value: 'Bad' },
    ]);
    expect(parseInlineTokens('[**Docs**](https://a.b) [Unsafe](javascript:alert(1))')).toEqual([
      { type: 'link', label: [{ type: 'bold', children: [{ type: 'text', value: 'Docs' }] }], url: 'https://a.b' },
      { type: 'text', value: ' ' },
      { type: 'text', value: 'Unsafe' },
    ]);
  });

  it('parses angle-bracket and bare URL autolinks', () => {
    expect(parseInlineTokens('<https://a.b> and https://example.com/path.')).toEqual([
      { type: 'autolink', url: 'https://a.b' },
      { type: 'text', value: ' and ' },
      { type: 'autolink', url: 'https://example.com/path' },
      { type: 'text', value: '.' },
    ]);
  });

  it('parses bold-italic, bold, strike, italic, PR refs, and mentions while keeping emails/snake_case plain', () => {
    const tokens = parseInlineTokens(
      '***bi*** **b** ~~s~~ *i* _u_ #42 @yoge user@gmail.com foo_bar'
    );
    expect(tokens.map((t) => t.type)).toEqual([
      'bold-italic',
      'text',
      'bold',
      'text',
      'strike',
      'text',
      'italic',
      'text',
      'italic',
      'text',
      'pr',
      'text',
      'mention',
      'text',
    ]);
    expect(plainTextFromMarkdown('**Release** #42 by @dev')).toBe('Release #42 by @dev');
  });
});
