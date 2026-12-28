/**
 * @file receiptOcrScan.test.ts
 * @description Unit tests for `scanReceiptWithOcr` covering image resizing, error handling,
 * image size callbacks/timeouts, malformed JSON, fallback defaults, and upload abort timeout.
 */

import { Image } from 'react-native';

const mockManipulate = jest.fn();
jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: (...args: unknown[]) => mockManipulate(...args),
  SaveFormat: { JPEG: 'jpeg' },
}));
jest.mock('../services/api', () => ({
  API_BASE_URL: 'https://api.test/api',
  getSession: jest.fn().mockResolvedValue({ token: 'tok-123' }),
}));

import { OCR_MAX_IMAGE_WIDTH, OCR_TIMEOUT_MS, scanReceiptWithOcr } from '../services/receipts/receiptOcr';

const okBody = {
  success: true,
  rawText: 'Big Bazaar Total 964.43',
  amount: 964.43,
  date: '2026-10-28',
  merchant: 'Big Bazaar',
  category: 'Groceries',
  confidence: 91,
};

function respond(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

describe('scanReceiptWithOcr', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (global as unknown as { fetch: unknown }).fetch = fetchMock;
    jest.spyOn(Image, 'getSize').mockImplementation(((_uri: string, ok: (w: number, h: number) => void) => ok(4000, 3000)) as never);
    mockManipulate.mockResolvedValue({ uri: 'file:///cache/shrunk.jpg', width: OCR_MAX_IMAGE_WIDTH, height: 1200 });
  });

  it('uploads a shrunk JPEG with the auth token and returns the parsed receipt', async () => {
    fetchMock.mockResolvedValue(respond(200, okBody));

    const parsed = await scanReceiptWithOcr('file:///photo.heic', 'IMG_1.HEIC', 'image/heic');

    expect(mockManipulate).toHaveBeenCalledWith(
      'file:///photo.heic',
      [{ resize: { width: OCR_MAX_IMAGE_WIDTH } }],
      expect.objectContaining({ compress: 0.8, format: 'jpeg' })
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.test/api/expenses/ocr');
    expect((init as RequestInit).headers).toEqual({ Authorization: 'Bearer tok-123' });
    expect(parsed.merchant).toBe('Big Bazaar');
    expect(parsed.amount).toBeCloseTo(964.43);
  });

  it('does not enlarge a photo that is already small', async () => {
    (Image.getSize as jest.Mock).mockImplementation((_u: string, ok: (w: number, h: number) => void) => ok(900, 1200));
    fetchMock.mockResolvedValue(respond(200, okBody));

    await scanReceiptWithOcr('file:///small.jpg', 'small.jpg', 'image/jpeg');

    expect(mockManipulate.mock.calls[0][1]).toEqual([]);
  });

  it('handles Image.getSize failure, throw, and timeout gracefully without resizing', async () => {
    (Image.getSize as jest.Mock).mockImplementationOnce((_u: string, _ok: unknown, fail: () => void) => fail());
    fetchMock.mockResolvedValueOnce(respond(200, okBody));
    await scanReceiptWithOcr('file:///fail.jpg', 'fail.jpg', 'image/jpeg');
    expect(mockManipulate.mock.calls[0][1]).toEqual([]);

    (Image.getSize as jest.Mock).mockImplementationOnce(() => {
      throw new Error('getSize boom');
    });
    fetchMock.mockResolvedValueOnce(respond(200, okBody));
    await scanReceiptWithOcr('file:///throw.jpg', 'throw.jpg', 'image/jpeg');
    expect(mockManipulate.mock.calls[1][1]).toEqual([]);

    jest.useFakeTimers();
    try {
      (Image.getSize as jest.Mock).mockImplementationOnce(() => undefined);
      fetchMock.mockResolvedValueOnce(respond(200, okBody));
      const p = scanReceiptWithOcr('file:///slow.jpg', 'slow.jpg', 'image/jpeg');
      await jest.advanceTimersByTimeAsync(3000);
      await p;
      expect(mockManipulate.mock.calls[2][1]).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('sends text files untouched', async () => {
    fetchMock.mockResolvedValue(respond(200, okBody));

    await scanReceiptWithOcr('file:///r.txt', 'r.txt', 'text/plain');

    expect(mockManipulate).not.toHaveBeenCalled();
  });

  it('uploads the original when the image cannot be processed', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockManipulate.mockRejectedValue(new Error('bad image'));
    fetchMock.mockResolvedValue(respond(200, okBody));

    await expect(scanReceiptWithOcr('file:///x.png', 'x.png', 'image/png')).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  it('reports a network failure instead of returning a sample receipt', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));

    await expect(scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg')).rejects.toThrow(/reach the server/i);
  });

  it('reports a timeout when the upload abort timer fires', async () => {
    jest.useFakeTimers();
    try {
      fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => (
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => {
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
          });
        })
      ));
      const assertion = expect(scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg')).rejects.toThrow(/too long/i);
      await jest.advanceTimersByTimeAsync(OCR_TIMEOUT_MS);
      await assertion;
    } finally {
      jest.useRealTimers();
    }
  });

  it('tells the user to sign in again on 401 and explains 413/500 errors', async () => {
    fetchMock.mockResolvedValueOnce(respond(401, {}));
    await expect(scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg')).rejects.toThrow(/sign in again/i);

    fetchMock.mockResolvedValueOnce(respond(413, {}));
    await expect(scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg')).rejects.toThrow(/too large/i);

    fetchMock.mockResolvedValueOnce(respond(500, {}));
    await expect(scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg')).rejects.toThrow(/error 500/);
  });

  it('handles malformed JSON, server failure messages, and fallback receipt defaults', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new Error('bad json'); } });
    await expect(scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg')).rejects.toThrow(/no readable text/i);

    fetchMock.mockResolvedValueOnce(respond(200, { success: false, message: 'Unable to extract readable text' }));
    await expect(scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg')).rejects.toThrow('Unable to extract readable text');

    fetchMock.mockResolvedValueOnce(respond(200, { success: true }));
    const fallback = await scanReceiptWithOcr('file:///x.jpg', 'x.jpg', 'image/jpeg');
    expect(fallback.amount).toBe(0);
    expect(fallback.merchant).toBe('Receipt Purchase');
    expect(fallback.category).toBe('Miscellaneous');
    expect(fallback.confidence).toBe(88);
    expect(fallback.breakdown).toEqual({});
  });
});
