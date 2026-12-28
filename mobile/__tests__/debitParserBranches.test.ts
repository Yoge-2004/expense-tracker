/**
 * @file debitParserBranches.test.ts
 * @description Targeted unit tests for debitParser bare-number extraction, fallback
 * amount regex, direction tie-breaking, and non-financial/OTP exclusions.
 */

import { parseFinancialMessage } from '../services/receipts/debitParser';

describe('debitParser edge branches', () => {
  it('extracts bare numeric amount nearest to debit keyword while skipping account tail and balance', () => {
    const res = parseFinancialMessage('A/c xx1234 debited 450.50 at Metro. Avl bal 12000');
    expect(res.isFinancial).toBe(true);
    expect(res.direction).toBe('DEBIT');
    expect(res.amount).toBe(450.5);
    expect(res.accountTail).toBe('1234');
  });

  it('handles fallback amount phrase when no currency prefix/suffix is present', () => {
    const res = parseFinancialMessage('Card charged for 899 at Bookstore');
    expect(res.isFinancial).toBe(true);
    expect(res.amount).toBe(899);
  });

  it('resolves mixed debit/credit wording, currencies, and exclusions', () => {
    expect(parseFinancialMessage('Payment credited to your account USD 25').direction).toBe('CREDIT');
    expect(parseFinancialMessage('Payment credited to your account USD 25').currency).toBe('USD');
    expect(parseFinancialMessage('EUR 15 spent at Cafe').currency).toBe('EUR');
    expect(parseFinancialMessage('GBP 10 paid at Shop').currency).toBe('GBP');
    expect(parseFinancialMessage('Your OTP is 445566').isFinancial).toBe(false);
    expect(parseFinancialMessage('Transaction declined for Rs 500').isFinancial).toBe(false);
  });
});
