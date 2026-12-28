/**
 * @file markdownMatchers.test.ts
 * @description Unit tests for `markdownConstants` fence/tick scanners and `blockMatchers`
 * line-level GFM matchers, table splitters, changelog links, and line joiners.
 */
import { findClosingTicks, matchFenceOpen } from '../utils/markdown/markdownConstants';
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
} from '../utils/markdown/blockMatchers';

describe('markdownConstants', () => {
  it('parses backtick and tilde fences and rejects invalid openings', () => {
    expect(matchFenceOpen('   ```ts  ')).toEqual({ char: '`', len: 3, language: 'ts' });
    expect(matchFenceOpen('~~~~python')).toEqual({ char: '~', len: 4, language: 'python' });
    expect(matchFenceOpen('   ')).toBeNull();
    expect(matchFenceOpen('``short')).toBeNull();
    expect(matchFenceOpen('abc')).toBeNull();
    expect(matchFenceOpen('```js`extra')).toBeNull();
    expect(matchFenceOpen('```js extra')).toBeNull();
  });

  it('finds exact-length closing backtick runs', () => {
    expect(findClosingTicks('a `` b ``` c ` d', 0, 1)).toBe(13);
    expect(findClosingTicks('no closing run', 0, 2)).toBe(-1);
  });
});

describe('blockMatchers', () => {
  it('matches ATX headings with optional closing hashes and rejects invalid ones', () => {
    expect(matchHeading('## Title ##')).toEqual({ level: 2, text: 'Title' });
    expect(matchHeading('# Single')).toEqual({ level: 1, text: 'Single' });
    expect(matchHeading('####### too deep')).toBeNull();
    expect(matchHeading('#nospace')).toBeNull();
    expect(matchHeading('##   ')).toBeNull();
  });

  it('matches GFM alert markers and rejects unknown or malformed ones', () => {
    expect(matchAlertMarker('[!NOTE] hello')).toEqual({ type: 'note', rest: 'hello' });
    expect(matchAlertMarker('[!warning]')).toEqual({ type: 'warning', rest: '' });
    expect(matchAlertMarker('nope')).toBeNull();
    expect(matchAlertMarker('[!NOTE')).toBeNull();
    expect(matchAlertMarker('[!UNKNOWN] hi')).toBeNull();
  });

  it('matches bullet, task, and ordered list prefixes', () => {
    expect(matchBullet('  - item')).toEqual({ indent: '  ', rest: 'item' });
    expect(matchBullet('* item')).toEqual({ indent: '', rest: 'item' });
    expect(matchBullet('-nospace')).toBeNull();
    expect(matchBullet('text')).toBeNull();

    expect(matchTaskPrefix('[x] done')).toEqual({ checked: true, rest: 'done' });
    expect(matchTaskPrefix('[ ] todo')).toEqual({ checked: false, rest: 'todo' });
    expect(matchTaskPrefix('[?] bad')).toBeNull();
    expect(matchTaskPrefix('[x]bad')).toBeNull();

    expect(matchOrdered('12. step')).toEqual({ indent: '', index: '12', rest: 'step' });
    expect(matchOrdered('  1) first')).toEqual({ indent: '  ', index: '1', rest: 'first' });
    expect(matchOrdered('1.bad')).toBeNull();
    expect(matchOrdered('abc')).toBeNull();
  });

  it('splits table cells respecting escaped pipes and inline code spans', () => {
    expect(splitTableCells('| a \\| b | `c|d` | e |')).toEqual(['a | b', '`c|d`', 'e']);
    expect(hasUnescapedPipe('`a|b` \\| plain')).toBe(false);
    expect(hasUnescapedPipe('a | b')).toBe(true);
    expect(isTableSeparator('| :--- | :---: | ---: |')).toBe(true);
    expect(isTableSeparator('no pipes here')).toBe(false);
    expect(parseTableAlignments('| :--- | :---: | ---: |')).toEqual(['left', 'center', 'right']);
  });

  it('matches plain, markdown, and labelled changelog links while rejecting unsafe URLs', () => {
    expect(matchChangelogLink('**Full Changelog**: https://github.com/a/b/compare/1...2'))
      .toEqual({ text: 'View Full Commit Changelog', url: 'https://github.com/a/b/compare/1...2' });
    expect(matchChangelogLink('[Compare changes](https://github.com/a/b/compare/1...2)'))
      .toEqual({ text: 'Compare changes', url: 'https://github.com/a/b/compare/1...2' });
    expect(matchChangelogLink('**Full Changelog**: [v1...v2](https://github.com/a/b/compare/1...2)'))
      .toEqual({ text: 'Full Changelog (v1...v2)', url: 'https://github.com/a/b/compare/1...2' });
    expect(matchChangelogLink('Full Changelog: javascript:alert(1)')).toBeNull();
  });

  it('detects special blocks and joins wrapped lines with hard breaks', () => {
    expect(startsSpecialBlock([''], 0)).toBe(true);
    expect(startsSpecialBlock(['<details>'], 0)).toBe(true);
    expect(startsSpecialBlock(['<summary>Hi</summary>'], 0)).toBe(true);
    expect(startsSpecialBlock(['```js'], 0)).toBe(true);
    expect(startsSpecialBlock(['> quote'], 0)).toBe(true);
    expect(startsSpecialBlock(['| a | b |', '| - | - |'], 0)).toBe(true);
    expect(startsSpecialBlock(['plain paragraph'], 0)).toBe(false);

    expect(joinWrappedLines(['line one  ', 'line two\\', 'line three', 'line four'])).toBe(
      'line one\nline two\nline three line four'
    );
  });
});
