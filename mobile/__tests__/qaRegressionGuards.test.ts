/**
 * @file qaRegressionGuards.test.ts
 * @description Locks in the P0/P1 QA audit fixes: stealth accessibility masking,
 * non-overlapping header hitSlop geometry, local-date telemetry keys, and synchronous
 * double-submit mutex guards across all four Add Expense form hooks.
 */
import fs from 'fs';
import path from 'path';
import { toLocalDateString } from '../utils/date';

const readMobile = (relPath: string): string =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('Mobile P0/P1 QA regression guards', () => {
  it('masks TransactionRow accessibilityLabel when stealth mode is active', () => {
    const src = readMobile('components/dashboard/ledger/TransactionRow.tsx');
    expect(src).toMatch(/accessibilityLabel=\{isStealth\s*\?/);
    expect(src).toContain('amount hidden');
  });

  it('keeps DashboardHeader compact hitSlop regions non-overlapping horizontally', () => {
    const src = readMobile('components/dashboard/DashboardHeader.tsx');
    const hitSlopMatch = src.match(/HEADER_HIT_SLOP\s*=\s*\{\s*top:\s*(\d+),\s*right:\s*(\d+),\s*bottom:\s*(\d+),\s*left:\s*(\d+)/);
    expect(hitSlopMatch).not.toBeNull();
    const [, top, right, bottom, left] = hitSlopMatch!.map(Number);

    const actionsBlock = src.match(/actions:\s*\{[^}]*gap:\s*(\d+)/);
    expect(actionsBlock).not.toBeNull();
    const gap = Number(actionsBlock![1]);

    // Adjacent buttons must not have overlapping horizontal hit boxes.
    expect(right + left).toBeLessThanOrEqual(gap);
    // Compact button (36dp) + vertical hitSlop must meet the 48dp Android touch target.
    expect(36 + top + bottom).toBeGreaterThanOrEqual(48);
  });

  it('uses toLocalDateString instead of UTC toISOString in ML telemetry history keys', () => {
    const src = readMobile('components/insights/metrics/useInsightMlTelemetry.ts');
    expect(src).not.toContain('toISOString()');
    expect(src).toContain('toLocalDateString(new Date(ts))');
  });

  it('formats local dates cleanly without UTC backward shift around midnight', () => {
    const localJustAfterMidnight = new Date(2026, 11, 27, 0, 15, 0);
    expect(toLocalDateString(localJustAfterMidnight)).toBe('2026-12-27');
  });

  it.each([
    'hooks/forms/useExpenseForm.ts',
    'hooks/forms/useIncomeForm.ts',
    'hooks/forms/useBudgetForm.ts',
    'hooks/forms/useSavingsGoalForm.ts',
  ])('enforces a synchronous submittingRef double-submit guard in %s', (hookPath) => {
    const src = readMobile(hookPath);
    expect(src).toContain('const submittingRef = useRef(false);');
    expect(src).toContain('if (submittingRef.current) return;');
    expect(src).toContain('submittingRef.current = true;');
    expect(src).toContain('submittingRef.current = false;');
  });
});
