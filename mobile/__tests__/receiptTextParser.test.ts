/**
 * @file receiptTextParser.test.ts
 * @description Unit tests for on-device regex receipt parser covering empty input,
 * grand total/tax/discount/charge breakdowns, fallback sums, currency max fallback,
 * date parsing, merchant filtering, and category keyword prediction.
 */

import { parseReceiptText } from '../services/receipts/receiptTextParser';

describe('parseReceiptText', () => {
  it('returns default empty receipt for blank or non-string input', () => {
    const res = parseReceiptText('');
    expect(res.amount).toBe(0);
    expect(res.merchant).toBe('Receipt Purchase');
    expect(res.category).toBe('Miscellaneous');
    expect(res.confidence).toBe(0);
  });

  it('extracts itemized breakdown, ISO date, merchant, and category', () => {
    const text = [
      'Tax Invoice',
      'Starbucks Coffee',
      'Date: 2026-12-15',
      'Sub Total: ₹400.00',
      'CGST @9%: 36.00',
      'SGST @9%: 36.00',
      'Discount: 20.00',
      'Delivery Charge: 15.00',
      'Grand Total: ₹467.00',
    ].join('\n');
    const res = parseReceiptText(text);
    expect(res.merchant).toBe('Starbucks Coffee');
    expect(res.category).toBe('Food & Dining');
    expect(res.date).toBe('2026-12-15');
    expect(res.amount).toBe(467);
    expect(res.confidence).toBe(92);
    expect(res.breakdown).toMatchObject({
      subtotal: 400,
      cgst: 36,
      sgst: 36,
      totalTax: 72,
      discount: 20,
      charges: 15,
      grandTotal: 467,
    });
  });

  it('computes grand total from subtotal + tax + charges - discount when total line is absent', () => {
    const text = [
      'Apollo Pharmacy',
      '14/12/26',
      'Subtotal: 200',
      'IGST: 24',
      'Discount: 10',
      'Packing Charge: 5',
    ].join('\n');
    const res = parseReceiptText(text);
    expect(res.amount).toBe(219);
    expect(res.date).toBe('2026-12-14');
    expect(res.category).toBe('Health & Medical');
  });

  it('falls back to generic total line or max currency amount', () => {
    const generic = parseReceiptText('DMart Supermarket\nTotal 1,250.50');
    expect(generic.amount).toBe(1250.5);
    expect(generic.category).toBe('Groceries');

    const maxCurrency = parseReceiptText('Receipt\nItem ₹120\nPaid ₹540.25');
    expect(maxCurrency.amount).toBe(540.25);
    expect(maxCurrency.confidence).toBe(92);
  });
});
