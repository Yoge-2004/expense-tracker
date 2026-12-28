/**
 * @file debitParserFallbacks.test.ts
 * @description Companion unit tests covering bare-number distance sorting and
 * `FALLBACK_AMOUNT_REGEX` extraction in `debitParser.ts`.
 */

import { parseFinancialMessage } from '../services/receipts/debitParser';

describe('debitParser fallback extraction', () => {
  it('picks the bare-number candidate closest to the debit keyword when multiple appear', () => {
    const parsed = parseFinancialMessage('Order 991234 confirmed, paid 250.50 for lunch');
    expect(parsed.isFinancial).toBe(true);
    expect(parsed.direction).toBe('DEBIT');
    expect(parsed.amount).toBe(250.5);
  });

  it('uses FALLBACK_AMOUNT_REGEX when direction is unknown and no currency tag is present', () => {
    const parsed = parseFinancialMessage('Invoice amount: 1,250.75 pending review');
    expect(parsed.isFinancial).toBe(false);
    expect(parsed.direction).toBe('UNKNOWN');
    expect(parsed.amount).toBe(1250.75);
  });
});
