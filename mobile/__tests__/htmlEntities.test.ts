/**
 * @file htmlEntities.test.ts
 * @description Unit tests for markdown HTML entity decoding, safe URL scheme checks,
 * indentation depth calculation, and word-boundary detection helpers.
 */

import {
  decodeHtmlEntities,
  indentDepth,
  isBoundaryWordChar,
  isSafeUrl,
} from '../utils/markdown/htmlEntities';

describe('htmlEntities', () => {
  it('validates safe URLs with and without mailto allowed', () => {
    expect(isSafeUrl('  https://example.com/path  ')).toBe(true);
    expect(isSafeUrl('mailto:user@example.com', true)).toBe(true);
    expect(isSafeUrl('mailto:user@example.com', false)).toBe(false);
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,<script>')).toBe(false);
  });

  it('decodes named, decimal, and lowercase hex HTML entities and preserves invalid/unknown ones', () => {
    expect(decodeHtmlEntities('A &amp; B &lt; C &gt; D &quot;E&quot; &apos;F&apos;')).toBe(
      'A & B < C > D "E" \'F\''
    );
    expect(decodeHtmlEntities('&mdash;&ndash;&euro;&copy;&trade;&UNKNOWN;')).toBe(
      '\u2014\u2013\u20AC\u00A9\u2122&UNKNOWN;'
    );
    expect(decodeHtmlEntities('&#65; &#x42;')).toBe('A B');
    expect(decodeHtmlEntities('&#10; &#x1f; &#x110000; &#X43;')).toBe('&#10; &#x1f; &#x110000; &#X43;');
  });

  it('normalizes tabs to two spaces and caps indentation depth at 4', () => {
    expect(indentDepth('')).toBe(0);
    expect(indentDepth('  ')).toBe(1);
    expect(indentDepth('\t\t')).toBe(2);
    expect(indentDepth('            ')).toBe(4);
  });

  it('detects ASCII word boundary characters', () => {
    expect(isBoundaryWordChar('a')).toBe(true);
    expect(isBoundaryWordChar('9')).toBe(true);
    expect(isBoundaryWordChar('-')).toBe(false);
    expect(isBoundaryWordChar(undefined)).toBe(false);
  });
});
