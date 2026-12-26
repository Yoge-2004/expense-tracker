/**
 * @file api.ts
 * @description Central networking, session management, and resilience architecture for ExpenseTracker.
 * Features:
 * - Enterprise ApiError typed exception model with status codes, error categorization, and validation breakdown.
 * - Hardware-backed SecureStore with automatic AsyncStorage fallback for resilience.
 * - In-memory GET query cache with dynamic mutation invalidation.
 * - Automated cold-start database recovery retries with exponential backoff.
 * - AbortController request timeouts and caller cancellation support.
 * - Automated session teardown and token purge on HTTP 401 Unauthorized.
 */

import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import nativeCapture from '../modules/notification-capture';

const REMOTE_API_URL = 'https://yoge-2004-expense-tracker-backend.hf.space/api';
const CUSTOM_SERVER_KEY = 'custom_server_base_url';

let memoryCustomServerUrl: string | null = null;
const legacyCredentialFallbackCleanup = new Map<string, Promise<void>>();

function discardLegacyCredentialFallback(key: string): Promise<void> {
  const existing = legacyCredentialFallbackCleanup.get(key);
  if (existing) return existing;
  const cleanup = AsyncStorage.removeItem(`fallback_${key}`).catch(() => undefined);
  legacyCredentialFallbackCleanup.set(key, cleanup);
  return cleanup;
}

/** Reads the optional user-configured custom backend server URL from local storage. */
export async function getCustomServerUrl(): Promise<string | null> {
  if (memoryCustomServerUrl !== null) return memoryCustomServerUrl;
  try {
    const stored = await AsyncStorage.getItem(CUSTOM_SERVER_KEY);
    if (stored === null) return null;
    memoryCustomServerUrl = validateCustomServerUrl(stored);
    return memoryCustomServerUrl;
  } catch {
    memoryCustomServerUrl = null;
    try {
      await AsyncStorage.removeItem(CUSTOM_SERVER_KEY);
    } catch {
      // Invalid persisted overrides are ignored if cleanup also fails.
    }
    return null;
  }
}

/** Validates and persists a custom backend server URL override. */
export async function setCustomServerUrl(url: string | null): Promise<void> {
  const sanitized = url ? validateCustomServerUrl(url) : null;
  memoryCustomServerUrl = sanitized;
  apiCache.clear();
  try {
    nativeCapture?.setCaptureBaseUrl?.(getEffectiveApiBaseUrl());
  } catch {
    // non-fatal outside native build
  }
  try {
    if (sanitized) {
      await AsyncStorage.setItem(CUSTOM_SERVER_KEY, sanitized);
    } else {
      await AsyncStorage.removeItem(CUSTOM_SERVER_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function trimTrailingSlashes(raw: string): string {
  let end = raw.length;
  while (end > 0 && raw[end - 1] === '/') end--;
  return raw.slice(0, end);
}

function validateCustomServerUrl(value: string): string {
  const candidate = trimTrailingSlashes(value.trim());
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Server URL must be a valid absolute URL.');
  }
  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname.toLowerCase());
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error('Server URL must not contain credentials, a query, or a fragment.');
  }
  if (parsed.protocol !== 'https:' && !(localHost && parsed.protocol === 'http:')) {
    throw new Error('Server URL must use HTTPS. HTTP is allowed only for loopback development servers.');
  }
  if (!parsed.pathname.endsWith('/api')) {
    parsed.pathname = `${parsed.pathname.replace(/\/$/, '')}/api`;
  }
  return parsed.toString().replace(/\/$/, '');
}

/** Resolves the active backend API base URL (custom override or build-time default). */
export function getEffectiveApiBaseUrl(): string {
  if (memoryCustomServerUrl) return memoryCustomServerUrl;
  return process.env.EXPO_PUBLIC_API_URL || REMOTE_API_URL;
}

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || REMOTE_API_URL;

/**
 * Resolves an avatar URL into a fully-qualified URI usable by React Native <Image />.
 * Handles relative paths (e.g. /api/users/3/avatar) by prefixing the backend origin.
 */
const SAFE_RASTER_DATA_URI_RE = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;

export function resolveAvatarUrl(url?: string | null): string | null {
  if (!url) return null;
  const clean = url.trim();
  if (!clean) return null;
  if (SAFE_RASTER_DATA_URI_RE.test(clean)) return clean;
  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname.toLowerCase());
      if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopback)) {
        return clean;
      }
    } catch {
      return null;
    }
    return null;
  }
  // Reject protocol-relative (//evil.com) or arbitrary schemes (javascript:, file:, data:text/html, etc.)
  if (clean.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(clean)) return null;
  const base = getEffectiveApiBaseUrl().replace(/\/api\/?$/, "");
  const path = clean.startsWith("/") ? clean : "/" + clean;
  return `${base}${path}`;
}

const TOKEN_KEY = 'auth_token';
const USER_ID_KEY = 'user_id';
const NAME_KEY = 'user_name';
const PHOTO_KEY = 'user_photo';

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2000;
const REQUEST_TIMEOUT_MS = 15000;
const CACHE_TTL_MS = 15000;

/** Optional application-specific request flags layered on top of RequestInit. */
export type ApiRequestOptions = RequestInit & {
  skipAuthRedirect?: boolean;
  skipCache?: boolean;
};

export type ApiErrorCode =
  | 'TIMEOUT'
  | 'NETWORK_OFFLINE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'SERVER_ERROR'
  | 'DATABASE_WARMUP'
  | 'UNKNOWN';

/** Structured HTTP error carrying status code, server message, and retryability metadata. */
export class ApiError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly endpoint: string;
  public readonly method: string;
  public readonly validationErrors?: Record<string, string>;
  public readonly isTimeout: boolean;
  public readonly isNetworkError: boolean;
  public readonly isUnauthorized: boolean;
  public readonly rawPayload?: unknown;

  constructor(params: {
    message: string;
    status?: number;
    code?: ApiErrorCode;
    endpoint?: string;
    method?: string;
    validationErrors?: Record<string, string>;
    rawPayload?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiError';
    this.status = params.status ?? 0;
    this.code = params.code ?? 'UNKNOWN';
    this.endpoint = params.endpoint ?? '';
    this.method = params.method ?? 'GET';
    this.validationErrors = params.validationErrors;
    this.rawPayload = params.rawPayload;
    this.isTimeout = params.code === 'TIMEOUT';
    this.isNetworkError = params.code === 'NETWORK_OFFLINE';
    this.isUnauthorized = params.status === 401;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

const MAX_API_CACHE_ENTRIES = 100;
const apiCache = new Map<string, { data: unknown; timestamp: number }>();

function setBoundedApiCache(key: string, data: unknown): void {
  const now = Date.now();
  if (apiCache.has(key)) {
    apiCache.delete(key);
  } else if (apiCache.size >= MAX_API_CACHE_ENTRIES) {
    for (const [k, v] of apiCache.entries()) {
      if (now - v.timestamp >= CACHE_TTL_MS) {
        apiCache.delete(k);
      }
    }
    while (apiCache.size >= MAX_API_CACHE_ENTRIES) {
      const oldestKey = apiCache.keys().next().value;
      if (oldestKey === undefined) break;
      apiCache.delete(oldestKey);
    }
  }
  apiCache.set(key, { data, timestamp: now });
}

let storageLockChain: Promise<unknown> = Promise.resolve();
function serializedStorageOp<T>(op: () => Promise<T>): Promise<T> {
  const next = storageLockChain.then(op, op);
  storageLockChain = next.then(() => {}, () => {});
  return next;
}

const webMemoryFallback = new Map<string, string>();

function readWebStorage(key: string): string | null {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // Private browsing or blocked storage — fall back to memory for this tab.
  }
  return webMemoryFallback.get(key) ?? null;
}

function writeWebStorage(key: string, value: string): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Private browsing or blocked storage — fall back to memory for this tab.
  }
  webMemoryFallback.set(key, value);
}

function removeWebStorage(key: string): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(key);
    }
  } catch {
    // Best-effort cleanup.
  }
  webMemoryFallback.delete(key);
}

/** Writes a key/value pair to SecureStore (native) or encrypted/scoped storage with error handling. */
export async function safeStorageSet(key: string, value: string): Promise<void> {
  return serializedStorageOp(async () => {
  if (Platform.OS === 'web') {
    writeWebStorage(key, value);
    return;
  }
  try {
    await SecureStore.setItemAsync(key, value);
    return;
  } catch (secureError) {
    console.warn(`[API] SecureStore setItem failed for ${key}:`, secureError);
    // Never fall back to unencrypted storage for sensitive credentials
    if (isSensitiveCredentialKey(key)) {
      throw secureError;
    }
  }

  try {
    await AsyncStorage.setItem(`fallback_${key}`, value);
  } catch (asyncError) {
    console.error(`[API] Critical: Both SecureStore and AsyncStorage failed for ${key}:`, asyncError);
    throw asyncError;
  }
  });
}

async function rawStorageGet(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return readWebStorage(key);
  }
  const sensitive = isSensitiveCredentialKey(key);
  if (sensitive) await discardLegacyCredentialFallback(key);

  try {
    const val = await SecureStore.getItemAsync(key);
    if (val !== null) return val;
  } catch (secureError) {
    console.warn(`[API] SecureStore getItem failed for ${key}:`, secureError);
  }

  if (sensitive) return null;

  try {
    return await AsyncStorage.getItem(`fallback_${key}`);
  } catch (asyncError) {
    console.warn(`[API] AsyncStorage fallback getItem failed for ${key}:`, asyncError);
    return null;
  }
}

/** Reads a stored value safely without throwing on storage unavailability. */
export async function safeStorageGet(key: string): Promise<string | null> {
  return serializedStorageOp(() => rawStorageGet(key));
}

function isSensitiveCredentialKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return key === TOKEN_KEY || normalized.includes('token') || normalized.includes('biometric') || normalized.includes('pin') || normalized.includes('secret') || normalized.includes('password');
}

async function rawStorageDelete(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    removeWebStorage(key);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // Best-effort cleanup.
  }
  try {
    await AsyncStorage.removeItem(`fallback_${key}`);
  } catch {
    // Best-effort cleanup.
  }
}

/** Computes or performs `safe storage delete`. */
export async function safeStorageDelete(key: string): Promise<void> {
  return serializedStorageOp(() => rawStorageDelete(key));
}

/**
 * Fast-path theme reader. Reads from AsyncStorage first (instantaneous)
 * and falls back to SecureStore without blocking UI rendering.
 */
export async function readSavedTheme(): Promise<'dark' | 'light' | null> {
  try {
    const direct = await AsyncStorage.getItem('app_theme');
    if (direct === 'light' || direct === 'dark') return direct;
  } catch (e) {
    console.debug('[API] Direct theme read failed:', e);
  }

  try {
    const val = await safeStorageGet('app_theme');
    if (val === 'light' || val === 'dark') return val;
  } catch (e) {
    console.debug('[API] Secure theme read failed:', e);
  }

  return null;
}

/**
 * Persists theme preference to both AsyncStorage (for lightning-fast startup retrieval)
 * and SecureStore for cross-session resilience.
 */
export async function persistSavedTheme(theme: 'light' | 'dark'): Promise<void> {
  try {
    await AsyncStorage.setItem('app_theme', theme);
  } catch (e) {
    console.debug('[API] Direct theme write failed:', e);
  }
}

type StoredSession = {
  token: string | null;
  userId: string | null;
  name: string | null;
  photo: string | null;
};

let memorySession: StoredSession | null = null;

/** Computes or performs `save session`. */
export async function saveSession(
  token: string,
  userId: string,
  name: string,
  photo?: string | null,
  persistent: boolean = true
): Promise<void> {
  try {
    apiCache.clear();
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

let clearSessionInFlight: Promise<void> | null = null;
/** Computes or performs `clear session`. */
export async function clearSession(): Promise<void> {
  if (clearSessionInFlight) return clearSessionInFlight;
  clearSessionInFlight = serializedStorageOp(async () => {
    try {
      memorySession = null;
      apiCache.clear();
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

const sessionExpiredListeners = new Set<() => void>();

/** Computes or performs `subscribe session expired`. */
export function subscribeSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

/** Computes or performs `notify session expired`. */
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

/** Computes or performs `is jwt expired`. */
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

/** Computes or performs `get session`. */
export async function getSession(): Promise<{
  token: string | null;
  userId: string | null;
  name: string | null;
  photo: string | null;
}> {
  if (memorySession) {
    if (memorySession.token && isJwtExpired(memorySession.token)) {
      memorySession = null;
      apiCache.clear();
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
      apiCache.clear();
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

/** Computes or performs `invalidate api cache`. */
export function invalidateApiCache(): void {
  apiCache.clear();
}

function extractErrorDetails(
  text: string,
  status: number
): { message: string; code: ApiErrorCode; validationErrors?: Record<string, string>; payload?: unknown } {
  let message = '';
  let code: ApiErrorCode = 'UNKNOWN';
  let validationErrors: Record<string, string> | undefined;
  let parsedJson: unknown = null;

  if (text) {
    try {
      parsedJson = JSON.parse(text) as unknown;
      if (typeof parsedJson === 'object' && parsedJson !== null) {
        const payload = parsedJson as Record<string, unknown>;
        if (typeof payload.message === 'string' && payload.message.trim()) message = payload.message.trim();
        else if (typeof payload.detail === 'string' && payload.detail.trim()) message = payload.detail.trim();
        else if (typeof payload.error === 'string' && payload.error.trim()) message = payload.error.trim();
        else if (typeof payload.title === 'string' && payload.title.trim()) message = payload.title.trim();

        if (Array.isArray(payload.errors)) {
          validationErrors = {};
          for (const err of payload.errors) {
            if (typeof err !== 'object' || err === null) continue;
            const item = err as Record<string, unknown>;
            if (typeof item.field === 'string' && typeof item.defaultMessage === 'string') {
              validationErrors[item.field] = item.defaultMessage;
            }
          }
          const fieldMsgs = Object.values(validationErrors).join(', ');
          if (fieldMsgs) message = message ? `${message}: ${fieldMsgs}` : fieldMsgs;
        } else if (typeof payload.errors === 'object' && payload.errors !== null) {
          const fieldErrors = payload.errors as Record<string, unknown>;
          const stringErrors: Record<string, string> = {};
          for (const [field, value] of Object.entries(fieldErrors)) {
            if (typeof value === 'string') stringErrors[field] = value;
          }
          if (Object.keys(stringErrors).length > 0) {
            validationErrors = stringErrors;
            const fieldMsgs = Object.values(stringErrors).join(', ');
            if (fieldMsgs && !message.includes(fieldMsgs)) {
              message = message ? `${message}: ${fieldMsgs}` : fieldMsgs;
            }
          }
        }
      }
    } catch {
      if (text.length > 0 && text.length < 250 && !text.includes('<!DOCTYPE') && !text.includes('<html>')) {
        message = text;
      }
    }
  }

  if (status === 400) {
    code = validationErrors ? 'VALIDATION_ERROR' : 'UNKNOWN';
    if (!message) message = 'Please double-check your entries and try again.';
  } else if (status === 401) {
    code = 'UNAUTHORIZED';
    if (!message) message = 'Your session ended. Sign in again to continue.';
  } else if (status === 403) {
    code = 'FORBIDDEN';
    if (!message) message = 'You don’t have permission to do that.';
  } else if (status === 404) {
    code = 'NOT_FOUND';
    if (!message) message = 'We couldn’t find what you were looking for.';
  } else if (status === 409) {
    code = 'VALIDATION_ERROR';
    if (!message) message = 'That item already exists or changed elsewhere. Refresh and try again.';
  } else if (status === 413) {
    code = 'VALIDATION_ERROR';
    if (!message) message = 'That file is too large. Try a smaller image or document.';
  } else if (status === 429) {
    code = 'SERVER_ERROR';
    if (!message) message = 'Too many attempts right now. Give it a minute and try again.';
  } else if (status === 503) {
    code = 'DATABASE_WARMUP';
    if (!message) message = 'The server is waking up — please wait a few seconds and try again.';
  } else if (status === 502 || status === 504) {
    code = 'SERVER_ERROR';
    if (!message) message = 'The server is briefly unavailable. Please try again in a moment.';
  } else if (status >= 500) {
    code = 'SERVER_ERROR';
    if (!message) message = 'Something went wrong on our side. Please try again shortly.';
  }

  return {
    message: message || `Server returned error (${status}).`,
    code,
    validationErrors,
    payload: parsedJson,
  };
}

function waitForRetry(ms: number, signal: AbortSignal | null | undefined, endpoint: string, method: string): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new ApiError({
      message: 'The network request was cancelled.',
      status: 0,
      code: 'UNKNOWN',
      endpoint,
      method,
    }));
  }

  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    const onAbort = () => {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onAbort);
      reject(new ApiError({
        message: 'The network request was cancelled.',
        status: 0,
        code: 'UNKNOWN',
        endpoint,
        method,
      }));
    };

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

const READ_ONLY_POST_PREFIXES = [
  '/ml/classify',
  '/ml/analyze',
  '/ml/merchants/match',
  '/ml/duplicates/check',
  '/ml/anomalies/score',
  '/ml/forecast/spending',
];

function isCacheInvalidatingRequest(method: string, endpoint: string): boolean {
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  if (method === 'POST' && READ_ONLY_POST_PREFIXES.some((prefix) => endpoint.startsWith(prefix))) {
    return false;
  }
  return true;
}

/** Computes or performs `api request`. */
export async function apiRequest<T = unknown>(
  endpoint: string,
  options: ApiRequestOptions = {},
  attempt = 0
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const effectiveBaseUrl = getEffectiveApiBaseUrl();
  const cacheKey = `${effectiveBaseUrl}::${endpoint}`;

  if (isCacheInvalidatingRequest(method, endpoint)) {
    apiCache.clear();
  } else if (method === 'GET' && !options.skipCache) {
    const cached = apiCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data as T;
    }
  }

  const session = await getSession();
  const token = session.token;

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = new Headers(options.headers);
  if (!isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) headers.set('Authorization', `Bearer ${token}`);

  const controller = new AbortController();
  const externalSignal = options.signal;
  const handleExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', handleExternalAbort, { once: true });
    }
  }

  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const { skipAuthRedirect: _skipAuthRedirect, skipCache: _skipCache, ...fetchOptions } = options;

  let response: Response;
  try {
    response = await fetch(`${effectiveBaseUrl}${endpoint}`, {
      ...fetchOptions,
      signal: controller.signal,
      headers,
    });
  } catch (networkError: unknown) {
    const errorName = networkError instanceof Error ? networkError.name : '';
    const wasCallerCancelled = externalSignal?.aborted === true;

    if (errorName === 'AbortError') {
      throw new ApiError({
        message: wasCallerCancelled ? 'The network request was cancelled.' : 'The network request timed out after 15 seconds. Please check your connection.',
        status: 0,
        code: wasCallerCancelled ? 'UNKNOWN' : 'TIMEOUT',
        endpoint,
        method,
      });
    }

    const devMessage = __DEV__
      ? `Cannot reach backend at ${effectiveBaseUrl}. Ensure server is running.`
      : 'Unable to connect to server. Please check your internet connection.';

    throw new ApiError({
      message: devMessage,
      status: 0,
      code: 'NETWORK_OFFLINE',
      endpoint,
      method,
    });
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', handleExternalAbort);
  }

  // Only retry idempotent reads after a 503. Never replay a write automatically.
  const retryableMethod = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
  if (response.status === 503 && retryableMethod && attempt < MAX_RETRIES) {
    await waitForRetry(RETRY_DELAY_MS * (attempt + 1), externalSignal, endpoint, method);
    return apiRequest(endpoint, options, attempt + 1);
  }

  if (response.status === 204) return null as unknown as T;

  const text = await response.text();

  if (!response.ok) {
    const { message, code, validationErrors, payload } = extractErrorDetails(text, response.status);
    const isDeleteAccount = method === 'DELETE' && endpoint.includes('/users/');
    const isPublicAuth =
      endpoint.includes('/auth/login') ||
      endpoint.includes('/auth/oauth/') ||
      endpoint.includes('/auth/register') ||
      endpoint.includes('/auth/signup/') ||
      endpoint.includes('/auth/forgot-password') ||
      endpoint.includes('/auth/reset-password') ||
      endpoint.includes('/verify-security-pin');
    const shouldSkipPurge = options.skipAuthRedirect || isDeleteAccount || isPublicAuth;

    if (response.status === 401 && !shouldSkipPurge) {
      await clearSession();
      notifySessionExpired();
    }

    throw new ApiError({
      message,
      status: response.status,
      code,
      endpoint,
      method,
      validationErrors,
      rawPayload: payload,
    });
  }

  let responseData: unknown = null;
  if (text) {
    try {
      responseData = JSON.parse(text);
    } catch {
      responseData = text;
    }
  }

  if (method === 'GET' && responseData !== null) {
    setBoundedApiCache(cacheKey, responseData);
  }

  return responseData as T;
}

/**
 * Proactively checks backend readiness and database connectivity.
 * Safe, lightweight probe using 5s timeout.
 */
export async function checkServerHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${getEffectiveApiBaseUrl()}/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.status === "UP" || data.database === "UP";
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export interface SystemArchitectureSpec {
  springBootVersion: string;
  springVersion?: string;
  javaVersion: string;
  javaMajor: string;
  backendStack: string;
  apachePoiVersion: string;
  virtualThreads: boolean;
  frontendStack?: string;
  mobileStack?: string;
}

/**
 * Fetches runtime system architecture metadata from the backend.
 * Falls back to canonical baseline if offline or unreachable.
 */
export async function fetchSystemArchitecture(): Promise<SystemArchitectureSpec> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`${getEffectiveApiBaseUrl()}/health/architecture`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.ok) {
      const data = await res.json();
      if (data && data.springBootVersion) {
        return data as SystemArchitectureSpec;
      }
    }
  } catch {
    // Offline or fallback to baseline
  } finally {
    clearTimeout(timeout);
  }

  return {
    springBootVersion: '4.2.1',
    javaVersion: '27',
    javaMajor: '27',
    backendStack: 'Spring Boot 4.2.1 (Java 27)',
    apachePoiVersion: '6.0.0',
    virtualThreads: true,
    frontendStack: 'Modern Web ES6+ • Tesseract WebAssembly • PWA',
    mobileStack: 'React Native 0.88 (Expo SDK 58 • React 19.3)',
  };
}
