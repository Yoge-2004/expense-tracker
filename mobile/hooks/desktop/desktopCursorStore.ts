/**
 * @file desktopCursorStore.ts
 * @description Persisted custom cursor and touch long-press tooltip preference store.
 */

import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type DesktopCursor = 'pointer' | 'text' | 'default' | 'not-allowed' | 'grab';

export type CursorStyleId = 'system' | 'luxe' | 'minimal' | 'high-contrast' | 'custom';

export interface CustomCursorConfig {
  /** Base64 data URI (image/png, image/svg+xml, image/webp) or https:// image URL. */
  imageUri: string;
  /** Optional display name (e.g. filename). */
  name: string;
  /** Rendered cursor width/height in px (16-48, default 28). */
  size: number;
  /** Click hotspot X in px (0..size). */
  hotspotX: number;
  /** Click hotspot Y in px (0..size). */
  hotspotY: number;
}

export interface CursorStyleOption {
  id: CursorStyleId;
  label: string;
  shortLabel: string;
  description: string;
}

export const CURSOR_STYLE_OPTIONS: readonly CursorStyleOption[] = [
  {
    id: 'system',
    label: 'System default',
    shortLabel: 'System',
    description: 'Native OS pointer and hand cursor on Android, iOS, Googlebook OS, and Web.',
  },
  {
    id: 'luxe',
    label: 'Ledger & Lumina ring',
    shortLabel: 'Lumina Ring',
    description: 'Custom precision ring and center dot tinted to your active theme accent.',
  },
  {
    id: 'minimal',
    label: 'Minimal precision dot',
    shortLabel: 'Minimal Dot',
    description: 'Compact theme-colored dot pointer for distraction-free financial tables.',
  },
  {
    id: 'high-contrast',
    label: 'High-contrast ring',
    shortLabel: 'High Contrast',
    description: 'Larger bold ring with dual-tone outline for external monitors and accessibility.',
  },
] as const;

const CURSOR_STORAGE_KEY = '@expense_tracker:cursor_style';
const CUSTOM_CURSOR_STORAGE_KEY = '@expense_tracker:custom_cursor';
const TOUCH_TOOLTIP_STORAGE_KEY = '@expense_tracker:touch_tooltips';

let currentCursorStyle: CursorStyleId = 'luxe';
let currentCustomCursor: CustomCursorConfig | null = null;
let currentTouchTooltipsEnabled = true;
let hydratedCursorPrefs = false;
const cursorListeners = new Set<() => void>();

export function getCurrentCursorStyle(): CursorStyleId {
  return currentCursorStyle;
}

export function getCurrentCustomCursor(): CustomCursorConfig | null {
  return currentCustomCursor;
}

function notifyCursorListeners() {
  cursorListeners.forEach((fn) => fn());
}

function hydrateCursorPrefs() {
  if (hydratedCursorPrefs) return;
  hydratedCursorPrefs = true;
  AsyncStorage.multiGet([
    CURSOR_STORAGE_KEY,
    TOUCH_TOOLTIP_STORAGE_KEY,
    CUSTOM_CURSOR_STORAGE_KEY,
  ])
    .then((entries) => {
      const storedCursor = entries[0]?.[1] as CursorStyleId | null;
      const storedTouchTooltips = entries[1]?.[1];
      const storedCustomRaw = entries[2]?.[1];
      let changed = false;
      if (storedCustomRaw) {
        try {
          const parsedCustom = JSON.parse(storedCustomRaw) as CustomCursorConfig;
          if (parsedCustom && typeof parsedCustom.imageUri === 'string' && parsedCustom.imageUri.length > 0) {
            currentCustomCursor = parsedCustom;
            changed = true;
          }
        } catch {
          // Ignore malformed stored cursor JSON
        }
      }
      const isValidStoredCursor =
        storedCursor === 'custom' ||
        CURSOR_STYLE_OPTIONS.some((opt) => opt.id === storedCursor);
      if (storedCursor && isValidStoredCursor && storedCursor !== currentCursorStyle) {
        currentCursorStyle = storedCursor;
        changed = true;
      }
      if (storedTouchTooltips !== null && storedTouchTooltips !== undefined) {
        const parsed = storedTouchTooltips !== 'false';
        if (parsed !== currentTouchTooltipsEnabled) {
          currentTouchTooltipsEnabled = parsed;
          changed = true;
        }
      }
      if (changed) notifyCursorListeners();
    })
    .catch(() => {});
}

/** Persists the desktop custom cursor style preference (`classic`, `minimal`, `system`). */
export function setCursorStylePreference(next: CursorStyleId): void {
  currentCursorStyle = next;
  notifyCursorListeners();
  AsyncStorage.setItem(CURSOR_STORAGE_KEY, next).catch(() => {});
}

/** Enables or disables the custom pointer cursor on desktop web viewports. */
export function setCustomCursorPreference(config: CustomCursorConfig | null): void {
  currentCustomCursor = config;
  if (config) {
    currentCursorStyle = 'custom';
    AsyncStorage.multiSet([
      [CUSTOM_CURSOR_STORAGE_KEY, JSON.stringify(config)],
      [CURSOR_STORAGE_KEY, 'custom'],
    ]).catch(() => {});
  } else {
    if (currentCursorStyle === 'custom') {
      currentCursorStyle = 'luxe';
      AsyncStorage.setItem(CURSOR_STORAGE_KEY, 'luxe').catch(() => {});
    }
    AsyncStorage.removeItem(CUSTOM_CURSOR_STORAGE_KEY).catch(() => {});
  }
  notifyCursorListeners();
}

/** Enables or disables long-press tooltips on touch devices. */
export function setTouchTooltipsPreference(enabled: boolean): void {
  currentTouchTooltipsEnabled = enabled;
  notifyCursorListeners();
  AsyncStorage.setItem(TOUCH_TOOLTIP_STORAGE_KEY, String(enabled)).catch(() => {});
}

/** Shared persisted preference hook for custom cursor design and touch long-press tooltips. */
export function useCursorPreference() {
  const [, setTick] = useState(0);

  useEffect(() => {
    hydrateCursorPrefs();
    const listener = () => setTick((t) => t + 1);
    cursorListeners.add(listener);
    return () => {
      cursorListeners.delete(listener);
    };
  }, []);

  const option: CursorStyleOption =
    currentCursorStyle === 'custom' && currentCustomCursor
      ? {
          id: 'custom',
          label: currentCustomCursor.name || 'Custom cursor',
          shortLabel: 'Custom',
          description: 'Your uploaded or linked custom pointer image.',
        }
      : CURSOR_STYLE_OPTIONS.find((item) => item.id === currentCursorStyle) ??
        CURSOR_STYLE_OPTIONS[0];

  return {
    cursorStyle: currentCursorStyle,
    cursorOption: option,
    customCursor: currentCustomCursor,
    touchTooltipsEnabled: currentTouchTooltipsEnabled,
    setCursorStyle: setCursorStylePreference,
    setCustomCursor: setCustomCursorPreference,
    setTouchTooltipsEnabled: setTouchTooltipsPreference,
  };
}
