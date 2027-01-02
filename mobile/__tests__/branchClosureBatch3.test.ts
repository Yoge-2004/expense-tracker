/**
 * @file branchClosureBatch3.test.ts
 * @description Batch 3 branch closures targeting:
 * - services/api/apiError.ts
 * - utils/markdown/inlineDelimiters.ts
 */

import { extractErrorDetails } from '../services/api/apiError';
import {
  findClosingDelimiter,
  findMatchingBracket,
  parseLinkDestination,
  trimAutolinkTrailingPunctuation,
} from '../utils/markdown/inlineDelimiters';

describe('Batch 3 branch closures', () => {
  describe('apiError extractErrorDetails edge branches', () => {
    it('covers default fallback messages across 401/409/413/429/502/503/504 with empty body', () => {
      const cases: Array<[number, string]> = [
        [401, 'UNAUTHORIZED'],
        [409, 'VALIDATION_ERROR'],
        [413, 'VALIDATION_ERROR'],
        [429, 'SERVER_ERROR'],
        [502, 'SERVER_ERROR'],
        [503, 'DATABASE_WARMUP'],
        [504, 'SERVER_ERROR'],
      ];

      for (const [status, expectedCode] of cases) {
        const res = extractErrorDetails('', status);
        expect(res.code).toBe(expectedCode);
        expect(res.message.length).toBeGreaterThan(0);
      }
    });

    it('covers non-object JSON, malformed validation arrays/objects, and duplicate field message suppression', () => {
      const primitive = extractErrorDetails('"just a string"', 400);
      expect(primitive.code).toBe('UNKNOWN');

      const mixedArray = extractErrorDetails(
        JSON.stringify({
          errors: [null, 'bad', { field: 'amount' }, { field: 'name', defaultMessage: 'Required' }],
        }),
        400
      );
      expect(mixedArray.validationErrors).toEqual({ name: 'Required' });
      expect(mixedArray.message).toBe('Required');

      const emptyArray = extractErrorDetails(JSON.stringify({ errors: [null] }), 400);
      expect(emptyArray.validationErrors).toEqual({});

      const nonStringObj = extractErrorDetails(JSON.stringify({ errors: { a: 123, b: null } }), 400);
      expect(nonStringObj.validationErrors).toBeUndefined();

      const dupMsg = extractErrorDetails(
        JSON.stringify({ message: 'Invalid amount', errors: { amount: 'Invalid amount' } }),
        400
      );
      expect(dupMsg.message).toBe('Invalid amount');

      const noMsgObj = extractErrorDetails(JSON.stringify({ errors: { field: 'Bad value' } }), 400);
      expect(noMsgObj.message).toBe('Bad value');

      const longText = extractErrorDetails('x'.repeat(260), 500);
      expect(longText.message).toBe('Something went wrong on our side (500). Please try again shortly.');
    });
  });

  describe('inlineDelimiters edge branches', () => {
    it('covers double-asterisk triple close, bracketed code spans, escaped destinations, and trailing parens', () => {
      expect(findClosingDelimiter('**inner***', 2, '**')).toBe(8);
      expect(findClosingDelimiter('`code` ok_', 0, '_')).toBe(9);
      expect(findMatchingBracket('[`]` text]', 0)).toBe(9);

      const escapedDest = parseLinkDestination('(https://example.com/a\\(b\\) "t\\"1")', 0);
      expect(escapedDest?.url).toBe('https://example.com/a(b)');

      const angleDest = parseLinkDestination('(<https://example.com/path>)', 0);
      expect(angleDest?.url).toBe('https://example.com/path');

      expect(trimAutolinkTrailingPunctuation('https://example.com/(x))')).toBe('https://example.com/(x)');
      expect(trimAutolinkTrailingPunctuation('https://example.com/x),.')).toBe('https://example.com/x');
    });
  });
});
