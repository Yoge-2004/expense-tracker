/**
 * @file receiptOcr.ts
 * @description Mobile Receipt OCR upload & backend scanning client (/api/expenses/ocr).
 * On-device regex parsing lives in `./receiptTextParser` and sample fixtures live in `./receiptSamples`.
 */

import { Image } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { API_BASE_URL, getEffectiveApiBaseUrl, getSession } from '../api';
import { toLocalDateString } from '../../utils/date';
import { type ParsedReceipt } from './receiptTextParser';

export { SAMPLE_RECEIPTS } from './receiptSamples';
export { parseReceiptText } from './receiptTextParser';
export type { ParsedReceipt, ReceiptBreakdown } from './receiptTextParser';

/** Phone photos are 3-8 MB; the receipt text is readable at this width and the upload is ~10x smaller. */
export const OCR_MAX_IMAGE_WIDTH = 1600;
/** The server may run tesseract up to three times (15 s each) on a cold, shared CPU. */
export const OCR_TIMEOUT_MS = 60_000;

function imageWidth(uri: string): Promise<number | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 3000);
    try {
      Image.getSize(
        uri,
        (width) => {
          clearTimeout(timer);
          resolve(width);
        },
        () => {
          clearTimeout(timer);
          resolve(null);
        }
      );
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/**
 * Shrinks and re-encodes a photo as JPEG before upload, applying camera EXIF rotation.
 * Falls back to the original file if the image cannot be processed.
 */
async function prepareImageForUpload(
  uri: string,
  name: string,
  mimeType: string
): Promise<{ uri: string; name: string; type: string }> {
  if (!mimeType.toLowerCase().startsWith('image/')) return { uri, name, type: mimeType };
  try {
    const width = await imageWidth(uri);
    const actions = width && width > OCR_MAX_IMAGE_WIDTH ? [{ resize: { width: OCR_MAX_IMAGE_WIDTH } }] : [];
    const out = await ImageManipulator.manipulateAsync(uri, actions, {
      compress: 0.8,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    const base = name.replace(/\.[A-Za-z0-9]{2,5}$/, '') || 'receipt';
    return { uri: out.uri, name: `${base}.jpg`, type: 'image/jpeg' };
  } catch (err) {
    console.warn('[ReceiptOCR] Could not shrink the image, uploading the original:', err);
    return { uri, name, type: mimeType };
  }
}

/**
 * Scans a receipt image through the backend OCR (/api/expenses/ocr).
 * @throws Error with a user-facing message explaining what went wrong.
 */
export async function scanReceiptWithOcr(
  fileUri: string,
  fileName: string = 'receipt.png',
  mimeType: string = 'image/png'
): Promise<ParsedReceipt> {
  const session = await getSession();
  const token = session.token;
  const file = await prepareImageForUpload(fileUri, fileName, mimeType);

  const formData = new FormData();
  formData.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OCR_TIMEOUT_MS);
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const baseUrl = typeof getEffectiveApiBaseUrl === 'function' ? getEffectiveApiBaseUrl() : API_BASE_URL;
  let res: Response;
  try {
    res = await fetch(`${baseUrl}/expenses/ocr`, {
      method: 'POST',
      headers,
      body: formData,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('The scan took too long and was stopped. Check your connection and try again.');
    }
    throw new Error("Couldn't reach the server to scan the receipt. Check your connection and try again.");
  } finally {
    clearTimeout(timeout);
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error('Your session has expired. Sign in again to scan receipts.');
  }
  if (res.status === 413) {
    throw new Error('That file is too large for the server. Try a smaller photo.');
  }
  if (!res.ok) {
    throw new Error(`The server could not scan this receipt (error ${res.status}). Try again in a moment.`);
  }

  const data = await res.json().catch(() => null);
  if (!data || !data.success) {
    throw new Error(
      (data && data.message) || 'No readable text was found on this receipt. Try a clearer, well-lit photo.'
    );
  }

  return {
    rawText: data.rawText || '',
    amount: typeof data.amount === 'number' ? data.amount : 0,
    date: data.date || toLocalDateString(),
    merchant: data.merchant || 'Receipt Purchase',
    category: data.category || 'Miscellaneous',
    confidence: data.confidence || 88,
    breakdown: data.breakdown || {},
  };
}
