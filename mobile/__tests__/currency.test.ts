/**
 * @file currency.test.ts
 * @description Unit tests for currency symbol lookup, localized amount formatting,
 * cached exchange rate retrieval, live fetch timeout/fallback, and static INR cross-rates.
 */

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(),
    setItem: jest.fn(),
  },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  FALLBACK_TO_INR,
  formatCurrencyAmount,
  getCurrencySymbol,
  getExchangeRate,
} from '../services/currency';

const mockAsync = AsyncStorage as unknown as {
  getItem: jest.Mock;
  setItem: jest.Mock;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAsync.getItem.mockResolvedValue(null);
  mockAsync.setItem.mockResolvedValue(undefined);
  global.fetch = jest.fn() as unknown as typeof fetch;
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'debug').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('getCurrencySymbol & formatCurrencyAmount', () => {
  it('resolves known symbols, defaults empty to rupee, and falls back to uppercase code', () => {
    expect(getCurrencySymbol('usd')).toBe('$');
    expect(getCurrencySymbol('INR')).toBe('₹');
    expect(getCurrencySymbol(null)).toBe('₹');
    expect(getCurrencySymbol('xyz')).toBe('XYZ');
  });

  it('formats numeric, string, invalid, empty, and decimal amounts safely', () => {
    expect(formatCurrencyAmount(24800, 'INR', 0)).toBe('₹24,800');
    expect(formatCurrencyAmount('1234.5', 'USD', 2)).toBe('$1,234.50');
    expect(formatCurrencyAmount('not-a-number', 'EUR', 0)).toBe('€0');
    expect(formatCurrencyAmount(null, '')).toBe('₹0');
  });

  it('falls back safely when toLocaleString throws', () => {
    const spy = jest.spyOn(Number.prototype, 'toLocaleString').mockImplementationOnce(() => {
      throw new Error('locale unsupported');
    });
    expect(formatCurrencyAmount(500, 'USD', 0)).toBe('$500');
    expect(formatCurrencyAmount(null, 'USD', 0)).toBe('$0');
    expect(console.warn).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe('getExchangeRate', () => {
  it('returns 1 for identical currencies without hitting storage or network', async () => {
    expect(await getExchangeRate('usd', 'USD')).toBe(1);
    expect(mockAsync.getItem).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns fresh cached exchange rate within TTL', async () => {
    mockAsync.getItem.mockResolvedValueOnce(
      JSON.stringify({ timestamp: Date.now(), rates: { INR: 84.1 } })
    );
    expect(await getExchangeRate('USD', 'INR')).toBe(84.1);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fetches live rate when cache is missing/corrupt/expired and tolerates cache write failure', async () => {
    mockAsync.getItem.mockResolvedValueOnce('{bad-json');
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rates: { INR: 85.2 } }),
    });
    expect(await getExchangeRate('USD', 'INR')).toBe(85.2);
    expect(mockAsync.setItem).toHaveBeenCalledWith(
      '@expense_tracker_fx_rates_USD',
      expect.stringContaining('"INR":85.2')
    );

    mockAsync.getItem.mockResolvedValueOnce(
      JSON.stringify({ timestamp: Date.now() - 48 * 3600 * 1000, rates: { INR: 80 } })
    );
    mockAsync.setItem.mockRejectedValueOnce(new Error('storage full'));
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rates: { INR: 86.4 } }),
    });
    expect(await getExchangeRate('USD', 'INR')).toBe(86.4);
    expect(console.debug).toHaveBeenCalled();
  });

  it('falls back to static INR cross-rate or 1 on fetch failure, timeout, empty codes, or missing target', async () => {
    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('network down'));
    const usdToEur = await getExchangeRate('USD', 'EUR');
    expect(usdToEur).toBeCloseTo(FALLBACK_TO_INR.USD / FALLBACK_TO_INR.EUR, 6);

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ rates: {} }),
    });
    expect(await getExchangeRate('USD', 'INR')).toBeCloseTo(FALLBACK_TO_INR.USD, 6);

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
    expect(await getExchangeRate('AAA', 'BBB')).toBe(1);

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
    expect(await getExchangeRate('', '')).toBeCloseTo(FALLBACK_TO_INR.USD, 6);

    jest.useFakeTimers();
    try {
      (global.fetch as jest.Mock).mockImplementationOnce(
        (_url: string, opts: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            opts.signal.addEventListener('abort', () => reject(new Error('aborted')));
          })
      );
      const p = getExchangeRate('USD', 'INR');
      await jest.advanceTimersByTimeAsync(5000);
      expect(await p).toBeCloseTo(FALLBACK_TO_INR.USD, 6);
    } finally {
      jest.useRealTimers();
    }
  });
});
