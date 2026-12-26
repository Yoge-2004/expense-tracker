/**
 * @file serverConfig.ts
 * @description Backend API base URL resolution, custom server URL validation, and safe avatar URL resolution.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import nativeCapture from '../../modules/notification-capture';
import { invalidateApiCache } from './apiCache';

const REMOTE_API_URL = 'https://yoge-2004-expense-tracker-backend.hf.space/api';
const CUSTOM_SERVER_KEY = 'custom_server_base_url';
const SAFE_RASTER_DATA_URI_RE = /^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i;

let memoryCustomServerUrl: string | null = null;

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || REMOTE_API_URL;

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
  invalidateApiCache();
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

/** Resolves the active backend API base URL (custom override or build-time default). */
export function getEffectiveApiBaseUrl(): string {
  if (memoryCustomServerUrl) return memoryCustomServerUrl;
  return process.env.EXPO_PUBLIC_API_URL || REMOTE_API_URL;
}

/**
 * Resolves an avatar URL into a fully-qualified URI usable by React Native <Image />.
 * Handles relative paths (e.g. /api/users/3/avatar) by prefixing the backend origin.
 */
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
  if (clean.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(clean)) return null;
  const base = getEffectiveApiBaseUrl().replace(/\/api\/?$/, '');
  const path = clean.startsWith('/') ? clean : `/${clean}`;
  return `${base}${path}`;
}
