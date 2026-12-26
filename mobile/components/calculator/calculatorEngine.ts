/**
 * @file calculatorEngine.ts
 * @description Pure arithmetic and display formatting utilities for FloatingCalculator.
 */

export const MAJOR_CURRENCIES = [
  'USD', 'INR', 'EUR', 'GBP', 'AED', 'CAD', 'AUD', 'JPY', 'SGD', 'SAR', 'CHF', 'CNY',
] as const;

/** Evaluates a binary arithmetic operation with floating-point drift rounding. */
export function safeMath(a: string, b: string, op: string): string {
  const numA = Number.parseFloat(a);
  const numB = Number.parseFloat(b);
  if (Number.isNaN(numA) || Number.isNaN(numB)) return String(numA || 0);

  let result = 0;
  switch (op) {
    case '+':
      result = numA + numB;
      break;
    case '−':
    case '-':
      result = numA - numB;
      break;
    case '×':
    case '*':
      result = numA * numB;
      break;
    case '÷':
    case '/':
      if (numB === 0) return 'Error';
      result = numA / numB;
      break;
    default:
      return String(numB);
  }

  // Prevent IEEE-754 precision artifacts (e.g. 0.1 + 0.2 = 0.3)
  return String(Math.round((result + Number.EPSILON) * 100000000) / 100000000);
}

/** Formats a raw calculator string with locale grouping while preserving trailing decimals. */
export function formatReadout(raw: string): string {
  if (raw === 'Error' || raw === '' || raw.endsWith('.')) return raw;
  const num = Number.parseFloat(raw);
  if (Number.isNaN(num)) return raw;
  if (raw.includes('.')) {
    const [intPart, decPart] = raw.split('.');
    const intFormatted = Number.parseInt(intPart, 10).toLocaleString('en-IN');
    return `${raw.startsWith('-') && !intFormatted.startsWith('-') ? '-' : ''}${intFormatted}.${decPart}`;
  }
  return num.toLocaleString('en-IN');
}
