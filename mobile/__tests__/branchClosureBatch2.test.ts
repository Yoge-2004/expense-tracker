/**
 * @file branchClosureBatch2.test.ts
 * @description Batch 2 branch closures targeting:
 * - services/receipts/receiptTextParser.ts
 * - services/receipts/debitParser.ts
 * - utils/insights/insightEngine.ts
 * - utils/markdown/inlineParser.ts
 */

import { parseReceiptText } from '../services/receipts/receiptTextParser';
import { parseFinancialMessage } from '../services/receipts/debitParser';
import {
  generateInsights,
  goalFeasibility,
  projection,
  temporalPattern,
} from '../utils/insights/insightEngine';
import { parseInlineTokens } from '../utils/markdown/inlineParser';

describe('Batch 2 branch closures', () => {
  describe('receiptTextParser edge branches', () => {
    it('covers itemized taxes, computed grand total, 2-digit year date, and fallback confidence', () => {
      const receipt = parseReceiptText([
        'TAX INVOICE',
        '12/03/26',
        'Subtotal: 100.00',
        'CGST: 9.00',
        'SGST: 9.00',
        'IGST: 0.00',
        'VAT: 5.00',
        'Discount: 10.00',
        'Delivery Charge: 15.00',
      ].join('\n'));

      expect(receipt.breakdown.igst).toBeNull();
      expect(receipt.breakdown.vat).toBe(5);
      expect(receipt.breakdown.totalTax).toBe(23);
      expect(receipt.breakdown.grandTotal).toBe(128);
      expect(receipt.date).toBe('2026-03-12');
    });

    it('covers currency fallback, invalid dates, non-matching merchant headers, and generic category', () => {
      const fallback = parseReceiptText([
        '12345',
        '99/99/2026',
        'Paid ₹ 450.50 and ₹ 120.00',
      ].join('\n'));

      expect(fallback.amount).toBe(450.5);
      expect(fallback.merchant).toBe('99992026');
      expect(fallback.confidence).toBe(92);

      const onlyCurrency = parseReceiptText('###\n$$$\n!!!\n@@@\n***\n₹299');
      expect(onlyCurrency.amount).toBe(299);
      expect(onlyCurrency.merchant).toBe('');
      expect(onlyCurrency.confidence).toBe(92);
      expect(parseReceiptText('12345\n₹299').confidence).toBe(92);
      expect(onlyCurrency.category).toBe('Miscellaneous');
    });

    it('covers IGST extraction and 4-digit dd/mm/yyyy date format', () => {
      const igst = parseReceiptText([
        'Acme Store',
        '05-11-2026',
        'Subtotal 200',
        'IGST: 36',
        'Total 236',
      ].join('\n'));

      expect(igst.breakdown.igst).toBe(36);
      expect(igst.date).toBe('2026-11-05');
      expect(igst.amount).toBe(236);
    });
  });

  describe('debitParser amount & balance context branches', () => {
    it('handles balance-only tagged matches, bare numbers, and zero-amount strings', () => {
      const msg1 = parseFinancialMessage('Debited 500 at Cafe. Avl bal Rs 12000');
      expect(msg1.direction).toBe('DEBIT');
      expect(msg1.amount).toBe(500);

      const msg2 = parseFinancialMessage('Order summary: Rs 0.00 charged');
      expect(msg2.amount).toBeNull();

      const msg3 = parseFinancialMessage('Paid amount 750.50 to Metro Card on 12/12');
      expect(msg3.amount).toBe(750.5);

      const msg4 = parseFinancialMessage('HDFC alert: ₹350 spent at Bakery, ₹19900 avl bal');
      expect(msg4.amount).toBe(350);

      const msg5 = parseFinancialMessage('Transaction Rs 420.00 ref 999999');
      expect(msg5.amount).toBe(420);
    });
  });

  describe('insightEngine default params & edge branches', () => {
    it('exercises default now args and zero-history/zero-total fallbacks', () => {
      const proj = projection([]);
      expect(proj.confidence).toBe('low');

      const noHistory = projection([
        { amount: 0, expenseDate: '2026-10-10' },
        { amount: 100, expenseDate: '2026-12-10' },
      ], new Date(2026, 11, 20));
      expect(noHistory.confidence).toBe('low');

      const zeroTemporal = temporalPattern(
        Array.from({ length: 20 }, (_, i) => ({
          amount: 0,
          expenseDate: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
        }))
      );
      expect(zeroTemporal).toBeNull();

      const goals = goalFeasibility(
        [{ name: 'Trip', targetAmount: 1000, currentAmount: 200 }],
        [
          { amount: 500, expenseDate: '2026-10-10' },
          { amount: 500, expenseDate: '2026-11-10' },
        ],
        [
          { amount: 1000, incomeDate: '2026-10-01', kind: 'SALARY' },
          { amount: 1000, incomeDate: '2026-11-01', kind: 'SALARY' },
        ]
      );
      expect(Array.isArray(goals)).toBe(true);

      const generated = generateInsights({});
      expect(generated.length).toBeGreaterThanOrEqual(1);
    });

    it('covers tie-breaking and sorting across goal feasibility outputs', () => {
      const now = new Date(2026, 11, 20);
      const goals = goalFeasibility(
        [
          { name: 'A', targetAmount: 2000, currentAmount: 0 },
          { name: 'B', targetAmount: 500, currentAmount: 0 },
          { name: 'C', targetAmount: 1500, currentAmount: 0 },
          { name: 'Done', targetAmount: 500, currentAmount: 500 },
        ],
        [
          { amount: 200, expenseDate: '2026-10-10' },
          { amount: 200, expenseDate: '2026-11-10' },
        ],
        [
          { amount: 1200, incomeDate: '2026-10-01', kind: 'SALARY' },
          { amount: 1200, incomeDate: '2026-11-01', kind: 'SALARY' },
        ],
        now
      );
      expect(goals.length).toBe(2);
      expect(goals[0].monthsToGoal).toBe(1);
    });
  });

  describe('inlineParser edge branches', () => {
    it('covers padded code, unsafe image/link, mailto, word-boundary markers, PR, and mentions', () => {
      const tokens = parseInlineTokens(
        '` code ` ![](javascript:alert(1)) [bad](javascript:alert(1)) <mailto:a@b.com> ' +
        'https://example.com foohttps://skip.me a___b___ a__b__ a_b_ ' +
        '***bi*** __bold__ *it* ~~del~~ #42 foo#99 @alice user@gmail.com'
      );

      expect(tokens.some((t) => t.type === 'code' && t.value === 'code')).toBe(true);
      expect(tokens.some((t) => t.type === 'autolink' && t.url === 'mailto:a@b.com')).toBe(true);
      expect(tokens.some((t) => t.type === 'autolink' && t.url === 'https://example.com')).toBe(true);
      expect(tokens.some((t) => t.type === 'bold-italic')).toBe(true);
      expect(tokens.some((t) => t.type === 'bold')).toBe(true);
      expect(tokens.some((t) => t.type === 'italic')).toBe(true);
      expect(tokens.some((t) => t.type === 'strike')).toBe(true);
      expect(tokens.some((t) => t.type === 'pr' && t.value === '#42')).toBe(true);
      expect(tokens.some((t) => t.type === 'mention' && t.value === '@alice')).toBe(true);

      const startTokens = parseInlineTokens('https://start.dev @bob');
      expect(startTokens[0]).toEqual({ type: 'autolink', url: 'https://start.dev' });
      expect(startTokens[2]).toEqual({ type: 'mention', value: '@bob' });
    });
  });
});
