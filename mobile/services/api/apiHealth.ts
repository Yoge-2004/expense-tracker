/**
 * @file apiHealth.ts
 * @description Retry backoff helper, backend health probe, and runtime architecture metadata fetcher.
 */

import { ApiError } from './apiError';
import { getEffectiveApiBaseUrl } from './serverConfig';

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

export function waitForRetry(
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
