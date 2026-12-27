/**
 * @file useDesktopInteractions.ts
 * @description Cross-platform keyboard accessibility, focus-ring, pointer state,
 * hardware keyboard shortcuts, mouse side buttons, and desktop event bus.
 * Cursor preference state and SVG cursor injection are modularized in
 * `desktopCursorStore.ts` and `desktopCursorStyles.ts` and re-exported here.
 */

import { useCallback, useEffect, useState } from 'react';
import { Platform, PressableStateCallbackType, ViewStyle } from 'react-native';
import { DesktopCursor, getCurrentCursorStyle } from './desktopCursorStore';

export {
  CURSOR_STYLE_OPTIONS,
  setCursorStylePreference,
  setCustomCursorPreference,
  setTouchTooltipsPreference,
  useCursorPreference,
} from './desktopCursorStore';
export type {
  DesktopCursor,
  CursorStyleId,
  CustomCursorConfig,
  CursorStyleOption,
} from './desktopCursorStore';
export { useDesktopCursorAndFocusStyles } from './desktopCursorStyles';

export interface ParsedPressState {
  pressed: boolean;
  hovered: boolean;
  focused: boolean;
}

/**
 * Safely extracts `pressed`, `hovered`, and `focused` from React Native's
 * Pressable state callback, optionally merging native `usePointerAndFocusState` values.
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
    pointerHandlers: { onPointerEnter, onPointerLeave },
    focusHandlers: { onFocus, onBlur },
    interactiveHandlers: { onPointerEnter, onPointerLeave, onFocus, onBlur },
  };
}

/** Returns a cross-platform cursor style for mouse/trackpad pointers. */
export function getPointerCursorStyle(
  disabled = false,
  cursor: DesktopCursor = 'pointer'
): ViewStyle {
  if (Platform.OS === 'web') {
    if (disabled) {
      return { cursor: 'not-allowed' } as unknown as ViewStyle;
    }
    if (getCurrentCursorStyle() === 'system' || cursor !== 'pointer') {
      return { cursor } as unknown as ViewStyle;
    }
    return {};
  }
  const nativeCursor = disabled || cursor !== 'pointer' ? 'auto' : 'pointer';
  return { cursor: nativeCursor } as ViewStyle;
}

/** Returns a high-contrast 2px keyboard focus ring when an interactive element receives focus. */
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
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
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

/** Maps mouse thumb Back (button 3) and Forward (button 4) side buttons to app navigation callbacks. */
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
