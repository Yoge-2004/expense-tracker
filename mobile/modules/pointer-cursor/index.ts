/**
 * @file index.ts
 * @description TypeScript bridge for the Android `PointerCursor` native Expo module.
 * Applies custom Bluetooth mouse / stylus pointer icons on Android (API 24+),
 * forwards hardware keyboard shortcut events (`onHardwareKeyDown`), and degrades
 * cleanly to a no-op on Expo Go, iOS, Web, and Jest.
 */

import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { CursorStyleId, CustomCursorConfig } from '../../hooks/desktop/desktopCursorStore';

export interface NativeHardwareKeyEvent {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  inInput: boolean;
}

export interface PointerCursorNative {
  setPresetCursor(styleId: string, primaryHex: string, surfaceHex: string): boolean;
  setCustomImageCursor(dataUri: string, sizeDp: number, hotspotX: number, hotspotY: number): boolean;
  clearCursor(): boolean;
  syncActiveWindows?(): boolean;
  attachHardwareKeys?(): boolean;
  addListener?(
    eventName: 'onHardwareKeyDown',
    listener: (event: NativeHardwareKeyEvent) => void
  ): { remove: () => void };
}

const native: PointerCursorNative | null =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<PointerCursorNative>('PointerCursor')
    : null;

/** Applies the selected cursor preset or uploaded raster image to Android's root window pointer. */
export function applyNativeAndroidCursor(
  styleId: CursorStyleId,
  primaryHex: string,
  surfaceHex: string,
  customCursor: CustomCursorConfig | null = null,
  nativeOverride: PointerCursorNative | null = native
): boolean {
  if (Platform.OS !== 'android' || !nativeOverride) return false;
  if (styleId === 'system') {
    return nativeOverride.clearCursor();
  }
  if (styleId === 'custom' && customCursor?.imageUri) {
    const applied = nativeOverride.setCustomImageCursor(
      customCursor.imageUri,
      customCursor.size ?? 28,
      customCursor.hotspotX ?? 4,
      customCursor.hotspotY ?? 4
    );
    if (applied) return true;
  }
  return nativeOverride.setPresetCursor(styleId === 'custom' ? 'luxe' : styleId, primaryHex, surfaceHex);
}

/** Re-applies the active custom cursor overlay to newly opened Android Modal / Dialog windows. */
export function syncNativeAndroidCursorWindows(
  nativeOverride: PointerCursorNative | null = native
): boolean {
  if (Platform.OS !== 'android' || !nativeOverride?.syncActiveWindows) return false;
  try {
    return nativeOverride.syncActiveWindows();
  } catch {
    return false;
  }
}

/** Subscribes to Android hardware keyboard key-down events emitted by `PointerCursorModule`. */
export function subscribeNativeHardwareKeyDown(
  listener: (event: NativeHardwareKeyEvent) => void,
  nativeOverride: PointerCursorNative | null = native
): () => void {
  if (Platform.OS !== 'android' || !nativeOverride?.addListener) return () => {};
  try {
    nativeOverride.attachHardwareKeys?.();
    const sub = nativeOverride.addListener('onHardwareKeyDown', listener);
    return () => {
      try {
        sub?.remove?.();
      } catch {
        // Ignore teardown race.
      }
    };
  } catch {
    return () => {};
  }
}

export default native;
