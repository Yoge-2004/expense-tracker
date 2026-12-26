/**
 * @file api.ts
 * @description Central HTTP transport, retry/timeout resilience, health probes, and public API barrel.
 */

import {
  getCachedResponse,
  invalidateApiCache,
  isCacheInvalidatingRequest,
  setBoundedApiCache,
} from './api/apiCache';
import {
  ApiError,
  extractErrorDetails,
  type ApiErrorCode,
  type ApiRequestOptions,
} from './api/apiError';
import {
  API_BASE_URL,
  getCustomServerUrl,
  getEffectiveApiBaseUrl,
  resolveAvatarUrl,
  setCustomServerUrl,
} from './api/serverConfig';
import {
  persistSavedTheme,
  readSavedTheme,
  safeStorageDelete,
  safeStorageGet,
  safeStorageSet,
} from './api/secureStorage';
import {
  clearSession,
  getSession,
  isJwtExpired,
  notifySessionExpired,
  saveSession,
  subscribeSessionExpired,
} from './api/sessionStore';

export {
  API_BASE_URL,
  ApiError,
  clearSession,
  getCustomServerUrl,
  getEffectiveApiBaseUrl,
  getSession,
  invalidateApiCache,
  isJwtExpired,
  notifySessionExpired,
  persistSavedTheme,
  readSavedTheme,
  resolveAvatarUrl,
  safeStorageDelete,
  safeStorageGet,
  safeStorageSet,
  saveSession,
  setCustomServerUrl,
  subscribeSessionExpired,
  type ApiErrorCode,
  type ApiRequestOptions,
};

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2000;
const REQUEST_TIMEOUT_MS = 15000;

function waitForRetry(
  ms: number,
  signal: AbortSignal | null | undefined,
  endpoint: string,
  method: string
): Promise<void> {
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

/** Executes an authenticated JSON/FormData HTTP request with caching, timeouts, and 503 read retries. */
export async function apiRequest<T = unknown>(
  endpoint: string,
  options: ApiRequestOptions = {},
  attempt = 0
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const effectiveBaseUrl = getEffectiveApiBaseUrl();
  const cacheKey = `${effectiveBaseUrl}::${endpoint}`;

  if (isCacheInvalidatingRequest(method, endpoint)) {
    invalidateApiCache();
  } else if (method === 'GET' && !options.skipCache) {
    const cached = getCachedResponse<T>(cacheKey);
    if (cached.hit) return cached.data;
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
        message: wasCallerCancelled
          ? 'The network request was cancelled.'
          : 'The network request timed out after 15 seconds. Please check your connection.',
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

/** Proactively checks backend readiness and database connectivity using a 5s timeout. */
export async function checkServerHealth(): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${getEffectiveApiBaseUrl()}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.status === 'UP' || data.database === 'UP';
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

/** Fetches runtime system architecture metadata from the backend, falling back to baseline if offline. */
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
