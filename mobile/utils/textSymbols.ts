/**
 * @file textSymbols.ts
 * @description Pure Unicode symbol detection and run-splitting utilities so custom `.ttf`/`.otf`
 * and display fonts (Fraunces, IBM Plex Mono) never render tofu boxes (`□`) for currency glyphs,
 * arrows, mathematical operators, checkmarks, or stars.
 */

export interface TextRun {
  text: string;
  isSymbol: boolean;
}

/**
 * Matches symbols commonly missing from display or user-uploaded fonts:
 * - Currency symbols (₹, €, £, ¥, ₩, ₺, ₽, ₦, ₱, ₫, ฿, ₴, ₵, ₸, ₪, ₿, etc.)
 * - Arrows (→, ←, ↑, ↓, ↔, ↗, ↘)
 * - Math & comparison operators (×, ÷, ±, ≈, ≤, ≥, ≠, ∑, ∞, √)
 * - Checkmarks, crosses, stars & geometric symbols (✓, ✔, ✗, ✕, ★, ☆, ◆, ●, ○)
 */
const SPECIAL_SYMBOL_RE = /[\u00A3\u00A5\u00B1\u00D7\u00F7\u0E3F\u20A0-\u20CF\u2190-\u21FF\u2200-\u22FF\u25A0-\u25FF\u2600-\u27BF]+/g;
const HAS_SPECIAL_SYMBOL_RE = /[\u00A3\u00A5\u00B1\u00D7\u00F7\u0E3F\u20A0-\u20CF\u2190-\u21FF\u2200-\u22FF\u25A0-\u25FF\u2600-\u27BF]/;

export function hasSpecialSymbol(text: string): boolean {
  return HAS_SPECIAL_SYMBOL_RE.test(text);
}

/**
 * Splits a string into alternating normal-font and system-fallback symbol runs.
 * Fast-paths strings with no special symbols by returning a single normal run.
 */
export function splitSymbolRuns(text: string): TextRun[] {
  if (!text || !HAS_SPECIAL_SYMBOL_RE.test(text)) {
    return [{ text, isSymbol: false }];
  }

  const runs: TextRun[] = [];
  let lastIndex = 0;
  SPECIAL_SYMBOL_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = SPECIAL_SYMBOL_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ text: text.slice(lastIndex, match.index), isSymbol: false });
    }
    runs.push({ text: match[0], isSymbol: true });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    runs.push({ text: text.slice(lastIndex), isSymbol: false });
  }

  return runs;
}
