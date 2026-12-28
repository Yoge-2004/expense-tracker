/**
 * @file debitMerchantExtractor.test.ts
 * @description Direct unit tests for merchant/payee pattern matching, VPA normalization,
 * processor-suffix stripping, leading/trailing noise trimming, and junk/account rejection.
 */

import { extractMerchant, normalizeMerchantCandidate } from '../services/receipts/debitMerchantExtractor';

describe('normalizeMerchantCandidate', () => {
  it('normalizes readable VPAs and rejects numeric-only or junk VPAs', () => {
    expect(normalizeMerchantCandidate('')).toBeNull();
    expect(normalizeMerchantCandidate('   ')).toBeNull();
    expect(normalizeMerchantCandidate('swiggy.pay@okicici')).toBe('Swiggy Pay');
    expect(normalizeMerchantCandidate('cafe_upi_qr12@paytm')).toBe('Cafe');
    expect(normalizeMerchantCandidate('9876543210@ybl')).toBeNull();
    expect(normalizeMerchantCandidate('paytmqr123@paytm')).toBeNull();
  });

  it('strips processor suffixes, leading articles, and trailing status noise', () => {
    expect(normalizeMerchantCandidate('SWIGGY*ORDER88')).toBe('SWIGGY');
    expect(normalizeMerchantCandidate('A*B')).toBeNull();
    expect(normalizeMerchantCandidate('the Blue Tokai successfully.')).toBe('Blue Tokai');
    expect(normalizeMerchantCandidate('  ---  ')).toBeNull();
    expect(normalizeMerchantCandidate('12345')).toBeNull();
    expect(normalizeMerchantCandidate('x')).toBeNull();
    expect(normalizeMerchantCandidate('payment')).toBeNull();
    expect(normalizeMerchantCandidate('HDFC A/C XX1234')).toBeNull();
    expect(normalizeMerchantCandidate('Rs 500 Store')).toBeNull();
  });
});

describe('extractMerchant', () => {
  it('extracts merchants from structured UPI slash, hyphen, explicit label, VPA, and transfer formats', () => {
    expect(extractMerchant('UPI/P2M/123456/ZOMATO/YESB/ref')).toBe('ZOMATO');
    expect(extractMerchant('UPI-SWIGGY-swiggy@icici')).toBe('SWIGGY');
    expect(extractMerchant('Merchant: FreshMart; Rs 200')).toBe('FreshMart');
    expect(extractMerchant('VPA blinkit.pay@okaxis debited')).toBe('Blinkit Pay');
    expect(extractMerchant('Paid to vpa blinkit.pay@okaxis using UPI')).toBe('blinkit');
    expect(extractMerchant('Sent Rs 500 to acme.store@ybl')).toBe('acme');
    expect(extractMerchant('acme.store@ybl')).toBe('Acme Store');
    expect(extractMerchant('No merchant here 12345')).toBeNull();
  });
});
