/**
 * @file inlineDelimiters.test.ts
 * @description Unit tests for markdown inline delimiter scanning, bracket matching,
 * link destination parsing, autolink punctuation trimming, and token flattening.
 */

import {
  findClosingDelimiter,
  findMatchingBracket,
  flattenTokensToText,
  parseLinkDestination,
  trimAutolinkTrailingPunctuation,
} from '../utils/markdown/inlineDelimiters';
import { InlineToken } from '../utils/markdown/types';

describe('findClosingDelimiter', () => {
  it('finds simple and nested closing delimiters while skipping escapes and inline code', () => {
    expect(findClosingDelimiter('hello *world*', 7, '*')).toBe(12);
    expect(findClosingDelimiter('**a \\** `**` b**', 2, '**')).toBe(14);
    expect(findClosingDelimiter('_a _b_ c_', 1, '_')).toBe(8);
    expect(findClosingDelimiter('**a***', 2, '**')).toBe(4);
    expect(findClosingDelimiter('a **b** c', 2, '*')).toBe(-1);
    expect(findClosingDelimiter('no closing here', 0, '**')).toBe(-1);
  });

  it('skips unclosed backticks and handles underscore word boundaries', () => {
    expect(findClosingDelimiter('`unclosed *ok*', 0, '*')).toBe(-1);
    expect(findClosingDelimiter('_foo_bar_', 1, '_')).toBe(8);
  });
});

describe('findMatchingBracket', () => {
  it('matches nested brackets and ignores escaped or code-wrapped brackets', () => {
    expect(findMatchingBracket('[a [b] \\] `]` c]', 0)).toBe(15);
    expect(findMatchingBracket('[unclosed', 0)).toBe(-1);
  });
});

describe('parseLinkDestination', () => {
  it('parses angle-bracket, balanced-paren, escaped, and titled destinations', () => {
    expect(parseLinkDestination('(<https://a.b/c>)', 0)).toEqual({
      url: 'https://a.b/c',
      endIdx: 16,
    });
    expect(parseLinkDestination('(https://en.wikipedia.org/wiki/Foo_(bar) "Title")', 0)).toEqual({
      url: 'https://en.wikipedia.org/wiki/Foo_(bar)',
      endIdx: 48,
    });
    expect(parseLinkDestination('(https://a.b/x\\)y)', 0)).toEqual({
      url: 'https://a.b/x)y',
      endIdx: 17,
    });
  });

  it('returns null for malformed destinations or unclosed quotes', () => {
    expect(parseLinkDestination('(', 0)).toBeNull();
    expect(parseLinkDestination('(<unclosed)', 0)).toBeNull();
    expect(parseLinkDestination('(https://a.b "unclosed)', 0)).toBeNull();
    expect(parseLinkDestination('(https://a.b extra)', 0)).toBeNull();
  });
});

describe('trimAutolinkTrailingPunctuation', () => {
  it('trims trailing punctuation and unmatched closing parens while keeping balanced ones', () => {
    expect(trimAutolinkTrailingPunctuation('https://example.com.,;!?')).toBe(
      'https://example.com'
    );
    expect(trimAutolinkTrailingPunctuation('https://example.com/a_(b))')).toBe(
      'https://example.com/a_(b)'
    );
    expect(trimAutolinkTrailingPunctuation('https://example.com/a_(b)')).toBe(
      'https://example.com/a_(b)'
    );
  });
});

describe('flattenTokensToText', () => {
  it('flattens all inline token variants into plain text', () => {
    const tokens: InlineToken[] = [
      { type: 'text', value: 'Hi ' },
      { type: 'bold', children: [{ type: 'text', value: 'Sam' }] },
      { type: 'italic', children: [{ type: 'code', value: 'code' }] },
      { type: 'bold-italic', children: [{ type: 'pr', value: '#42' }] },
      { type: 'strike', children: [{ type: 'mention', value: '@dev' }] },
      { type: 'link', url: 'https://a.b', label: [{ type: 'text', value: ' docs' }] },
      { type: 'image', url: 'https://a.b/i.png', alt: ' pic' },
      { type: 'autolink', url: ' https://c.d' },
    ];
    expect(flattenTokensToText(tokens)).toBe('Hi Samcode#42@dev docs pic https://c.d');
  });
});
