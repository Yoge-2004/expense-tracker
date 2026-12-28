/**
 * @file inlineParser.test.ts
 * @description Unit tests for GFM inline tokenization covering escapes, code spans,
 * images, links, autolinks, emphasis, strikethrough, PR refs, mentions, and boundary guards.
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

  it('parses images and links while sanitizing unsafe URLs and empty alt text', () => {
    expect(parseInlineTokens('![Logo](https://a.b/l.png) ![Bad](javascript:x) ![](https://a.b/i.png) ![](javascript:y)')).toEqual([
      { type: 'image', alt: 'Logo', url: 'https://a.b/l.png' },
      { type: 'text', value: ' ' },
      { type: 'text', value: 'Bad' },
      { type: 'text', value: ' ' },
      { type: 'image', alt: 'Image', url: 'https://a.b/i.png' },
      { type: 'text', value: ' ' },
    ]);
    expect(parseInlineTokens('[**Docs**](https://a.b) [Unsafe](javascript:alert(1))')).toEqual([
      { type: 'link', label: [{ type: 'bold', children: [{ type: 'text', value: 'Docs' }] }], url: 'https://a.b' },
      { type: 'text', value: ' ' },
      { type: 'text', value: 'Unsafe' },
    ]);
  });

  it('parses angle-bracket https/mailto and bare URL autolinks', () => {
    expect(parseInlineTokens('<https://a.b> <mailto:a@b.com> and https://example.com/path. xhttps://skip')).toEqual([
      { type: 'autolink', url: 'https://a.b' },
      { type: 'text', value: ' ' },
      { type: 'autolink', url: 'mailto:a@b.com' },
      { type: 'text', value: ' and ' },
      { type: 'autolink', url: 'https://example.com/path' },
      { type: 'text', value: '. xhttps://skip' },
    ]);
  });

  it('parses asterisk/underscore emphasis, strike, PR refs, and mentions with boundary guards', () => {
    const tokens = parseInlineTokens(
      '***bi*** ___ubi___ **b** __ub__ ~~s~~ *i* _u_ #42 foo#9 @yoge user@gmail.com foo_bar @'
    );
    expect(tokens.map((t) => t.type)).toEqual([
      'bold-italic',
      'text',
      'bold-italic',
      'text',
      'bold',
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

  it('treats unmatched emphasis delimiters, malformed images/links, and bare # as literal text', () => {
    expect(parseInlineTokens('***open **open ~~open *open ![alt] [lbl] #word')).toEqual([
      { type: 'text', value: '***open **open ~~open *open ![alt] [lbl] #word' },
    ]);
  });
});
