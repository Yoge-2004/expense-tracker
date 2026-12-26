/**
 * @file sessionStore.ts
 * @description Auth session persistence (memory vs SecureStore), JWT expiry inspection, and expiry pub/sub.
 */

import nativeCapture from '../../modules/notification-capture';
import { invalidateApiCache } from './apiCache';
import { ApiError } from './apiError';
import {
  NAME_KEY,
  PHOTO_KEY,
  rawStorageDelete,
  rawStorageGet,
  safeStorageDelete,
  safeStorageSet,
  serializedStorageOp,
  TOKEN_KEY,
  USER_ID_KEY,
} from './secureStorage';
import { getEffectiveApiBaseUrl } from './serverConfig';

type StoredSession = {
  token: string | null;
  userId: string | null;
  name: string | null;
  photo: string | null;
};

let memorySession: StoredSession | null = null;
let clearSessionInFlight: Promise<void> | null = null;
const sessionExpiredListeners = new Set<() => void>();

/** Subscribes to session expiration events and returns an unsubscribe callback. */
export function subscribeSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

/** Notifies all registered session-expired listeners, isolating any listener errors. */
export function notifySessionExpired(): void {
  for (const listener of Array.from(sessionExpiredListeners)) {
    try {
      listener();
    } catch {
      // Listener errors should not abort cleanup of other subscribers.
    }
  }
}

function decodeBase64Url(input: string): string | null {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    const b64 = normalized + pad;
    if (typeof globalThis.atob === 'function') {
      const bin = globalThis.atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      if (typeof TextDecoder !== 'undefined') {
        return new TextDecoder().decode(bytes);
      }
      return bin;
    }
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    for (let i = 0; i < b64.length; i += 4) {
      const e1 = chars.indexOf(b64[i]);
      const e2 = chars.indexOf(b64[i + 1]);
      const e3 = b64[i + 2] === '=' ? -1 : chars.indexOf(b64[i + 2]);
      const e4 = b64[i + 3] === '=' ? -1 : chars.indexOf(b64[i + 3]);
      if (e1 < 0 || e2 < 0) return null;
      const n = (e1 << 18) | (e2 << 12) | ((e3 < 0 ? 0 : e3) << 6) | (e4 < 0 ? 0 : e4);
      out += String.fromCharCode((n >> 16) & 255);
      if (e3 >= 0) out += String.fromCharCode((n >> 8) & 255);
      if (e4 >= 0) out += String.fromCharCode(n & 255);
    }
    return out;
  } catch {
    return null;
  }
}

/** Returns true if a JWT token's `exp` claim is within `skewMs` of expiring or already expired. */
export function isJwtExpired(token: string | null | undefined, skewMs = 10_000): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const json = decodeBase64Url(parts[1]);
  if (!json) return false;
  try {
    const payload = JSON.parse(json) as { exp?: unknown };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) return false;
    return Date.now() >= payload.exp * 1000 - skewMs;
  } catch {
    return false;
  }
}

/** Persists a session either in memory only (when `persistent` is false) or in SecureStore. */
export async function saveSession(
  token: string,
  userId: string,
  name: string,
  photo?: string | null,
  persistent: boolean = true
): Promise<void> {
  try {
    invalidateApiCache();
    if (!persistent) {
      memorySession = {
        token,
        userId,
        name: name || 'Tracker',
        photo: photo || null,
      };
      await Promise.all([
        rawStorageDelete(TOKEN_KEY),
        rawStorageDelete(USER_ID_KEY),
        rawStorageDelete(NAME_KEY),
        rawStorageDelete(PHOTO_KEY),
      ]);
      try {
        nativeCapture?.clearCaptureSession?.();
      } catch {
        // non-fatal outside native build
      }
      return;
    }
    memorySession = null;
    await safeStorageSet(TOKEN_KEY, token);
    await safeStorageSet(USER_ID_KEY, userId);
    await safeStorageSet(NAME_KEY, name || 'Tracker');
    if (photo) {
      await safeStorageSet(PHOTO_KEY, photo);
    } else {
      await safeStorageDelete(PHOTO_KEY);
    }
    try {
      nativeCapture?.setCaptureSession?.(getEffectiveApiBaseUrl(), userId, token);
    } catch {
      // non-fatal outside native build
    }
  } catch (error) {
    console.error('[API] Failed to persist secure session:', error);
    throw new ApiError({
      message: 'Could not securely save authentication credentials.',
      code: 'UNKNOWN',
    });
  }
}

/** Clears both in-memory and persisted credentials and invalidates cached responses. */
export async function clearSession(): Promise<void> {
  if (clearSessionInFlight) return clearSessionInFlight;
  clearSessionInFlight = serializedStorageOp(async () => {
    try {
      memorySession = null;
      invalidateApiCache();
      await Promise.all([
        rawStorageDelete(TOKEN_KEY),
        rawStorageDelete(USER_ID_KEY),
        rawStorageDelete(NAME_KEY),
        rawStorageDelete(PHOTO_KEY),
      ]);
      try {
        nativeCapture?.clearCaptureSession?.();
      } catch {
        // non-fatal outside native build
      }
    } finally {
      clearSessionInFlight = null;
    }
  });
  return clearSessionInFlight;
}

/** Retrieves the active session, automatically purging and notifying if the JWT has expired. */
export async function getSession(): Promise<{
  token: string | null;
  userId: string | null;
  name: string | null;
  photo: string | null;
}> {
  if (memorySession) {
    if (memorySession.token && isJwtExpired(memorySession.token)) {
      memorySession = null;
      invalidateApiCache();
      notifySessionExpired();
      return { token: null, userId: null, name: null, photo: null };
    }
    return { ...memorySession };
  }
  const result = await serializedStorageOp(async () => {
    const [token, userId, name, photo] = await Promise.all([
      rawStorageGet(TOKEN_KEY),
      rawStorageGet(USER_ID_KEY),
      rawStorageGet(NAME_KEY),
      rawStorageGet(PHOTO_KEY),
    ]);
    if (token && isJwtExpired(token)) {
      invalidateApiCache();
      await Promise.all([
        rawStorageDelete(TOKEN_KEY),
        rawStorageDelete(USER_ID_KEY),
        rawStorageDelete(NAME_KEY),
        rawStorageDelete(PHOTO_KEY),
      ]);
      try {
        nativeCapture?.clearCaptureSession?.();
      } catch {
        // non-fatal outside native build
      }
      return { token: null, userId: null, name: null, photo: null, expired: true };
    }
    return { token, userId, name, photo, expired: false };
  });
  if (result.expired) {
    notifySessionExpired();
  }
  return {
    token: result.token,
    userId: result.userId,
    name: result.name,
    photo: result.photo,
  };
}
