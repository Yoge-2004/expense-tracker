/**
 * @file chartFormatters.ts
 * @description Shared numeric/label formatters for SVG analytics charts (SRP).
 */

export const EMPTY_EXPENSES: readonly never[] = [];
export const EMPTY_BUDGETS: readonly never[] = [];

export function stripTrailingCount(label: string): string {
  if (!label.endsWith(')')) return label;
  const openIdx = label.lastIndexOf('(');
  if (openIdx < 0) return label;
  const digits = label.slice(openIdx + 1, -1);
  if (!digits || !/^\d+$/.test(digits)) return label;
  let cut = openIdx;
  while (cut > 0 && /\s/.test(label[cut - 1])) cut--;
  return label.slice(0, cut);
}

export function formatCompact(num: number, symbol: string, stealth = false): string {
  if (stealth) return `${symbol}••••`;
  try {
    if (Number.isNaN(num)) return `${symbol}0`;
    if (num >= 1000000) return `${symbol}${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${symbol}${(num / 1000).toFixed(1)}k`;
    return `${symbol}${Math.round(num)}`;
  } catch {
    return `${symbol}0`;
  }
}

export function formatWhole(num: number, symbol: string, stealth = false): string {
  if (stealth) return `${symbol}•••••`;
  return `${symbol}${Math.round(num || 0).toLocaleString('en-IN')}`;
}
