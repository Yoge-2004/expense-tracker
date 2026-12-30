/**
 * @file notificationThemeColor.ts
 * @description Holds the active app theme accent color for Expo notifications and
 * mirrors it into the native Android notification module so background transaction
 * alerts, update badge icons, and update progress bars match the user's app theme.
 */

const DEFAULT_ACCENT_HEX = '#D4AF37';
const HEX_COLOR_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

let activeAccentHex = DEFAULT_ACCENT_HEX;

/** Normalizes a `#RRGGBB` / `#AARRGGBB` color string or falls back to the default accent. */
export function normalizeAccentHex(hexColor: string | null | undefined): string {
  const trimmed = typeof hexColor === 'string' ? hexColor.trim() : '';
  return HEX_COLOR_RE.test(trimmed) ? trimmed : DEFAULT_ACCENT_HEX;
}

/** Updates the in-memory notification accent color and syncs it to Android SharedPreferences. */
export function setActiveNotificationAccentColor(hexColor: string | null | undefined): void {
  const normalized = normalizeAccentHex(hexColor);
  activeAccentHex = normalized;
  try {
    // Lazy-require to keep pure notification modules decoupled from native Expo bootstrap in tests.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('../../modules/notification-capture');
    const native = mod?.default;
    native?.setThemeAccentColor?.(normalized);
  } catch {
    // Safe no-op on iOS, Expo Go, web, or older native builds.
  }
}

/** Returns the user's active theme accent color for local Expo notification payloads. */
export function getActiveNotificationAccentColor(): string {
  return activeAccentHex;
}
