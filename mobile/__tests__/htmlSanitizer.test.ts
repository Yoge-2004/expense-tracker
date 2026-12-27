/**
 * @file htmlSanitizer.test.ts
 * @description Unit tests for fence-aware inline HTML stripping, anchor matching,
 * wrapper tag matching, and HTML comment removal.
 */

import {
  matchInlineAnchor,
  matchInlineWrapperTag,
  stripHtmlCommentsRespectingFences,
  stripInlineHtmlOutsideCode,
} from '../utils/markdown/htmlSanitizer';

describe('matchInlineAnchor', () => {
  it('parses valid double- and single-quoted anchor tags', () => {
    expect(matchInlineAnchor('<a href="https://example.com">Docs</a> tail')).toEqual({
      length: 38,
      href: 'https://example.com',
      body: 'Docs',
    });
    expect(matchInlineAnchor("<A class='x' href='https://a.b'>Go</a>")).toEqual({
      length: 38,
      href: 'https://a.b',
      body: 'Go',
    });
  });

  it('returns null for malformed or incomplete anchors', () => {
    expect(matchInlineAnchor('plain')).toBeNull();
    expect(matchInlineAnchor('<a href="https://example.com">unclosed')).toBeNull();
    expect(matchInlineAnchor('<a title="x">no href</a>')).toBeNull();
    expect(matchInlineAnchor('<a href=noquote>text</a>')).toBeNull();
    expect(matchInlineAnchor('<a href="">empty</a>')).toBeNull();
    expect(matchInlineAnchor('<a href="https://a.b"')).toBeNull();
  });
});

describe('matchInlineWrapperTag', () => {
  it('matches known opening and closing wrapper tags', () => {
    expect(matchInlineWrapperTag('<span>text')).toBe(6);
    expect(matchInlineWrapperTag('</span>')).toBe(7);
    expect(matchInlineWrapperTag('<div class="card">')).toBe(18);
  });

  it('returns 0 for unknown or malformed tags', () => {
    expect(matchInlineWrapperTag('<>')).toBe(0);
    expect(matchInlineWrapperTag('<script>')).toBe(0);
    expect(matchInlineWrapperTag('<span')).toBe(0);
    expect(matchInlineWrapperTag('<123>')).toBe(0);
    expect(matchInlineWrapperTag('<spanx>')).toBe(0);
  });
});

describe('stripInlineHtmlOutsideCode', () => {
  it('converts common inline HTML elements to markdown', () => {
    expect(stripInlineHtmlOutsideCode('a<br>b<br/>c')).toBe('a\nb\nc');
    expect(stripInlineHtmlOutsideCode('<a href="https://example.com">Site</a>')).toBe(
      '[Site](https://example.com)'
    );
    expect(stripInlineHtmlOutsideCode('<a href="javascript:alert(1)">Bad</a>')).toBe(
      '<a href="javascript:alert(1)">Bad</a>'
    );
    expect(stripInlineHtmlOutsideCode('<b>bold</b> and <strong>hi</strong>')).toBe(
      '**bold** and **hi**'
    );
    expect(stripInlineHtmlOutsideCode('<em>em</em> and <i>i</i>')).toBe('*em* and *i*');
    expect(stripInlineHtmlOutsideCode('<del>old</del> <s>mid</s> <strike>end</strike>')).toBe(
      '~~old~~ ~~mid~~ ~~end~~'
    );
  });

  it('converts code/kbd tags with HTML entities and backtick padding', () => {
    expect(stripInlineHtmlOutsideCode('<code>&lt;div&gt;</code>')).toBe('`<div>`');
    expect(stripInlineHtmlOutsideCode('<kbd>`x`</kbd>')).toBe('`` `x` ``');
  });

  it('strips wrapper tags while preserving inline code spans verbatim', () => {
    expect(stripInlineHtmlOutsideCode('<span>hi</span> `<b>keep</b>`')).toBe('hi `<b>keep</b>`');
    expect(stripInlineHtmlOutsideCode('unclosed `tick <b>bold</b>')).toBe(
      'unclosed `tick **bold**'
    );
  });
});

describe('stripHtmlCommentsRespectingFences', () => {
  it('removes single-line and multi-line comments and drops comment-only lines', () => {
    const out = stripHtmlCommentsRespectingFences([
      'before <!-- inline --> after',
      '<!-- only comment -->',
      '',
      'start <!-- multi',
      'middle',
      'end --> tail',
    ]);
    expect(out).toEqual(['before  after', '', 'start ', ' tail']);
  });

  it('preserves comments inside fenced code blocks and inline code spans', () => {
    const out = stripHtmlCommentsRespectingFences([
      '```html',
      '<!-- keep inside fence -->',
      '```',
      'Use `<!-- inline code -->` and unclosed `tick <!-- gone -->',
    ]);
    expect(out).toEqual([
      '```html',
      '<!-- keep inside fence -->',
      '```',
      'Use `<!-- inline code -->` and unclosed `tick ',
    ]);
  });
});
