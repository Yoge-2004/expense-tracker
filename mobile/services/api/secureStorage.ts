/**
 * @file secureStorage.ts
 * @description Serialized cross-platform storage layer using SecureStore (native), AsyncStorage fallback
 * for non-sensitive keys, and localStorage/memory fallback on web.
 */

import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

export const TOKEN_KEY = 'auth_token';
export const USER_ID_KEY = 'user_id';
export const NAME_KEY = 'user_name';
export const PHOTO_KEY = 'user_photo';

const legacyCredentialFallbackCleanup = new Map<string, Promise<void>>();
let storageLockChain: Promise<unknown> = Promise.resolve();
const webMemoryFallback = new Map<string, string>();

function discardLegacyCredentialFallback(key: string): Promise<void> {
  const existing = legacyCredentialFallbackCleanup.get(key);
  if (existing) return existing;
  const cleanup = AsyncStorage.removeItem(`fallback_${key}`).catch(() => undefined);
  legacyCredentialFallbackCleanup.set(key, cleanup);
  return cleanup;
}

/** Serializes storage mutations and reads to prevent concurrent race conditions. */
export function serializedStorageOp<T>(op: () => Promise<T>): Promise<T> {
  const next = storageLockChain.then(op, op);
  storageLockChain = next.then(() => {}, () => {});
  return next;
}

function isSensitiveCredentialKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return (
    key === TOKEN_KEY ||
    normalized.includes('token') ||
    normalized.includes('biometric') ||
    normalized.includes('pin') ||
    normalized.includes('secret') ||
    normalized.includes('password')
  );
}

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

/** Writes a key/value pair to SecureStore (native) or web storage with serialized locking. */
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

/** Unserialized storage read for callers already inside serializedStorageOp. */
export async function rawStorageGet(key: string): Promise<string | null> {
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

/** Unserialized storage delete for callers already inside serializedStorageOp. */
export async function rawStorageDelete(key: string): Promise<void> {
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

/** Deletes a key from SecureStore and any fallback storage. */
export async function safeStorageDelete(key: string): Promise<void> {
  return serializedStorageOp(() => rawStorageDelete(key));
}

/** Fast-path theme reader using AsyncStorage first with SecureStore fallback. */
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

/** Persists theme preference to AsyncStorage for instant startup retrieval. */
export async function persistSavedTheme(theme: 'light' | 'dark'): Promise<void> {
  try {
    await AsyncStorage.setItem('app_theme', theme);
  } catch (e) {
    console.debug('[API] Direct theme write failed:', e);
  }
}
