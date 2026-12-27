/**
 * @file smartEntry.ts
 * @description Pure intelligence utilities for smarter auth validation (password strength meter,
 * email/username checks) and smart Activity search parsing (e.g. `>500`, `<=200 food`).
 */

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hint: string;
  toneKey: 'danger' | 'warning' | 'highlight' | 'success';
}

/** Computes or performs `evaluate password strength`. */
export function evaluatePasswordStrength(password: string): PasswordStrength {
  const value = password || '';
  if (!value) {
    return { score: 0, label: '', hint: 'Use 6+ characters (8+ with numbers or symbols is stronger).', toneKey: 'warning' };
  }
  let points = 0;
  if (value.length >= 6) points += 1;
  if (value.length >= 10) points += 1;
  if (/[0-9]/.test(value) && /[a-zA-Z]/.test(value)) points += 1;
  if (/[^a-zA-Z0-9]/.test(value) || (/[A-Z]/.test(value) && /[a-z]/.test(value))) points += 1;

  if (value.length < 6) {
    return { score: 1, label: 'Too short', hint: `Add ${6 - value.length} more character${6 - value.length === 1 ? '' : 's'}.`, toneKey: 'danger' };
  }
  if (points <= 1) {
    return { score: 1, label: 'Weak', hint: 'Try adding a number or uppercase letter.', toneKey: 'danger' };
  }
  if (points === 2) {
    return { score: 2, label: 'Fair', hint: 'Add a symbol or make it 10+ characters.', toneKey: 'warning' };
  }
  if (points === 3) {
    return { score: 3, label: 'Strong', hint: 'Solid password.', toneKey: 'highlight' };
  }
  return { score: 4, label: 'Very strong', hint: 'Great password choice.', toneKey: 'success' };
}

/** Computes or performs `is valid email format`. */
export function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim());
}

/** Computes or performs `is valid username format`. */
export function isValidUsernameFormat(username: string): boolean {
  return /^[a-zA-Z0-9._]{3,30}$/.test(username.trim());
}

export interface SmartSearchQuery {
  text: string;
  minAmount?: number;
  maxAmount?: number;
}

/**
 * Parses quick numeric operators inside Activity search so users can type:
 * - `>500` or `>=500` -> transactions of at least 500
 * - `<200` or `<=200` -> transactions under/up to 200
 * - `food >300` -> "food" entries over 300
 */
export function parseSmartSearch(rawQuery: string): SmartSearchQuery {
  const tokens = (rawQuery || '').trim().split(/\s+/).filter(Boolean);
  const words: string[] = [];
  let minAmount: number | undefined;
  let maxAmount: number | undefined;

  for (const token of tokens) {
    const cleaned = token.replace(/[₹$€£,]/g, '');
    const match = /^(>=|>|<=|<)(\d+(?:\.\d+)?)$/.exec(cleaned);
    if (match) {
      const value = Number.parseFloat(match[2]);
      if (Number.isFinite(value)) {
        if (match[1] === '>' || match[1] === '>=') {
          minAmount = match[1] === '>' ? value + 0.0001 : value;
        } else {
          maxAmount = match[1] === '<' ? value - 0.0001 : value;
        }
        continue;
      }
    }
    words.push(token);
  }

  return {
    text: words.join(' ').toLowerCase(),
    minAmount,
    maxAmount,
  };
}
