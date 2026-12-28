/**
 * @file debitMerchantExtractor.test.ts
 * @description Unit tests for `normalizeMerchantCandidate` and `extractMerchant` covering
 * VPA normalization, processor suffixes, junk/account filtering, and standalone VPA extraction.
 */
import {
  extractMerchant,
  normalizeMerchantCandidate,
} from '../services/receipts/debitMerchantExtractor';

describe('normalizeMerchantCandidate', () => {
  it('returns null for blank, single-char, numeric, junk, and account/amount strings', () => {
    expect(normalizeMerchantCandidate('   ')).toBeNull();
    expect(normalizeMerchantCandidate('A')).toBeNull();
    expect(normalizeMerchantCandidate('12345')).toBeNull();
    expect(normalizeMerchantCandidate('account')).toBeNull();
    expect(normalizeMerchantCandidate('Rs 500 bal')).toBeNull();
    expect(normalizeMerchantCandidate('9876543210@ybl')).toBeNull();
    expect(normalizeMerchantCandidate('paytmqr123@paytm')).toBeNull();
  });

  it('normalizes VPA handles, processor suffixes, articles, and trailing punctuation', () => {
    expect(normalizeMerchantCandidate('blue.tokai@okicici')).toBe('Blue Tokai');
    expect(normalizeMerchantCandidate('SWIGGY*ORDER99')).toBe('SWIGGY');
    expect(normalizeMerchantCandidate('  the Blinkit successfully.,  ')).toBe('Blinkit');
  });
});

describe('extractMerchant', () => {
  it('extracts standalone VPA handles and explicit merchant/payee labels', () => {
    expect(extractMerchant('Debited 320 via zomato.pay@okaxis ref 12345')).toBe('Zomato Pay');
    expect(extractMerchant('Txn complete. Merchant: Blue Tokai; ref 999')).toBe('Blue Tokai');
    expect(extractMerchant('No merchant clues here at all')).toBeNull();
  });
});
