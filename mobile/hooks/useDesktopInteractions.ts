/**
 * @file useDesktopInteractions.ts
 * @description Cross-platform keyboard accessibility, focus-ring, customizable cursor
 * engine, and hardware keyboard shortcut utilities — works on Android/iOS phones
 * with wired (USB-C) or wireless (Bluetooth) mice & keyboards, tablets, Googlebook OS,
 * ChromeOS, and Web.
 */

import { useCallback, useEffect, useState } from 'react';
import { Platform, PressableStateCallbackType, ViewStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeColors } from '../constants/theme';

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

/**
 * Shared persisted preference hook for custom cursor design and touch long-press tooltips.
 */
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

export interface ParsedPressState {
  pressed: boolean;
  hovered: boolean;
  focused: boolean;
}

/**
 * Safely extracts `pressed`, `hovered`, and `focused` from React Native's
 * Pressable state callback, optionally merging native `usePointerAndFocusState`
 * values so mouse hover and hardware keyboard focus work identically on native
 * Android/iOS phones as well as web.
 */
export function readPressState(
  state: PressableStateCallbackType,
  nativeState?: { isHovered?: boolean; isFocused?: boolean }
): ParsedPressState {
  const extended = state as PressableStateCallbackType & {
    hovered?: boolean;
    focused?: boolean;
  };
  return {
    pressed: Boolean(extended.pressed),
    hovered: Boolean(extended.hovered || nativeState?.isHovered),
    focused: Boolean(extended.focused || nativeState?.isFocused),
  };
}

/**
 * Tracks live mouse/trackpad hover (`onPointerEnter`/`onPointerLeave`) and
 * hardware keyboard focus (`onFocus`/`onBlur`) across native Android, iOS,
 * Googlebook OS, and Web.
 */
export function usePointerAndFocusState(disabled = false) {
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (disabled) {
      setIsHovered(false);
      setIsFocused(false);
    }
  }, [disabled]);

  const onPointerEnter = useCallback(() => {
    if (!disabled) setIsHovered(true);
  }, [disabled]);

  const onPointerLeave = useCallback(() => {
    setIsHovered(false);
  }, []);

  const onFocus = useCallback(() => {
    if (!disabled) setIsFocused(true);
  }, [disabled]);

  const onBlur = useCallback(() => {
    setIsFocused(false);
  }, []);

  return {
    isHovered: disabled ? false : isHovered,
    isFocused: disabled ? false : isFocused,
    pointerHandlers: {
      onPointerEnter,
      onPointerLeave,
    },
    focusHandlers: {
      onFocus,
      onBlur,
    },
    interactiveHandlers: {
      onPointerEnter,
      onPointerLeave,
      onFocus,
      onBlur,
    },
  };
}

/**
 * Returns a cross-platform cursor style for mouse/trackpad pointers:
 * - Native Android/iOS (RN 0.77+ / 0.88): maps interactive controls to `'pointer'`
 *   (Android PointerIcon hand cursor / iPadOS pointer) and disabled controls to `'auto'`.
 * - Web: applies system cursor when `'system'` is active; otherwise lets the custom
 *   SVG cursor theme CSS control interactive cursors cleanly.
 */
export function getPointerCursorStyle(
  disabled = false,
  cursor: DesktopCursor = 'pointer'
): ViewStyle {
  if (Platform.OS === 'web') {
    if (disabled) {
      return { cursor: 'not-allowed' } as unknown as ViewStyle;
    }
    if (currentCursorStyle === 'system' || cursor !== 'pointer') {
      return { cursor } as unknown as ViewStyle;
    }
    return {};
  }
  const nativeCursor = disabled || cursor !== 'pointer' ? 'auto' : 'pointer';
  return { cursor: nativeCursor } as ViewStyle;
}

/**
 * Returns a high-contrast 2px keyboard focus ring when an interactive element
 * receives hardware keyboard `Tab` / `Shift+Tab` / arrow-key focus on native
 * Android/iOS phones, tablets, Googlebook OS, or Web.
 */
export function getFocusRingStyle(
  focused: boolean,
  ringColor: string,
  radius = 12
): ViewStyle {
  if (!focused) return {};
  if (Platform.OS === 'web') {
    return {
      outlineStyle: 'solid',
      outlineWidth: 2,
      outlineColor: ringColor,
      outlineOffset: 2,
      borderRadius: radius,
    } as unknown as ViewStyle;
  }
  return {
    borderWidth: 2,
    borderColor: ringColor,
  };
}

export interface KeyboardShortcutBinding {
  /** Case-insensitive key (e.g. '1', 'n', '?', 'Escape', 'Enter', 'ArrowLeft'). */
  key: string;
  alt?: boolean;
  ctrl?: boolean;
  meta?: boolean;
  /** Matches Ctrl on Linux/Windows/Android/Googlebook OS or Cmd (Meta) on macOS. */
  mod?: boolean;
  shift?: boolean;
  /** Allow firing even when a text input is focused (default: false; always true for Escape). */
  allowInInput?: boolean;
  handler: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof HTMLElement === 'undefined') return false;
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/**
 * Registers global hardware keyboard shortcuts on web / desktop browser runtimes.
 * Automatically ignores shortcuts while typing inside inputs unless `allowInInput` is set.
 */
export function useKeyboardShortcuts(
  bindings: KeyboardShortcutBinding[],
  enabled = true
): void {
  useEffect(() => {
    if (!enabled || Platform.OS !== 'web' || typeof window === 'undefined') return;

    const onKeyDown = (event: KeyboardEvent) => {
      const inInput = isEditableTarget(event.target);
      for (const binding of bindings) {
        if (inInput && !binding.allowInInput && binding.key !== 'Escape') {
          continue;
        }
        const keyMatches = event.key.toLowerCase() === binding.key.toLowerCase();
        if (!keyMatches) continue;
        if (Boolean(binding.alt) !== event.altKey) continue;
        if (binding.mod) {
          if (!(event.ctrlKey || event.metaKey)) continue;
        } else {
          if (Boolean(binding.ctrl) !== event.ctrlKey) continue;
          if (Boolean(binding.meta) !== event.metaKey) continue;
        }
        if (binding.shift !== undefined && binding.shift !== event.shiftKey) continue;

        event.preventDefault();
        binding.handler();
        return;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bindings, enabled]);
}

function buildSvgCursorUrl(svg: string, hotspotX: number, hotspotY: number, fallback: string): string {
  const encoded = encodeURIComponent(svg.trim().replace(/\s+/g, ' '));
  return `url("data:image/svg+xml,${encoded}") ${hotspotX} ${hotspotY}, ${fallback}`;
}

function isSafeCursorUri(uri: string): boolean {
  const trimmed = uri.trim();
  return /^data:image\/(png|jpeg|jpg|webp|svg\+xml|x-icon|vnd\.microsoft\.icon|gif);base64,/i.test(trimmed) ||
    /^https?:\/\//i.test(trimmed);
}

function buildScaledCustomCursor(config: CustomCursorConfig, fallback: string): string {
  const safeUri = config.imageUri.trim().replace(/"/g, '%22');
  const size = Math.max(16, Math.min(48, Math.round(config.size || 28)));
  const hx = Math.max(0, Math.min(size, Math.round(config.hotspotX ?? 4)));
  const hy = Math.max(0, Math.min(size, Math.round(config.hotspotY ?? 4)));
  // Wrap in a sized SVG so any uploaded PNG/WebP/SVG renders at exact chosen px dimensions
  const wrapperSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><image href="${safeUri}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"/></svg>`;
  return buildSvgCursorUrl(wrapperSvg, hx, hy, fallback);
}

function resolveCustomCursors(
  styleId: CursorStyleId,
  colors: ThemeColors,
  customConfig: CustomCursorConfig | null
): { base: string; pointer: string } {
  if (styleId === 'custom' && customConfig && isSafeCursorUri(customConfig.imageUri)) {
    return {
      base: buildScaledCustomCursor(customConfig, 'default'),
      pointer: buildScaledCustomCursor(customConfig, 'pointer'),
    };
  }
  const accent = colors.primary;
  const ink = colors.text;
  const surface = colors.bg;

  if (styleId === 'luxe') {
    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="${accent}" stroke-width="1.5" stroke-opacity="0.72"/><circle cx="12" cy="12" r="2.4" fill="${accent}"/></svg>`;
    const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="10.5" fill="${accent}" fill-opacity="0.18" stroke="${accent}" stroke-width="1.8"/><circle cx="14" cy="14" r="3" fill="${accent}"/></svg>`;
    return {
      base: buildSvgCursorUrl(baseSvg, 12, 12, 'default'),
      pointer: buildSvgCursorUrl(pointerSvg, 14, 14, 'pointer'),
    };
  }

  if (styleId === 'minimal') {
    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="3.5" fill="${accent}" stroke="${surface}" stroke-width="1.2"/></svg>`;
    const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="5.5" fill="${accent}" fill-opacity="0.88" stroke="${surface}" stroke-width="1.4"/></svg>`;
    return {
      base: buildSvgCursorUrl(baseSvg, 8, 8, 'default'),
      pointer: buildSvgCursorUrl(pointerSvg, 10, 10, 'pointer'),
    };
  }

  if (styleId === 'high-contrast') {
    const baseSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="11" fill="none" stroke="${surface}" stroke-width="4"/><circle cx="16" cy="16" r="11" fill="none" stroke="${ink}" stroke-width="2"/><circle cx="16" cy="16" r="3.2" fill="${accent}"/></svg>`;
    const pointerSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="${accent}" fill-opacity="0.24" stroke="${surface}" stroke-width="4"/><circle cx="16" cy="16" r="12" fill="none" stroke="${accent}" stroke-width="2.4"/><circle cx="16" cy="16" r="3.6" fill="${ink}"/></svg>`;
    return {
      base: buildSvgCursorUrl(baseSvg, 16, 16, 'default'),
      pointer: buildSvgCursorUrl(pointerSvg, 16, 16, 'pointer'),
    };
  }

  return { base: 'auto', pointer: 'pointer' };
}

const DESKTOP_STYLE_ID = 'expense-tracker-desktop-a11y';

/**
 * Injects theme-synchronized `:focus-visible` outlines, customizable SVG mouse cursors,
 * semantic input/disabled cursors, and styled scrollbars on web / desktop runtimes.
 */
export function useDesktopCursorAndFocusStyles(
  colors: ThemeColors,
  cursorStyle: CursorStyleId = currentCursorStyle,
  customCursor: CustomCursorConfig | null = currentCustomCursor
): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    let styleEl = document.getElementById(DESKTOP_STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = DESKTOP_STYLE_ID;
      document.head.appendChild(styleEl);
    }

    const cursors = resolveCustomCursors(cursorStyle, colors, customCursor);

    styleEl.textContent = `
      html, body {
        cursor: ${cursors.base};
      }
      [role="button"], [role="tab"], [role="switch"], [role="link"], button, a {
        cursor: ${cursors.pointer} !important;
      }
      [aria-disabled="true"], :disabled {
        cursor: not-allowed !important;
      }
      input, textarea {
        cursor: text !important;
      }
      :focus {
        outline: none;
      }
      :focus-visible {
        outline: 2px solid ${colors.primary} !important;
        outline-offset: 2px !important;
      }
      ::-webkit-scrollbar {
        width: 8px;
        height: 8px;
      }
      ::-webkit-scrollbar-track {
        background: ${colors.scrollTrack};
      }
      ::-webkit-scrollbar-thumb {
        background: ${colors.scrollThumb};
        border-radius: 999px;
      }
    `;
  }, [colors, cursorStyle, customCursor]);
}

/**
 * Maps mouse thumb Back (button 3) and Forward (button 4) side buttons on wired
 * or wireless mice to app navigation callbacks.
 */
export function useMouseSideButtons(handlers: {
  onBack?: () => void;
  onForward?: () => void;
}): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onMouseUp = (event: MouseEvent) => {
      if (event.button === 3 && handlers.onBack) {
        event.preventDefault();
        handlers.onBack();
      } else if (event.button === 4 && handlers.onForward) {
        event.preventDefault();
        handlers.onForward();
      }
    };
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [handlers.onBack, handlers.onForward]);
}

type DesktopEventName = 'focus-search';
const desktopEventListeners = new Map<DesktopEventName, Set<() => void>>();

/** Dispatches a typed desktop interaction event (keyboard shortcut or command trigger). */
export function emitDesktopEvent(event: DesktopEventName): void {
  desktopEventListeners.get(event)?.forEach((fn) => fn());
}

/** Subscribes a component to a named desktop interaction event with automatic unmount cleanup. */
export function useDesktopEvent(event: DesktopEventName, handler: () => void): void {
  useEffect(() => {
    let set = desktopEventListeners.get(event);
    if (!set) {
      set = new Set();
      desktopEventListeners.set(event, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }, [event, handler]);
}
