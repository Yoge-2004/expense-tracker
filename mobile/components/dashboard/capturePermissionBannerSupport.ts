/**
 * @file capturePermissionBannerSupport.ts
 * @description Snooze persistence helpers and StyleSheet definitions for CapturePermissionBanner.
 */

import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { radius } from '../../constants/theme';

const SNOOZED_UNTIL_KEY = 'notifCapture.bannerSnoozedUntil.v1';
const LEGACY_DISMISSED_KEY = 'notifCapture.dismissedBanner.v1';
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Checks whether the capture permission banner is currently snoozed, and clears
 * any legacy permanent-dismissal flag so users get a clean 3-day snooze model.
 */
export async function isCaptureBannerSnoozed(): Promise<boolean> {
  const snoozedRaw = await AsyncStorage.getItem(SNOOZED_UNTIL_KEY);
  const snoozedUntil = snoozedRaw ? Number(snoozedRaw) : 0;
  if (Number.isFinite(snoozedUntil) && Date.now() < snoozedUntil) {
    return true;
  }
  const legacyDismissed = await AsyncStorage.getItem(LEGACY_DISMISSED_KEY);
  if (legacyDismissed === 'true') {
    await AsyncStorage.removeItem(LEGACY_DISMISSED_KEY);
  }
  return false;
}

/** Snoozes the capture permission banner for 3 days (best effort). */
export async function snoozeCaptureBanner(): Promise<void> {
  try {
    await AsyncStorage.setItem(SNOOZED_UNTIL_KEY, String(Date.now() + SNOOZE_MS));
  } catch {
    /* best effort */
  }
}

export const capturePermissionBannerStyles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
    borderRadius: radius.pill,
    paddingVertical: 8,
    paddingLeft: 14,
    paddingRight: 8,
    minHeight: 46,
  },
  leadTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  title: {
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  enableBtn: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    minHeight: 32,
    justifyContent: 'center',
  },
  enableText: {
    fontSize: 12,
    fontWeight: '700',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
