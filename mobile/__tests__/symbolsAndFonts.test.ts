/**
 * @file symbolsAndFonts.test.ts
 * @description Tests Unicode symbol detection & fallback run splitting, HTML entity decoding
 * for currency/math/arrow symbols, custom `.ttf`/`.otf` font resolution, and TypographyTab.
 */

import React from 'react';
import { hasSpecialSymbol, splitSymbolRuns } from '../utils/textSymbols';
import { decodeHtmlEntities } from '../utils/markdownParser';
import { resolveActiveFonts } from '../context/theme/PreferencesContext';
import { ThemedText, fontForWeight } from '../components/primitives/ThemedText';
import { TypographyTab } from '../components/theme-studio/TypographyTab';
import { Colors, FontPresets } from '../constants/theme';

describe('Unicode symbol detection & fallback run splitting', () => {
  it('returns false and single normal run for plain ASCII text', () => {
    expect(hasSpecialSymbol('Total balance 84,053.00')).toBe(false);
    expect(splitSymbolRuns('Total balance 84,053.00')).toEqual([
      { text: 'Total balance 84,053.00', isSymbol: false },
    ]);
  });

  it('detects global currency symbols cleanly', () => {
    for (const sym of ['₹', '€', '£', '¥', '₩', '₺', '₽', '₦', '₱', '₫', '฿', '₴', '₿']) {
      expect(hasSpecialSymbol(`Price ${sym}100`)).toBe(true);
    }
  });

  it('detects arrows, math operators, checks, and stars', () => {
    for (const sym of ['→', '←', '↑', '↓', '↔', '×', '÷', '±', '≈', '≤', '≥', '≠', '∑', '∞', '✓', '✔', '✗', '★']) {
      expect(hasSpecialSymbol(sym)).toBe(true);
    }
  });

  it('splits mixed text into alternating normal and symbol runs preserving original string', () => {
    const input = 'Budget: ₹1,000 → ₹1,250 (±25%) ✓';
    const runs = splitSymbolRuns(input);
    expect(runs.map((r) => r.text).join('')).toBe(input);
    expect(runs.some((r) => r.isSymbol && r.text === '₹')).toBe(true);
    expect(runs.some((r) => r.isSymbol && r.text === '→')).toBe(true);
    expect(runs.some((r) => r.isSymbol && r.text === '±')).toBe(true);
    expect(runs.some((r) => r.isSymbol && r.text === '✓')).toBe(true);
    expect(runs.some((r) => !r.isSymbol && r.text.includes('Budget:'))).toBe(true);
  });

  it('handles empty strings, symbol-only strings, and leading symbols with trailing text', () => {
    expect(splitSymbolRuns('')).toEqual([{ text: '', isSymbol: false }]);
    expect(splitSymbolRuns('₹→')).toEqual([{ text: '₹→', isSymbol: true }]);
    expect(splitSymbolRuns('₹500 saved')).toEqual([
      { text: '₹', isSymbol: true },
      { text: '500 saved', isSymbol: false },
    ]);
  });
});

describe('Markdown HTML entity decoding for symbols', () => {
  it('decodes currency, arrow, math, check, and punctuation entities', () => {
    expect(decodeHtmlEntities('&#8377;500 &rarr; &#x20B9;750')).toBe('₹500 → ₹750');
    expect(decodeHtmlEntities('&euro;10 &middot; &pound;20 &middot; &yen;300')).toBe('€10 · £20 · ¥300');
    expect(decodeHtmlEntities('2 &times; 3 &divide; 1 &plusmn; 0 &asymp; 6 &le; 10 &ge; 5 &ne; 0')).toBe(
      '2 × 3 ÷ 1 ± 0 ≈ 6 ≤ 10 ≥ 5 ≠ 0'
    );
    expect(decodeHtmlEntities('&check; Verified &cross; Rejected &starf; Featured &infin;')).toBe(
      '✓ Verified ✗ Rejected ★ Featured ∞'
    );
    expect(decodeHtmlEntities('&ldquo;Hello&rdquo; &lsquo;world&rsquo; &deg; &uarr;&darr;&harr;')).toBe(
      '“Hello” ‘world’ ° ↑↓↔'
    );
  });
});

describe('Custom font application and TypographyTab symbol stress preview', () => {
  it('routes every weight tier to UserCustom_* while preserving monospace tokens', () => {
    const custom = resolveActiveFonts('custom', 'UserCustom_PlayfairDisplay');
    expect(custom.display).toBe('UserCustom_PlayfairDisplay');
    expect(custom.displaySemiBold).toBe('UserCustom_PlayfairDisplay');
    expect(custom.body).toBe('UserCustom_PlayfairDisplay');
    expect(custom.bodyMedium).toBe('UserCustom_PlayfairDisplay');
    expect(custom.bodySemiBold).toBe('UserCustom_PlayfairDisplay');
    expect(custom.bodyBold).toBe('UserCustom_PlayfairDisplay');
    expect(custom.mono).toBe('IBMPlexMono_400Regular');
    expect(fontForWeight(custom, { fontSize: 28, fontWeight: '800' })).toBe('UserCustom_PlayfairDisplay');
    expect(fontForWeight(custom, { fontSize: 14, fontWeight: '500' })).toBe('UserCustom_PlayfairDisplay');
  });

  it('recovers gracefully when custom font family is missing or blank', () => {
    expect(resolveActiveFonts('custom', '')).toEqual(FontPresets.grotesk);
    expect(resolveActiveFonts('custom', '   ')).toEqual(FontPresets.grotesk);
    expect(resolveActiveFonts('custom', null)).toEqual(FontPresets.grotesk);
  });

  it('instantiates ThemedText with symbol-rich content and custom font styles', () => {
    const el = React.createElement(ThemedText, {
      display: true,
      style: { fontFamily: 'UserCustom_TestFont', fontSize: 24 },
      children: 'Net ₹84,053 → +12% ✓',
    });
    expect(el.props.children).toBe('Net ₹84,053 → +12% ✓');
  });

  it('instantiates TypographyTab with custom imported font and currency symbol', () => {
    const el = React.createElement(TypographyTab, {
      colors: Colors.dark,
      currencySymbol: '₹',
      fontChoice: 'custom',
      customFontFamily: 'UserCustom_Inter',
      isFontLoading: false,
      fontStatusMsg: 'Loaded custom font',
      onSelectFont: jest.fn(),
      onImportCustomFont: jest.fn(),
    });
    expect(el).toBeDefined();
    expect(el.props.customFontFamily).toBe('UserCustom_Inter');
    expect(el.props.currencySymbol).toBe('₹');
  });
});
