/**
 * @file appTourStorage.ts
 * @description Per-user AsyncStorage persistence for the first-run interactive app tour.
 * Kept pure JS (zero native Expo imports) so unit tests run cleanly in Node.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export const APP_TOUR_STORAGE_PREFIX = '@expense_tracker/app_tour_seen_v1:';

export function getAppTourStorageKey(userId: string | number): string {
  return `${APP_TOUR_STORAGE_PREFIX}${String(userId).trim()}`;
}

export async function hasSeenAppTour(userId: string | number | null | undefined): Promise<boolean> {
  if (userId === null || userId === undefined || String(userId).trim().length === 0) {
    return true;
  }
  try {
    const value = await AsyncStorage.getItem(getAppTourStorageKey(userId));
    return value === '1';
  } catch {
    return true;
  }
}

export async function markAppTourSeen(userId: string | number | null | undefined): Promise<void> {
  if (userId === null || userId === undefined || String(userId).trim().length === 0) {
    return;
  }
  try {
    await AsyncStorage.setItem(getAppTourStorageKey(userId), '1');
  } catch {
    // Non-fatal: storage failures must never block closing the tour modal.
  }
}

export async function resetAppTour(userId: string | number | null | undefined): Promise<void> {
  if (userId === null || userId === undefined || String(userId).trim().length === 0) {
    return;
  }
  try {
    await AsyncStorage.removeItem(getAppTourStorageKey(userId));
  } catch {
    // Non-fatal.
  }
}
